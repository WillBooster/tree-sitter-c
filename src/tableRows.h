#ifndef TREE_SITTER_C_TABLE_ROWS_H_
#define TREE_SITTER_C_TABLE_ROWS_H_

#include "directiveRaw.h"

static bool table_row_name_character(int32_t c) {
    return (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static void skip_row_spaces(TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
}

static bool scan_table_call(DirectiveSpans *rows, TSLexer *lexer) {
    if (lexer->lookahead < 'A' || lexer->lookahead > 'Z') return false;
    TSLexerPosition start, end;
    lexer->get_position(lexer, &start);
    do lexer->advance(lexer, false); while (table_row_name_character(lexer->lookahead));
    lexer->get_position(lexer, &end);
    skip_row_spaces(lexer);
    if (lexer->lookahead != '(' || !function_macro_modifier_balanced(lexer, '(', ')', NULL)) return false;
    directive_spans_push(rows, start.bytes, end.bytes);
    return true;
}

static bool collect_table_line(DirectiveSpans *rows, TSLexer *lexer) {
    for (;;) {
        skip_row_spaces(lexer);
        int32_t c = lexer->lookahead;
        if (c == '\n' || c == '\r' || pragma_eof(lexer)) return true;
        if (c == '/') {
            if (!scan_pragma_comment(lexer)) return false;
        } else if (!scan_table_call(rows, lexer)) return false;
    }
}

static void collect_table_rows(DirectiveSpans *rows, TSLexer *lexer) {
    // A return-type macro and a function declarator can occupy the last two rows before a body.
    uint32_t confirmed = 0;
    uint32_t previous_start = 0;
    while (!pragma_eof(lexer)) {
        uint32_t before = rows->count;
        if (collect_table_line(rows, lexer)) {
            if (rows->count > before) {
                confirmed = previous_start;
                previous_start = before;
            }
        } else {
            rows->count = confirmed;
            previous_start = confirmed;
            while (lexer->lookahead != '\n' && lexer->lookahead != '\r' && !pragma_eof(lexer)) lexer->advance(lexer, false);
        }
        if (!pragma_eof(lexer)) lexer->advance(lexer, false);
    }
    rows->count = confirmed;
}

#endif
