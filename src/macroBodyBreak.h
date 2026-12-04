#ifndef TREE_SITTER_C_MACRO_BODY_BREAK_H_
#define TREE_SITTER_C_MACRO_BODY_BREAK_H_

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#include "tree_sitter/parser.h"

#define MACRO_BODY_BREAK_MAX_COMMENTS 8

static bool skip_comment(TSLexer *lexer);
static bool starts_statement_after_line_break(TSLexer *lexer);

// Emits an empty token before the body of an unbraced macro block statement when the body starts on a later line and is
// not an expression continued from the previous line, such as `\n\t->field = value;`. A `(` starts a body, as in a
// cast `\n\t(void)f();`, rather than a call of the returned function. It reads past spaces and
// comments with `advance`, so the decision does not depend on how the input is split into chunks; `*consumed` reports
// whether it read anything when it emits nothing.
static bool scan_macro_body_break(TSLexer *lexer, TSSymbol symbol, bool *consumed) {
    bool newline = false;
    bool marked = false;
    unsigned comments = 0;
    *consumed = false;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (c == ' ' || (uint32_t)(c - '\t') < 5) {
            newline |= c == '\n';
            lexer->advance(lexer, true);
        } else if (c == '/') {
            // The token ends before the first comment so that the comment stays a `comment` extra. The scan reruns after
            // each comment that the parser consumes, so it reads a bounded number of them to stay linear, and a body is
            // assumed beyond them.
            if (!marked) lexer->mark_end(lexer);
            marked = true;
            *consumed = true;
            if (++comments > MACRO_BODY_BREAK_MAX_COMMENTS) break;
            if (!skip_comment(lexer)) return false;
        } else {
            break;
        }
        *consumed = true;
    }
    if (!newline) return false;
    if (!marked) lexer->mark_end(lexer);
    if (comments <= MACRO_BODY_BREAK_MAX_COMMENTS && !starts_statement_after_line_break(lexer)) return false;
    lexer->result_symbol = symbol;
    return true;
}

// Skips a comment from its `/`, leaving a line comment's newline. Fails at a `/` that starts no comment.
static bool skip_comment(TSLexer *lexer) {
    lexer->advance(lexer, true);
    if (lexer->lookahead == '/') {
        while (!lexer->eof(lexer) && lexer->lookahead != '\n') lexer->advance(lexer, true);
        return true;
    }
    if (lexer->lookahead != '*') return false;
    lexer->advance(lexer, true);
    for (int32_t previous = 0; !lexer->eof(lexer); lexer->advance(lexer, true)) {
        if (previous == '*' && lexer->lookahead == '/') {
            lexer->advance(lexer, true);
            return true;
        }
        previous = lexer->lookahead;
    }
    return true;
}

static bool starts_statement_after_line_break(TSLexer *lexer) {
    int32_t c = lexer->lookahead;
    if (c == '-' || c == '+') {
        lexer->advance(lexer, false);
        return lexer->lookahead == c;
    }
    return c >= 0x80 || !strchr(".[?|^%<>,;)]}:=!&/", c);
}

#endif
