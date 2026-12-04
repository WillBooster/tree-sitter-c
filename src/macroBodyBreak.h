#ifndef TREE_SITTER_C_MACRO_BODY_BREAK_H_
#define TREE_SITTER_C_MACRO_BODY_BREAK_H_

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#include "tree_sitter/parser.h"

static bool spaces_reach_newline(const TSLexer *lexer);
static uint16_t peeked_unit(const char *units, uint32_t size, uint32_t index);
static uint32_t skip_peeked_comment(const char *units, uint32_t size, uint32_t count, uint32_t start, bool *newline);
static bool starts_statement_after_line_break(uint16_t c, uint16_t next);

// Emits an empty token before the body of an unbraced macro block statement when the body starts on a later line.
// Without a newline it consumes nothing, so the other external tokens of the state are scanned from the same position.
static bool scan_macro_body_break(TSLexer *lexer, TSSymbol symbol) {
    if (!spaces_reach_newline(lexer)) return false;
    while (lexer->lookahead == ' ' || (uint32_t)(lexer->lookahead - '\t') < 5) lexer->advance(lexer, true);
    lexer->mark_end(lexer);
    lexer->result_symbol = symbol;
    return true;
}

// Whether the spaces and comments at the lookahead include a newline that a statement, rather than an expression
// continued from the previous line such as `\n\t->field = value;`, follows. Input longer than the buffered units counts
// as a statement.
static bool spaces_reach_newline(const TSLexer *lexer) {
    int32_t look = lexer->lookahead;
    if (look != ' ' && (uint32_t)(look - '\t') >= 5 && look != '/') return false;
    uint32_t count, size;
    const char *units = lexer->peek_units(lexer, &count, &size);
    bool newline = false;
    for (uint32_t i = 0; i < count; i++) {
        uint16_t c = peeked_unit(units, size, i);
        uint16_t next = i + 1 < count ? peeked_unit(units, size, i + 1) : 0;
        if (c == '/' && (next == '*' || next == '/')) {
            i = skip_peeked_comment(units, size, count, i, &newline);
        } else if (c != ' ' && (uint32_t)(c - '\t') >= 5) {
            return newline && starts_statement_after_line_break(c, next);
        } else {
            newline |= c == '\n';
        }
    }
    return newline || count > 0;
}

static uint16_t peeked_unit(const char *units, uint32_t size, uint32_t index) {
    uint16_t c = (uint8_t)units[index * size];
    if (size == 2) memcpy(&c, units + 2 * (size_t)index, sizeof c);
    return c;
}

// Returns the index of the last unit of the comment starting at `start`, noting whether it ends a line.
static uint32_t skip_peeked_comment(const char *units, uint32_t size, uint32_t count, uint32_t start, bool *newline) {
    bool line = peeked_unit(units, size, start + 1) == '/';
    for (uint32_t i = start + 3; i < count; i++) {
        uint16_t c = peeked_unit(units, size, i);
        if (line && c == '\n') {
            *newline = true;
            return i;
        }
        if (!line && c == '/' && peeked_unit(units, size, i - 1) == '*') return i;
    }
    return count;
}

static bool starts_statement_after_line_break(uint16_t c, uint16_t next) {
    if (c == '-' || c == '+') return next == c;
    return !strchr(".[?|^%<>,;)]}:=!&(/", c);
}

#endif
