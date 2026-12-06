#ifndef TREE_SITTER_C_TABLE_ROWS_H_
#define TREE_SITTER_C_TABLE_ROWS_H_

#include "directiveRaw.h"

typedef struct {
    DirectiveSpan marker;
    int32_t first;
} HeaderLine;

typedef struct {
    DirectiveSpans *markers;
    uint32_t confirmed;
    bool previous_marker, after_annotation;
} HeaderAnnotations;

static bool table_row_name_character(int32_t c) {
    return (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static void skip_row_spaces(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
}

static bool scan_table_call(DirectiveSpans *rows, TSLexer *lexer, DirectiveSpan *bare) {
    if (lexer->lookahead < 'A' || lexer->lookahead > 'Z') return false;
    TSLexerPosition start, end;
    lexer->get_position(lexer, &start);
    do lexer->advance(lexer, false); while (table_row_name_character(lexer->lookahead));
    lexer->get_position(lexer, &end);
    skip_row_spaces(lexer);
    if (lexer->lookahead == '\n' || lexer->lookahead == '\r') *bare = (DirectiveSpan){start.bytes, end.bytes};
    if (lexer->lookahead != '(' || !function_macro_modifier_balanced(lexer, '(', ')', NULL)) return false;
    directive_spans_push(rows, start.bytes, end.bytes);
    return true;
}

static bool collect_table_line(DirectiveSpans *rows, TSLexer *lexer, HeaderLine *line) {
    for (;;) {
        skip_row_spaces(lexer);
        int32_t c = lexer->lookahead;
        if (c == '\n' || c == '\r' || pragma_eof(lexer)) return true;
        if (c == '/') {
            if (!scan_pragma_comment(lexer)) return false;
            continue;
        }
        if (!line->first) line->first = c;
        if (!scan_table_call(rows, lexer, &line->marker)) return false;
    }
}

static void record_annotation_line(HeaderAnnotations *run, const HeaderLine *line, bool complete, uint32_t calls) {
    if (complete && !calls) return;
    DirectiveSpans *markers = run->markers;
    if (run->after_annotation && preproc_word(line->first, false)) run->confirmed = markers->count;
    if (run->after_annotation) markers->count = run->confirmed;
    run->after_annotation = complete && calls == 1 && run->previous_marker;
    bool marker = !calls && line->marker.end;
    if (marker && run->previous_marker) directive_spans_push(markers, line->marker.start, line->marker.end);
    if (!marker && !run->after_annotation) markers->count = run->confirmed;
    run->previous_marker = marker;
}

static void collect_table_rows(DirectiveSpans *rows, DirectiveSpans *markers, TSLexer *lexer) {
    HeaderAnnotations annotations = {.markers = markers};
    // A return-type macro and a function declarator can occupy the last two rows before a body.
    uint32_t confirmed = 0, previous_start = 0;
    while (!pragma_eof(lexer)) {
        uint32_t before = rows->count;
        HeaderLine line = {0};
        bool complete = collect_table_line(rows, lexer, &line);
        record_annotation_line(&annotations, &line, complete, rows->count - before);
        if (!complete) {
            rows->count = previous_start = confirmed;
            while (lexer->lookahead != '\n' && lexer->lookahead != '\r' && !pragma_eof(lexer)) lexer->advance(lexer, false);
        } else if (rows->count > before) {
            confirmed = previous_start;
            previous_start = before;
        }
        if (!pragma_eof(lexer)) lexer->advance(lexer, false);
    }
    rows->count = confirmed;
    markers->count = annotations.confirmed;
}

#endif
