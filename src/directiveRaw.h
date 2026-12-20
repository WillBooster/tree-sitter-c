#ifndef TREE_SITTER_C_DIRECTIVE_RAW_H_
#define TREE_SITTER_C_DIRECTIVE_RAW_H_

#include "directiveFacts.h"
#include "functionMacro.h"

static bool scan_directive_argument_span(const DirectiveSpans *spans, TSLexer *lexer, TSSymbol symbol, bool require_start);

static bool macro_case_character(int32_t c) {
    return (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static bool scan_recorded_directive_argument(const EmptyDirectives *state, TSLexer *lexer, TSSymbol invalid, TSSymbol boundary, TSSymbol text) {
    return state && (scan_directive_argument_span(&state->unclosed_raw, lexer, invalid, false) ||
                     scan_directive_argument_span(&state->raw_boundaries, lexer, boundary ? boundary : text, false));
}

// Error recovery reaches the end of a malformed directive without the closing quote. Ending the directive there lets the
// parser insert that quote as a missing token instead of absorbing the following line into the directive.
static bool scan_raw_boundary_end(const EmptyDirectives *state, TSLexer *lexer) {
    if (!state || !state->raw_boundaries.count) return false;
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = 0, high = state->raw_boundaries.count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (state->raw_boundaries.items[mid].end < position.bytes) low = mid + 1;
        else high = mid;
    }
    if (low == state->raw_boundaries.count || state->raw_boundaries.items[low].end != position.bytes) return false;
    return pragma_eof(lexer) || scan_preproc_newline(lexer, false);
}

static bool scan_directive_argument_span(const DirectiveSpans *spans, TSLexer *lexer, TSSymbol symbol, bool require_start) {
    if (!symbol || !spans->count) return false;
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = 0, high = spans->count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (spans->items[mid].end <= position.bytes) low = mid + 1;
        else high = mid;
    }
    if (low == spans->count || position.bytes < spans->items[low].start) return false;
    if (require_start && position.bytes != spans->items[low].start) return false;
    while (position.bytes < spans->items[low].end && !pragma_eof(lexer)) {
        lexer->advance(lexer, false);
        lexer->get_position(lexer, &position);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = symbol;
    return true;
}

static bool directive_skip_quote(DirectiveInput *input, int32_t quote) {
    if (quote != '"' && quote != '\'') return false;
    unsigned kind = quote == '"';
    DirectiveBuffer *buffer = input->buffer;
    if (input->byte >= buffer->quote_failure_start[kind] && input->byte < buffer->quote_failure_end[kind])
        return false;
    DirectiveInput scan = *input;
    while (directive_has(&scan, scan.index) && directive_peek(&scan) != '\n') {
        int32_t c = directive_next(&scan);
        if (c == quote) {
            *input = scan;
            return true;
        }
        if (c == '\\' && directive_peek(&scan) != '\n') directive_next(&scan);
    }
    buffer->quote_failure_start[kind] = input->byte;
    buffer->quote_failure_end[kind] = scan.byte;
    return false;
}

static uint32_t directive_raw_node(RawDelimiterIndex *index, const char *word, unsigned length, bool insert);
static void directive_index_closings(DirectiveInput scan);

static bool directive_raw_close(DirectiveInput *candidate, const char *delimiter, unsigned length, uint32_t limit);

static void directive_raw_recover(DirectiveInput *input, uint32_t quote_byte);

static bool directive_raw_end(DirectiveInput *input, DirectiveInput body, const char *delimiter, unsigned length) {
    DirectiveInput candidate = body;
    RawDelimiterIndex *index = &input->buffer->raw_closings;
    uint32_t node = directive_raw_node(index, delimiter, length, false);
    if (index->count && (!node || index->nodes[node].last_quote < body.byte)) return false;
    if (directive_raw_close(&candidate, delimiter, length, UINT32_MAX)) {
        *input = candidate;
        return true;
    }
    if (!index->count) directive_index_closings(body);
    return false;
}

typedef struct {
    char text[16];
    unsigned length;
    uint32_t quote;
} DirectiveRawDelimiter;

static bool directive_raw_open(DirectiveInput *input, DirectiveRawDelimiter *delimiter) {
    directive_next(input);
    delimiter->quote = input->previous_byte;
    int32_t c;
    while ((c = directive_next(input)) != '(') {
        if (delimiter->length == sizeof(delimiter->text) || c < 0x21 || c > 0x7e || c == ')' || c == '\\') return false;
        delimiter->text[delimiter->length++] = (char)c;
    }
    return true;
}

static bool directive_raw(DirectiveInput *input) {
    DirectiveInput candidate = *input;
    DirectiveRawDelimiter delimiter = {0};
    if (!directive_raw_open(&candidate, &delimiter)) return false;
    if (directive_raw_end(input, candidate, delimiter.text, delimiter.length)) return true;
    *input = candidate;
    directive_raw_recover(input, delimiter.quote);
    return true;
}

static bool directive_comment(DirectiveInput *input, bool *line) {
    *line = directive_next(input) == '/';
    int32_t previous = 0;
    DirectiveRun run = *line ? DIRECTIVE_RUN_LINE_COMMENT : DIRECTIVE_RUN_BLOCK_COMMENT;
    while (directive_has(input, input->index)) {
        if (previous != '*') {
            uint32_t length = directive_plain_run(input, run);
            if (length) previous = directive_character(input, input->index - 1);
        }
        int32_t c = directive_next(input);
        if (*line && c == '\n') return true;
        if (!*line && previous == '*' && c == '/') return true;
        previous = c;
    }
    return *line;
}

static void directive_recovery_word(DirectiveInput *input, int32_t first);

static bool directive_recovery_unclosed_comment(DirectiveInput *input, int32_t c) {
    if (preproc_word(c, false) || (c >= '0' && c <= '9')) {
        directive_recovery_word(input, c);
        return false;
    }
    if (directive_skip_quote(input, c) || c != '/') return false;
    int32_t next = directive_peek(input);
    if (next == '/') {
        while (directive_has(input, input->index) && directive_peek(input) != '\n') directive_next(input);
    } else if (next == '*') {
        bool single = false;
        DirectiveInput comment = *input;
        if (input->byte > input->buffer->last_comment_close || !directive_comment(&comment, &single)) return true;
        *input = comment;
    }
    return false;
}

static bool directive_body_command(DirectiveInput input);

static bool directive_recovery_hash(DirectiveInput *input) {
    for (;;) {
        int32_t c;
        while ((c = directive_peek(input)) != '\n' && pragma_space(c)) directive_next(input);
        DirectiveInput comment = *input;
        if (directive_next(&comment) != '/' || directive_peek(&comment) != '*') break;
        bool single = false;
        if (comment.byte > comment.buffer->last_comment_close || !directive_comment(&comment, &single)) break;
        *input = comment;
    }
    DirectiveInput hash = *input;
    return directive_next(&hash) == '#' && directive_body_command(hash);
}

static bool directive_body_declaration(DirectiveInput input, int32_t c) {
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1];
    unsigned n = 0;
    do {
        if (n + 1 == sizeof word || c > 127) return false;
        word[n++] = (char)c;
        if (!directive_has(&input, input.index)) break;
        c = directive_physical_next(&input);
    } while (preproc_word(c, true));
    word[n] = 0;
    return (macro_keyword_categories(word) & WORD_OBJECT_PREFIX);
}

