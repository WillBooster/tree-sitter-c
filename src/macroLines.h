#ifndef TREE_SITTER_C_MACRO_LINES_H_
#define TREE_SITTER_C_MACRO_LINES_H_

#include "directiveRaw.h"

typedef enum { MACRO_LINE_NONE, MACRO_LINE_END, MACRO_LINE_BODY } MacroLineKind;

// `position` is the end of a statement that consists of a macro name or call and that no semicolon ends.
typedef struct {
    uint32_t position;
    MacroLineKind kind;
} MacroLine;

typedef struct {
    MacroLine *items;
    uint32_t count, capacity;
} MacroLines;

typedef enum { MACRO_WORD_ORDINARY, MACRO_WORD_NAME, MACRO_WORD_MACRO_CASE, MACRO_WORD_HEADER, MACRO_WORD_PREFIX } MacroWordRole;

typedef enum { MACRO_PHASE_CODE, MACRO_PHASE_START, MACRO_PHASE_NAME, MACRO_PHASE_HEADER, MACRO_PHASE_CALL } MacroPhase;

typedef struct {
    MacroPhase phase, group;
    uint32_t depth, line_start, indent, statement_indent, statement_end;
    int32_t previous;
    bool newline, directive, macro_case;
} MacroLineCursor;

static uint32_t macro_line_position(TSLexer *lexer) {
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    return position.bytes;
}

static void macro_line_newline(MacroLineCursor *cursor, TSLexer *lexer) {
    cursor->line_start = macro_line_position(lexer);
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

// Runs before the first character of each token outside comments. Returns false for the tokens of a directive.
static bool macro_line_token(MacroLines *lines, MacroLineCursor *cursor, TSLexer *lexer) {
    int32_t c = lexer->lookahead;
    cursor->previous = c;
    if (cursor->directive) return false;
    if (!cursor->newline) return true;
    cursor->newline = false;
    cursor->indent = macro_line_position(lexer) - cursor->line_start;
    // Conditional branches can leave parentheses unbalanced, so a brace that closes a definition ends every group.
    if (c == '}' && !cursor->indent) cursor->depth = 0;
    MacroLineKind kind = macro_line_kind(cursor, c);
    if (kind && directive_grow_items((void **)&lines->items, lines->count, &lines->capacity, sizeof(*lines->items)))
        lines->items[lines->count++] = (MacroLine){cursor->statement_end, kind};
    if (kind || cursor->phase == MACRO_PHASE_HEADER) cursor->phase = MACRO_PHASE_START;
    cursor->directive = c == '#';
    return !cursor->directive;
}

// The word and punctuation functions run after the lexer consumes their token.
static void macro_line_word(MacroLineCursor *cursor, TSLexer *lexer, MacroWordRole role) {
    if (cursor->depth) return;
    bool starts = cursor->phase == MACRO_PHASE_START || cursor->phase == MACRO_PHASE_HEADER;
    if (role == MACRO_WORD_HEADER) cursor->phase = MACRO_PHASE_HEADER;
    else if (role == MACRO_WORD_PREFIX) cursor->phase = MACRO_PHASE_START;
    else if (starts && role != MACRO_WORD_ORDINARY) {
        cursor->phase = MACRO_PHASE_NAME;
        cursor->macro_case = role == MACRO_WORD_MACRO_CASE;
        cursor->statement_indent = cursor->indent;
        cursor->statement_end = macro_line_position(lexer);
    } else cursor->phase = MACRO_PHASE_CODE;
}

static MacroPhase macro_line_group(MacroPhase phase) {
    if (phase == MACRO_PHASE_NAME) return MACRO_PHASE_CALL;
    return phase == MACRO_PHASE_HEADER ? MACRO_PHASE_HEADER : MACRO_PHASE_CODE;
}

static void macro_line_nested_punctuation(MacroLineCursor *cursor, TSLexer *lexer, int32_t c) {
    if (c == '(') cursor->depth++;
    if (c != ')' || --cursor->depth) return;
    cursor->phase = cursor->group;
    if (cursor->phase == MACRO_PHASE_CALL) cursor->statement_end = macro_line_position(lexer);
}

static void macro_line_punctuation(MacroLineCursor *cursor, TSLexer *lexer, int32_t c) {
    if (cursor->depth) {
        macro_line_nested_punctuation(cursor, lexer, c);
        return;
    }
    if (c == '(') {
        cursor->group = macro_line_group(cursor->phase);
        cursor->depth = 1;
    }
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
