#ifndef TREE_SITTER_C_TABLE_ROWS_H_
#define TREE_SITTER_C_TABLE_ROWS_H_

#include "directiveRaw.h"

typedef struct {
    DirectiveSpan marker;
    int32_t first;
    uint32_t start;
    uint32_t calls, annotation_calls;
    bool words, call, word_ended, multiple_words, annotation;
} HeaderLine;

typedef struct {
    DirectiveSpans *markers;
    uint32_t confirmed;
    bool previous_marker, previous_annotation, after_annotation;
} HeaderAnnotations;

// Consumes the name of a macro. The names of SAL annotations, such as `_IRQL_requires_same_`, have lower-case letters.
static bool scan_header_macro_name(TSLexer *lexer, bool *annotation) {
    *annotation = lexer->lookahead == '_';
    if (*annotation) lexer->advance(lexer, false);
    if (lexer->lookahead < 'A' || lexer->lookahead > 'Z') return false;
    int32_t last = 0;
    while (*annotation ? preproc_word(lexer->lookahead, true) : macro_case_character(lexer->lookahead)) {
        last = lexer->lookahead;
        lexer->advance(lexer, false);
    }
    return !*annotation || last == '_';
}

// Sets `*words` when the scan stops at a character after only words and spaces.
// `annotation` tells that the scan already consumed an annotation name.
static bool scan_table_call(DirectiveSpans *rows, TSLexer *lexer, HeaderLine *line, bool *words, bool annotation) {
    *words = annotation || preproc_word(lexer->lookahead, false);
    TSLexerPosition start, end;
    lexer->get_position(lexer, &start);
    if (!annotation && !scan_header_macro_name(lexer, &annotation)) return false;
    lexer->get_position(lexer, &end);
    line->word_ended = directive_horizontal(lexer->lookahead);
    if (!scan_pragma_line_spacing(lexer)) return false;
    if (directive_newline(lexer->lookahead)) {
        TSLexerPosition newline;
        lexer->get_position(lexer, &newline);
        line->marker = (DirectiveSpan){newline.bytes, newline.bytes + 1};
        line->annotation = annotation;
    }
    if (lexer->lookahead != '(') return false;
    *words = false;
    if (!function_macro_modifier_balanced(lexer, '(', ')', NULL)) return false;
    if (!annotation) directive_spans_push(rows, start.bytes, end.bytes);
    if (annotation) line->annotation_calls++;
    else line->calls++;
    return true;
}

// A group can supply only the declarators after lines of declaration specifiers, so each group keeps the start of the
// run of words and pointer markers that directly precedes it, plus one, and a group that a shared body confirms publishes that
// start in `declarators` when the first code line of each of its branches is call-shaped, such as `name(`.
typedef struct {
    DirectiveSpans open, prefixes;
    DirectiveSpans *groups, *declarators, *braced;
    uint32_t closed, last_code_end, directive_end, prefix;
    bool branch_started, branch_first_line, after_parameters, opens_body;
} SignatureGroups;

// Sets `*annotation` when it fails after an annotation name, such as `_Success_`.
static bool scan_signature_attribute(TSLexer *lexer, bool *annotation) {
    if (lexer->lookahead == '[') return function_macro_modifier_balanced(lexer, '[', ']', NULL);
    if (lexer->lookahead != '_' && lexer->lookahead != 'a') return false;
    char word[64] = {0};
    MacroName name = {.word = word, .capacity = sizeof(word) - 1, .ascii = true, .lookahead_only = true, .preserve_end = true};
    if (!scan_macro_name_from(lexer, &name, false) || !name.ascii) return false;
    static const char *const names[] = {"_Pragma", "__asm", "__asm__", "__attribute", "__attribute__", "__declspec", "asm"};
    *annotation = word[0] == '_' && word[1] >= 'A' && word[1] <= 'Z' && word[strlen(word) - 1] == '_';
    return function_macro_word_in(word, names, sizeof(names) / sizeof(names[0])) &&
        scan_pragma_spacing(lexer) && lexer->lookahead == '(' && function_macro_modifier_balanced(lexer, '(', ')', NULL);
}