static void directive_body_quoted(DirectiveInput *cursor, int32_t c, bool word) {
    if (c == '"' || c == 39) { directive_skip_quote(cursor, c); return; }
    if (word || (c != 'R' && c != 'u' && c != 'U' && c != 'L')) return;
    DirectiveInput prefix = *cursor;
    if (c == 'u' && directive_peek(&prefix) == '8') directive_next(&prefix);
    if (c != 'R' && directive_next(&prefix) != 'R') return;
    if (directive_peek(&prefix) != '"') return;
    directive_recovery_word(cursor, c);
}

static void directive_body_newline(DirectiveInput *cursor, int32_t c) {
    if (!directive_has(cursor, cursor->index)) return;
    int32_t next = directive_character(cursor, cursor->index);
    if (directive_newline(next) && next != c) directive_physical_next(cursor);
}

static bool directive_body_comment_opener(DirectiveInput cursor, bool boundary) {
    int32_t next = directive_peek(&cursor);
    return next == '*' || (boundary && next == '/');
}

// An unclosed block comment ends the scan at its opener, so later scans resume after it.
static bool directive_body_comment(DirectiveInput *cursor, DirectiveInput opener, bool *line) {
    bool unclosed = directive_peek(cursor) == '*' && opener.byte > cursor->buffer->last_comment_close;
    if (unclosed || !directive_comment(cursor, line)) {
        *cursor = opener;
        return false;
    }
    return true;
}

