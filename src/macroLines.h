#ifndef TREE_SITTER_C_MACRO_LINES_H_
#define TREE_SITTER_C_MACRO_LINES_H_

#include "directiveRaw.h"

typedef enum { MACRO_LINE_NONE, MACRO_LINE_END, MACRO_LINE_BODY } MacroLineKind;

// `position` is the end of a statement that consists of a macro name or call and that no semicolon ends.
// The other members serve the lines whose body may still turn out to be the first of several statements.
typedef struct {
    uint32_t position;
    MacroLineKind kind;
    uint32_t indent, body_indent, level, enclosing;
    bool body_is_do;
} MacroLine;

typedef struct {
    MacroLine *items;
    uint32_t count, capacity;
} MacroLines;

typedef enum {
    MACRO_WORD_ORDINARY,
    MACRO_WORD_NAME,
    MACRO_WORD_MACRO_CASE,
    MACRO_WORD_HEADER,
    MACRO_WORD_WHILE,
    MACRO_WORD_ELSE,
    MACRO_WORD_DO,
} MacroWordRole;

// MACRO_PHASE_OWED is the start of the statement that belongs to a preceding header, `else` or `do`.
typedef enum {
    MACRO_PHASE_CODE,
    MACRO_PHASE_START,
    MACRO_PHASE_OWED,
    MACRO_PHASE_NAME,
    MACRO_PHASE_HEADER,
    MACRO_PHASE_CALL,
} MacroPhase;

typedef struct {
    MacroPhase phase, group;
    // `open` is one more than the index of the innermost line whose body can still end.
    uint32_t depth, level, open, column, indent, statement_indent, statement_end;
    int32_t previous;
    bool newline, directive, commented, sign, macro_case, starts_body, follows_body;
} MacroLineCursor;

static uint32_t macro_line_position(TSLexer *lexer) {
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    return position.bytes;
}

static void macro_line_space(MacroLineCursor *cursor, int32_t c) {
    enum { TAB_WIDTH = 8 };
    if (!directive_newline(c)) {
        // A line that starts with a comment is indented as far as the comment.
        if (!cursor->commented) cursor->column += c == '\t' ? TAB_WIDTH - cursor->column % TAB_WIDTH : 1;
        return;
    }
    cursor->column = 0;
    cursor->commented = false;
    if (cursor->directive && cursor->previous != '\\') cursor->directive = false;
    cursor->newline = !cursor->directive;
    cursor->previous = 0;
}

// Whether a statement can start with the token of `c` and `next`; any other operator continues the line above.
static bool macro_line_starts_statement(int32_t c, int32_t next) {
    return preproc_word(c, false) || c == '*' || c == '(' || ((c == '+' || c == '-') && next == c);
}

static MacroLineKind macro_line_kind(const MacroLineCursor *cursor, int32_t c, int32_t next) {
    bool call = cursor->phase == MACRO_PHASE_CALL;
    if (!call && !(cursor->phase == MACRO_PHASE_NAME && cursor->macro_case)) return MACRO_LINE_NONE;
    if (c == '#' || c == '}' || (c == '{' && !call)) return MACRO_LINE_END;
    if (!macro_line_starts_statement(c, next)) return MACRO_LINE_NONE;
    if (cursor->indent <= cursor->statement_indent) return MACRO_LINE_END;
    return call ? MACRO_LINE_BODY : MACRO_LINE_NONE;
}

static void macro_line_push(MacroLines *lines, MacroLineCursor *cursor, MacroLineKind kind) {
    if (!directive_grow_items((void **)&lines->items, lines->count, &lines->capacity, sizeof(*lines->items))) return;
    lines->items[lines->count++] = (MacroLine){
        .position = cursor->statement_end,
        .kind = kind,
        .indent = cursor->statement_indent,
        .body_indent = cursor->indent,
        .level = cursor->level,
        .enclosing = cursor->open,
    };
    if (kind == MACRO_LINE_BODY) cursor->open = lines->count;
}

static void macro_line_close(const MacroLines *lines, MacroLineCursor *cursor) {
    while (cursor->open) {
        const MacroLine *line = &lines->items[cursor->open - 1];
        if (cursor->level > line->level || (cursor->level == line->level && cursor->indent > line->indent)) return;
        cursor->open = line->enclosing;
    }
}

static void macro_line_begin(MacroLines *lines, MacroLineCursor *cursor, int32_t c, int32_t next);

static bool macro_line_statement_start(const MacroLineCursor *cursor) {
    return cursor->phase == MACRO_PHASE_START || cursor->phase == MACRO_PHASE_OWED;
}