static void record_shared_return(SignatureGroups *index, uint32_t group) {
    if (index->prefixes.failed) return;
    uint32_t prefix = index->prefixes.items[group - 1].start;
    DirectiveSpans *declarators = index->declarators;
    if (prefix && (!declarators->count || declarators->items[declarators->count - 1].end < prefix))
        directive_spans_push(declarators, prefix - 1, prefix);
}

static bool close_signature_group(SignatureGroups *index) {
    DirectiveSpan frame = index->open.items[--index->open.count];
    uint32_t start = index->groups->items[frame.start - 1].start;
    index->closed = index->last_code_end > start ? frame.start : frame.end;
    if (!index->opens_body || index->prefixes.failed || !index->prefixes.items[frame.start - 1].end || index->braced->failed)
        return false;
    index->braced->items[frame.start - 1].end = start + 1;
    record_shared_return(index, frame.start);
    return true;
}

static void record_signature_directive(SignatureGroups *index, TSLexer *lexer, uint32_t start) {
    char word[10] = {0};
    uint32_t end = 0;
    if (!empty_directives_scan_word(lexer, word, sizeof word, &end)) return;
    bool braced = false;
    if (strcmp(word, "endif") == 0 && index->open.count) {
        braced = close_signature_group(index);
    } else if (strcmp(word, "if") == 0 || strcmp(word, "ifdef") == 0 || strcmp(word, "ifndef") == 0) {
        directive_spans_push(index->groups, start, start);
        // Each group pairs its specifier prefix with whether all earlier alternatives ended in a body opener.
        directive_spans_push(&index->prefixes, index->prefix, 1);
        directive_spans_push(&index->open, index->groups->count, index->closed);
        directive_spans_push(index->braced, start, start);
        index->closed = 0;
        index->branch_started = false;
    } else if (strcmp(word, "else") == 0 || strncmp(word, "elif", 4) == 0) {
        if (index->open.count && !index->opens_body && !index->prefixes.failed)
            index->prefixes.items[index->open.items[index->open.count - 1].start - 1].end = 0;
        index->closed = 0;
        index->branch_started = false;
    }
    index->after_parameters = false;
    index->opens_body = braced;
}

static bool record_signature_group(SignatureGroups *index, EmptyDirectives *directives, TSLexer *lexer, int32_t first, bool *annotation) {
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    if (position.bytes < index->directive_end) return false;
    if (first == '#' && empty_directives_at_start(directives, lexer)) {
        empty_directives_directive_end_after(directives, position.bytes, &index->directive_end);
        record_signature_directive(index, lexer, position.bytes);
        index->prefix = 0;
        return false;
    }
    if ((index->closed || index->open.count) && scan_signature_attribute(lexer, annotation)) return true;
    if (index->closed && first == '{') {
        DirectiveSpan *group = &index->groups->items[index->closed - 1];
        group->end = group->start + 1;
        record_shared_return(index, index->closed);
    }
    index->branch_first_line = index->open.count && !index->branch_started;
    index->branch_started = true;
    index->opens_body = false;
    index->last_code_end = position.bytes + 1;
    index->closed = 0;
    return false;
}

// code-gauge-allow functionCognitiveComplexity -- the first-token bookkeeping restarts this loop, so a helper only moves it out.
static bool collect_table_line(DirectiveSpans *rows, TSLexer *lexer, HeaderLine *line, SignatureGroups *index, EmptyDirectives *directives) {
    for (;;) {
        if (!scan_pragma_line_spacing(lexer)) return false;
        int32_t c = lexer->lookahead;
        if (c == '\n' || c == '\r' || pragma_eof(lexer)) return true;
        bool first = !line->first, after_word = false, annotation = false;
        if (first) {
            line->first = c;
            TSLexerPosition start, after;
            lexer->get_position(lexer, &start);
            line->start = start.bytes;
            if (!index->open.failed && !index->groups->failed && record_signature_group(index, directives, lexer, c, &annotation)) {
                line->first = 0;
                continue;
            }
            // A failed attribute check can consume the first word of the line.
            lexer->get_position(lexer, &after);
            after_word = after.bytes > start.bytes && preproc_word(c, false);
        }
        bool words;
        if (!scan_table_call(rows, lexer, line, &words, annotation)) {
            line->words = first && (words || after_word || (c == '*' && index->prefix));
            return false;
        }
        index->after_parameters = true;
        if (first) line->call = true;
    }
}

