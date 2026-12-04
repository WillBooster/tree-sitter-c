#ifndef TREE_SITTER_C_MACRO_BODY_BREAK_H_
#define TREE_SITTER_C_MACRO_BODY_BREAK_H_

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#include "tree_sitter/parser.h"

#define MACRO_BODY_BREAK_MAX_COMMENTS 8
#define MACRO_BODY_BREAK_MAX_COMMENT_UNITS 4096

typedef enum { COMMENT_NONE, COMMENT_SKIPPED, COMMENT_TOO_LONG } CommentSkip;

static CommentSkip skip_comment(TSLexer *lexer, uint32_t *budget, bool *newline);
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
    uint32_t budget = MACRO_BODY_BREAK_MAX_COMMENT_UNITS;
    *consumed = false;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (c == ' ' || (uint32_t)(c - '\t') < 5) {
            newline |= c == '\n';
            lexer->advance(lexer, true);
        } else if (c == '/') {
            // The token ends before the first comment so that the comment stays a `comment` extra. The scan reruns after
            // each comment that the parser consumes, so it reads a bounded number and length of them to stay linear,
            // and a body is assumed beyond them.
            if (!marked) lexer->mark_end(lexer);
            marked = true;
            *consumed = true;
            CommentSkip skipped = ++comments > MACRO_BODY_BREAK_MAX_COMMENTS ? COMMENT_TOO_LONG : skip_comment(lexer, &budget, &newline);
            if (skipped == COMMENT_NONE) return false;
            if (skipped == COMMENT_TOO_LONG) {
                comments = MACRO_BODY_BREAK_MAX_COMMENTS + 1;
                break;
            }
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

// Skips a comment from its `/`, including a line comment's newline, which it notes. Fails at a `/` that starts no comment, and stops
// once it has read `*budget` characters in all, so a scan that reruns after each comment stays linear.
static CommentSkip skip_comment(TSLexer *lexer, uint32_t *budget, bool *newline) {
    lexer->advance(lexer, true);
    bool line = lexer->lookahead == '/';
    if (!line && lexer->lookahead != '*') return COMMENT_NONE;
    lexer->advance(lexer, true);
    int32_t previous = 0;
    while (!lexer->eof(lexer)) {
        if (*budget == 0) return COMMENT_TOO_LONG;
        (*budget)--;
        int32_t c = lexer->lookahead;
        lexer->advance(lexer, true);
        if (c == '\\' && (lexer->lookahead == '\n' || lexer->lookahead == '\r')) {
            // A line splice joins the lines without changing the comment's last character.
            if (lexer->lookahead == '\r') lexer->advance(lexer, true);
            if (lexer->lookahead == '\n') lexer->advance(lexer, true);
            continue;
        }
        if (line && c == '\n') {
            *newline = true;
            return COMMENT_SKIPPED;
        }
        if (!line && previous == '*' && c == '/') return COMMENT_SKIPPED;
        previous = c;
    }
    return COMMENT_SKIPPED;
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
