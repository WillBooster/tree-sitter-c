#ifndef TREE_SITTER_C_MACRO_LINES_H_
#define TREE_SITTER_C_MACRO_LINES_H_

#include "directiveRaw.h"

typedef enum { MACRO_LINE_NONE, MACRO_LINE_END, MACRO_LINE_BODY } MacroLineKind;

// `position` is the end of a statement that consists of a macro name or call and that no semicolon ends.
// The other members serve the lines whose body may still turn out to be the first of several statements.
typedef struct {
    uint32_t position;
    MacroLineKind kind;
    uint32_t indent, level, enclosing;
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
    MACRO_WORD_ELSE,
    MACRO_WORD_DO,
} MacroWordRole;

typedef enum { MACRO_PHASE_CODE, MACRO_PHASE_START, MACRO_PHASE_NAME, MACRO_PHASE_HEADER, MACRO_PHASE_CALL } MacroPhase;

typedef struct {
    MacroPhase phase, group;
    // `open` is one more than the index of the innermost line whose body can still end.
    uint32_t depth, level, open, column, indent, statement_indent, statement_end;
    int32_t previous;
    bool newline, directive, macro_case, follows_body;
} MacroLineCursor;

static uint32_t macro_line_position(TSLexer *lexer) {
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    return position.bytes;
}

static void macro_line_space(MacroLineCursor *cursor, int32_t c) {
    enum { TAB_WIDTH = 8 };
    if (!directive_newline(c)) {
        cursor->column += c == '\t' ? TAB_WIDTH - cursor->column % TAB_WIDTH : 1;
        return;
    }
    cursor->column = 0;
    if (cursor->directive && cursor->previous != '\\') cursor->directive = false;
    cursor->newline = !cursor->directive;
    cursor->previous = 0;
}

static MacroLineKind macro_line_kind(const MacroLineCursor *cursor, int32_t c) {
    bool call = cursor->phase == MACRO_PHASE_CALL;
    if (!call && !(cursor->phase == MACRO_PHASE_NAME && cursor->macro_case)) return MACRO_LINE_NONE;
    if (c == '#' || c == '}' || (c == '{' && !call)) return MACRO_LINE_END;
    bool word = preproc_word(c, false);
    if (cursor->indent <= cursor->statement_indent) return word ? MACRO_LINE_END : MACRO_LINE_NONE;
    return call && (word || c == '*' || c == '+' || c == '(') ? MACRO_LINE_BODY : MACRO_LINE_NONE;
}

static void macro_line_push(MacroLines *lines, MacroLineCursor *cursor, MacroLineKind kind) {
    if (!directive_grow_items((void **)&lines->items, lines->count, &lines->capacity, sizeof(*lines->items))) return;
    lines->items[lines->count++] =
        (MacroLine){cursor->statement_end, kind, cursor->statement_indent, cursor->level, cursor->open};
    if (kind == MACRO_LINE_BODY) cursor->open = lines->count;
}

static void macro_line_close(const MacroLines *lines, MacroLineCursor *cursor) {
    while (cursor->open) {
        const MacroLine *line = &lines->items[cursor->open - 1];
        if (cursor->level > line->level || (cursor->level == line->level && cursor->indent > line->indent)) return;
        cursor->open = line->enclosing;
    }
}

// Runs before the first character of each token outside comments. Returns false for the tokens of a directive.
static bool macro_line_token(MacroLines *lines, MacroLineCursor *cursor, int32_t c) {
    cursor->previous = c;
    if (cursor->directive) return false;
    if (!cursor->newline) return true;
    cursor->newline = false;
    if (c == '#') {
        if (macro_line_kind(cursor, c)) {
            macro_line_push(lines, cursor, MACRO_LINE_END);
            cursor->phase = MACRO_PHASE_START;
        }
        cursor->directive = true;
        return false;
    }
    cursor->indent = cursor->column;
    // Conditional branches can leave groups unbalanced, so a brace that closes a definition ends all of them.
    if (c == '}' && !cursor->indent) cursor->depth = cursor->level = 0;
    MacroLineKind kind = macro_line_kind(cursor, c);
    if (kind) cursor->phase = MACRO_PHASE_START;
    if (cursor->phase == MACRO_PHASE_START) macro_line_close(lines, cursor);
    cursor->follows_body = kind != MACRO_LINE_BODY && cursor->phase == MACRO_PHASE_START;
    if (kind) macro_line_push(lines, cursor, kind);
    return true;
}

// An unbraced body is one statement, so a second one at its depth shows that the macro only opens an indented run, as
// ZEND_PARSE_PARAMETERS_START(1, 2) does.
static void macro_line_next_statement(MacroLines *lines, MacroLineCursor *cursor) {
    if (!cursor->follows_body || !cursor->open || lines->items[cursor->open - 1].level != cursor->level) return;
    MacroLine *line = &lines->items[cursor->open - 1];
    line->kind = MACRO_LINE_END;
    cursor->open = line->enclosing;
}

// The word and punctuation functions run after the lexer consumes their token.
static void macro_line_word(MacroLines *lines, MacroLineCursor *cursor, TSLexer *lexer, MacroWordRole role) {
    if (cursor->depth) return;
    if (role != MACRO_WORD_ELSE && role != MACRO_WORD_HEADER) macro_line_next_statement(lines, cursor);
    cursor->follows_body = false;
    if (role == MACRO_WORD_HEADER) cursor->phase = MACRO_PHASE_HEADER;
    else if (role == MACRO_WORD_ELSE || role == MACRO_WORD_DO) cursor->phase = MACRO_PHASE_START;
    else if (cursor->phase == MACRO_PHASE_START && role != MACRO_WORD_ORDINARY) {
        cursor->phase = MACRO_PHASE_NAME;
        cursor->macro_case = role == MACRO_WORD_MACRO_CASE;
        cursor->statement_indent = cursor->indent;
        cursor->statement_end = macro_line_position(lexer);
    } else cursor->phase = MACRO_PHASE_CODE;
}

static MacroPhase macro_line_group(MacroPhase phase) {
    if (phase == MACRO_PHASE_NAME) return MACRO_PHASE_CALL;
    return phase == MACRO_PHASE_HEADER ? MACRO_PHASE_START : MACRO_PHASE_CODE;
}

static void macro_line_nested_punctuation(MacroLineCursor *cursor, TSLexer *lexer, int32_t c) {
    if (c == '(') cursor->depth++;
    if (c != ')' || --cursor->depth) return;
    cursor->phase = cursor->group;
    if (cursor->phase == MACRO_PHASE_CALL) cursor->statement_end = macro_line_position(lexer);
}

static void macro_line_punctuation(MacroLines *lines, MacroLineCursor *cursor, TSLexer *lexer, int32_t c) {
    if (cursor->depth) {
        macro_line_nested_punctuation(cursor, lexer, c);
        return;
    }
    if (c == '(' || c == '*' || c == '{') macro_line_next_statement(lines, cursor);
    cursor->follows_body = false;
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