static void record_annotation_line(HeaderAnnotations *run, const HeaderLine *line, bool complete) {
    // In `STATUS`, `_Success_(x)` and `f(void)` on lines of their own, the first line is the type.
    uint32_t calls = line->calls + (run->previous_annotation ? line->annotation_calls : 0);
    if ((complete && !calls) || (run->after_annotation && line->first == '#')) return;
    DirectiveSpans *markers = run->markers;
    if (run->after_annotation && preproc_word(line->first, false)) run->confirmed = markers->count;
    if (run->after_annotation) markers->count = run->confirmed;
    run->after_annotation = complete && calls == 1 && run->previous_marker;
    bool marker = !calls && line->marker.end;
    if (marker) directive_spans_push(markers, line->marker.start, line->marker.end);
    if (!marker && !run->after_annotation) markers->count = run->confirmed;
    run->previous_marker = marker;
    run->previous_annotation = marker && line->annotation;
}

static void record_signature_prefix(SignatureGroups *index, const HeaderLine *line) {
    if (index->branch_first_line && !line->call && !index->prefixes.failed)
        for (uint32_t i = 0; i < index->open.count; i++) index->prefixes.items[index->open.items[i].start - 1].start = 0;
    index->branch_first_line = false;
    if (line->first == '#') return;
    if (!line->words) index->prefix = 0;
    else if (!index->prefix) index->prefix = line->start + 1;
}

static void record_header_word(HeaderLine *line, int32_t c);

static void skip_table_line(TSLexer *lexer, HeaderLine *line, SignatureGroups *index) {
    while (lexer->lookahead != '\n' && lexer->lookahead != '\r' && !pragma_eof(lexer)) {
        if (index->open.count && line->first != '#' && !directive_horizontal(lexer->lookahead)) {
            index->opens_body = index->after_parameters && lexer->lookahead == '{';
            index->after_parameters = lexer->lookahead == ')' || lexer->lookahead == ';';
        }
        if (line->words) record_header_word(line, lexer->lookahead);
        lexer->advance(lexer, false);
    }
}

static void record_header_word(HeaderLine *line, int32_t c) {
    if (directive_horizontal(c)) line->word_ended = true;
    else if (c == '*' || preproc_word(c, true)) line->multiple_words |= line->word_ended;
    else {
        line->call = !line->multiple_words && c == '(';
        line->words = false;
    }
}

// A CRLF pair ends one line, so that only a blank line ends a run of specifier lines.
static void skip_line_terminator(TSLexer *lexer) {
    if (pragma_eof(lexer)) return;
    bool carriage_return = lexer->lookahead == '\r';
    lexer->advance(lexer, false);
    if (carriage_return && lexer->lookahead == '\n') lexer->advance(lexer, false);
}

static void collect_table_rows(DirectiveSpans *rows, DirectiveSpans *markers, SignatureGroups index, EmptyDirectives *directives, TSLexer *lexer) {
    HeaderAnnotations annotations = {.markers = markers};
    // A return-type macro and a function declarator can occupy the last two rows before a body.
    uint32_t confirmed = 0, previous_start = 0;
    while (!pragma_eof(lexer)) {
        uint32_t before = rows->count;
        HeaderLine line = {0};
        bool complete = collect_table_line(rows, lexer, &line, &index, directives);
        record_annotation_line(&annotations, &line, complete);
        if (!complete) {
            rows->count = previous_start = confirmed;
            skip_table_line(lexer, &line, &index);
        } else if (rows->count > before) {
            confirmed = previous_start;
            previous_start = before;
        }
        record_signature_prefix(&index, &line);
        skip_line_terminator(lexer);
    }
    rows->count = confirmed;
    markers->count = annotations.confirmed;
    free(index.open.items);
    free(index.prefixes.items);
}

#endif