typedef struct {
    bool word, number, token_boundary, slash;
} DirectiveBodyToken;

static void directive_body_token(DirectiveInput *cursor, int32_t c, DirectiveBodyToken *token);

// code-gauge-allow functionNcss -- Physical line boundaries and lexical ownership are tracked together before resuming directive scanning.
// code-gauge-allow functionCognitiveComplexity -- Recovery observes physical lines in raw text and preserves independently complete C tokens.
static bool directive_raw_body_join(DirectiveInput *input, DirectiveInput *cursor) {
    DirectiveInput boundary = *input;
    directive_next(cursor);
    DirectiveBodyToken token = {.token_boundary = true};
    bool first = true, joined = false, declaration = false, line_comment = false;
    while (directive_has(cursor, cursor->index)) {
        DirectiveInput here = *cursor;
        int32_t c = directive_physical_next(cursor);
        if (directive_horizontal(c)) {
            token = (DirectiveBodyToken){.token_boundary = true, .slash = token.slash};
            continue;
        }
        if (directive_newline(c)) {
            directive_body_newline(cursor, c);
            boundary = here;
            first = true;
            joined = token.slash;
            token = (DirectiveBodyToken){.token_boundary = true};
            line_comment = false;
            continue;
        }
        // A line comment keeps the scan on its physical line, so a trailing backslash still joins the next line.
        if (line_comment) {
            token.slash = c == '\\';
            continue;
        }
        if (first && c == '#' && directive_body_command(*cursor)) {
            if (joined) *input = boundary;
            return joined;
        }
        if (first && preproc_word(c, false)) declaration |= directive_body_declaration(*cursor, c);
        if (declaration && (c == ';' || c == '{')) return false;
        if (c == '/' && directive_body_comment_opener(*cursor, token.token_boundary)) {
            line_comment = directive_peek(cursor) == '/';
            bool line = false;
            if (!line_comment && !directive_body_comment(cursor, here, &line)) return false;
            token = (DirectiveBodyToken){.token_boundary = true};
            continue;
        }
        directive_body_token(cursor, c, &token);
        first = false;
    }
    return false;
}

// Skips quoted text and tracks the token around `c`, treating a quote inside a number as a digit separator.
static void directive_body_token(DirectiveInput *cursor, int32_t c, DirectiveBodyToken *token) {
    bool separator = token->number && c == '\'' && preproc_digit_separator_follower(directive_peek(cursor));
    if (!separator) directive_body_quoted(cursor, c, token->word);
    token->number = separator || (token->number && (preproc_word(c, true) || c == '.')) ||
        (!token->word && c >= '0' && c <= '9');
    token->word = separator || preproc_word(c, true);
    token->token_boundary = c == ';' || c == '{' || c == '}' || c == ')';
    token->slash = c == '\\';
}

// Raw directives starting inside the range of a scan that found no joined directive skip the scan, which keeps recovery
// linear in the input. A fresh scan from such a start could differ only where the earlier scan read a joined directive
// as quoted or commented text.
static bool directive_raw_body_splice(DirectiveInput *input) {
    DirectiveBuffer *buffer = input->buffer;
    if (input->byte > buffer->raw_body_start && input->byte < buffer->raw_body_end) return false;
    DirectiveInput cursor = *input;
    uint32_t start = input->byte;
    if (directive_raw_body_join(input, &cursor)) return true;
    buffer->raw_body_start = start;
    buffer->raw_body_end = cursor.byte;
    return false;
}

// Raw directives starting inside the range of a comment scan that ended without a stop skip the scan, which keeps
// recovery linear in the input: such a scan would end at the same directive or end of input without a stop.
static void directive_raw_body_comment(DirectiveInput *input) {
    DirectiveBuffer *buffer = input->buffer;
    if (input->byte > buffer->raw_comment_start && input->byte < buffer->raw_comment_end) return;
    DirectiveInput cursor = *input;
    bool unfinished = false;
    while (directive_peek(&cursor) == '\n') {
        DirectiveInput boundary = cursor;
        directive_next(&cursor);
        if (directive_recovery_hash(&cursor)) {
            if (unfinished) {
                *input = boundary;
                return;
            }
            break;
        }
        while (directive_has(&cursor, cursor.index) && directive_peek(&cursor) != '\n') {
            int32_t c = directive_next(&cursor);
            if (!unfinished) unfinished = directive_recovery_unclosed_comment(&cursor, c);
        }
    }
    buffer->raw_comment_start = input->byte;
    buffer->raw_comment_end = cursor.byte;
}