// Runs before the first character of each token outside comments. Returns false for the tokens of a directive.
static bool macro_line_token(MacroLines *lines, MacroLineCursor *cursor, int32_t c) {
    cursor->previous = c;
    if (cursor->directive) return false;
    if (!cursor->newline) return true;
    cursor->newline = false;
    if (c == '#') {
        if (macro_line_kind(cursor, c, 0)) {
            macro_line_push(lines, cursor, MACRO_LINE_END);
            cursor->phase = MACRO_PHASE_START;
        }
        cursor->directive = true;
        return false;
    }
    cursor->indent = cursor->column;
    // Conditional branches can leave groups unbalanced, so a brace that closes a definition ends all of them.
    if (c == '}' && !cursor->indent) cursor->depth = cursor->level = 0;
    // The character after a sign is known once the sign is consumed.
    cursor->sign = c == '+' || c == '-';
    if (!cursor->sign) macro_line_begin(lines, cursor, c, 0);
    return true;
}

// Classifies the first token of a line.
static void macro_line_begin(MacroLines *lines, MacroLineCursor *cursor, int32_t c, int32_t next) {
    cursor->sign = false;
    MacroLineKind kind = macro_line_kind(cursor, c, next);
    if (kind) cursor->phase = MACRO_PHASE_START;
    if (macro_line_statement_start(cursor)) macro_line_close(lines, cursor);
    cursor->starts_body = kind == MACRO_LINE_BODY;
    cursor->follows_body = !cursor->starts_body && cursor->phase == MACRO_PHASE_START;
    if (kind) macro_line_push(lines, cursor, kind);
}

// An unbraced body is one statement, so another one at the indentation of its first line shows that the macro only opens
// an indented run, as ZEND_PARSE_PARAMETERS_START(1, 2) does. Deeper lines belong to a statement nested in the body.
static void macro_line_next_statement(MacroLines *lines, MacroLineCursor *cursor, MacroWordRole role) {
    MacroLine *line = cursor->open ? &lines->items[cursor->open - 1] : NULL;
    bool follows = cursor->follows_body;
    if (cursor->starts_body && line) line->body_is_do = role == MACRO_WORD_DO;
    cursor->starts_body = cursor->follows_body = false;
    if (!follows || !line || line->level != cursor->level || cursor->indent > line->body_indent) return;
    if (role == MACRO_WORD_ELSE || (role == MACRO_WORD_WHILE && line->body_is_do)) return;
    line->kind = MACRO_LINE_END;
    cursor->open = line->enclosing;
}

// The word and punctuation functions run after the lexer consumes their token.
static void macro_line_word(MacroLines *lines, MacroLineCursor *cursor, TSLexer *lexer, MacroWordRole role) {
    if (cursor->depth) return;
    macro_line_next_statement(lines, cursor, role);
    if (role == MACRO_WORD_HEADER || role == MACRO_WORD_WHILE) cursor->phase = MACRO_PHASE_HEADER;
    else if (role == MACRO_WORD_ELSE || role == MACRO_WORD_DO) cursor->phase = MACRO_PHASE_OWED;
    else if (macro_line_statement_start(cursor) && role != MACRO_WORD_ORDINARY) {
        cursor->phase = MACRO_PHASE_NAME;
        cursor->macro_case = role == MACRO_WORD_MACRO_CASE;
        cursor->statement_indent = cursor->indent;
        cursor->statement_end = macro_line_position(lexer);
    } else cursor->phase = MACRO_PHASE_CODE;
}

static MacroPhase macro_line_group(MacroPhase phase) {
    if (phase == MACRO_PHASE_NAME) return MACRO_PHASE_CALL;
    return phase == MACRO_PHASE_HEADER ? MACRO_PHASE_OWED : MACRO_PHASE_CODE;
}

static void macro_line_nested_punctuation(MacroLineCursor *cursor, TSLexer *lexer, int32_t c) {
    if (c == '(') cursor->depth++;
    if (c != ')' || --cursor->depth) return;
    cursor->phase = cursor->group;
    if (cursor->phase == MACRO_PHASE_CALL) cursor->statement_end = macro_line_position(lexer);
}

static void macro_line_punctuation(MacroLines *lines, MacroLineCursor *cursor, TSLexer *lexer, int32_t c) {
    if (cursor->sign) macro_line_begin(lines, cursor, c, lexer->lookahead);
    if (cursor->depth) {
        macro_line_nested_punctuation(cursor, lexer, c);
        return;
    }
    if (c != '}') macro_line_next_statement(lines, cursor, MACRO_WORD_ORDINARY);
    if (c == '(') {
        cursor->group = macro_line_group(cursor->phase);
        cursor->depth = 1;
    }
    if (c == '{') cursor->level++;
    if (c == '}' && cursor->level) cursor->level--;
    cursor->phase = c == ';' || c == '{' || c == '}' || c == ':' ? MACRO_PHASE_START : MACRO_PHASE_CODE;
}

static MacroLineKind macro_line_at(const MacroLines *lines, TSLexer *lexer) {
    if (!lines->count) return MACRO_LINE_NONE;
    uint32_t position = macro_line_position(lexer);
    uint32_t low = 0, high = lines->count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        const MacroLine *line = &lines->items[mid];
        if (line->position == position) return line->kind;
        if (line->position < position) low = mid + 1;
        else high = mid;
    }
    return MACRO_LINE_NONE;
}

#endif