// Only a macro replacement list ends at its recovery boundary; any other unclosed raw string runs to the end of the input.
static void directive_raw_recover(DirectiveInput *input, uint32_t quote_byte) {
    if (!input->buffer->raw_directive_start) {
        while (directive_has(input, input->index)) directive_physical_next(input);
        return;
    }
    while (directive_has(input, input->index) && !directive_newline(directive_character(input, input->index)))
        directive_physical_next(input);
    bool physical = input->physical;
    input->physical = true;
    if (!directive_raw_body_splice(input)) directive_raw_body_comment(input);
    input->physical = physical;
    directive_spans_push(input->buffer->unclosed_raw, *input->buffer->raw_directive_start + 1, quote_byte);
    directive_spans_push(input->buffer->raw_boundaries, quote_byte, input->byte);
    input->buffer->failed |= input->buffer->raw_boundaries->failed;
    input->buffer->failed |= input->buffer->unclosed_raw->failed;
}

static bool directive_raw_close(DirectiveInput *candidate, const char *delimiter, unsigned length, uint32_t limit) {
    while (candidate->byte < limit && directive_has(candidate, candidate->index)) {
        if (directive_physical_next(candidate) != ')') continue;
        DirectiveInput closing = *candidate;
        unsigned matched = 0;
        while (matched < length && directive_has(&closing, closing.index) &&
            directive_physical_next(&closing) == delimiter[matched]) matched++;
        if (matched == length && directive_has(&closing, closing.index) && directive_physical_next(&closing) == '"') {
            *candidate = closing;
            return true;
        }
    }
    return false;
}

// code-gauge-allow functionCognitiveComplexity -- Index every possible terminator spelling, including quotes allowed inside the delimiter.
static void directive_index_closings(DirectiveInput scan) {
    RawDelimiterIndex *index = &scan.buffer->raw_closings;
    if (!directive_raw_node(index, NULL, 0, true)) {
        scan.buffer->failed = true;
        return;
    }
    while (directive_has(&scan, scan.index)) {
        int32_t unit = directive_physical_next(&scan);
        if (unit == '*' && directive_peek(&scan) == '/') scan.buffer->last_comment_close = scan.byte;
        if (unit != ')') continue;
        uint32_t closing_start = scan.previous_byte;
        DirectiveInput candidate = scan;
        char word[16];
        unsigned length = 0;
        while (directive_has(&candidate, candidate.index)) {
            int32_t c = directive_physical_next(&candidate);
            if (c == '"') {
                uint32_t node = directive_raw_node(index, word, length, true);
                if (!node) { scan.buffer->failed = true; return; }
                index->nodes[node].last_quote = closing_start;
            }
            if (length == sizeof word || c < 0x21 || c > 0x7e || c == '(' || c == ')' || c == '\\') break;
            word[length++] = (char)c;
        }
    }
}

static uint32_t directive_raw_node(RawDelimiterIndex *index, const char *word, unsigned length, bool insert) {
    if (!index->count) {
        if (!insert || !directive_grow_items((void **)&index->nodes, 0, &index->capacity, sizeof(*index->nodes))) return 0;
        index->count = 2;
        index->nodes[1] = (RawDelimiterNode){0};
    }
    uint32_t parent = 1;
    for (unsigned i = 0; i < length; i++) {
        uint32_t child = index->nodes[parent].first;
        while (child && index->nodes[child].ch != word[i]) child = index->nodes[child].next;
        if (!child) {
            if (!insert || !directive_grow_items((void **)&index->nodes, index->count, &index->capacity, sizeof(*index->nodes))) return 0;
            child = index->count++;
            index->nodes[child] = (RawDelimiterNode){.ch = word[i], .next = index->nodes[parent].first};
            index->nodes[parent].first = child;
        }
        parent = child;
    }
    return parent;
}

#endif
