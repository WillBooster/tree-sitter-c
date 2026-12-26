#ifndef TREE_SITTER_C_MACRO_LINES_H_
#define TREE_SITTER_C_MACRO_LINES_H_

#include "directiveRaw.h"
#include "markedPointer.h"

typedef enum { MACRO_LINE_NONE, MACRO_LINE_END, MACRO_LINE_BODY } MacroLineKind;

// `position` is the end of a statement that consists of a macro name or call and that no semicolon ends.
typedef struct {
    uint32_t position;
    MacroLineKind kind;
} MacroLine;

typedef struct {
    MacroLine *items;
    uint32_t count, capacity;
    AnnotationRun calls;  // Starts of the statements that consist of a macro call, as `DECLARE_BITMAP(map, 8);`.
    AnnotationRun objects;  // Starts of the calls that a braced initializer follows, as `DEVICE_API(gpio, api) = { 0 };`.
} MacroLines;

typedef enum {
    MACRO_WORD_ORDINARY,
    MACRO_WORD_NAME,
    MACRO_WORD_MACRO_CASE,
    MACRO_WORD_HEADER,
    MACRO_WORD_PREFIX,
} MacroWordRole;

typedef enum { MACRO_PHASE_CODE, MACRO_PHASE_START, MACRO_PHASE_NAME, MACRO_PHASE_HEADER, MACRO_PHASE_CALL, MACRO_PHASE_BODY } MacroPhase;

// The tokens since a member ended at a newline. One name before a `;` declares that member, as in `LIST(port)\n ports;`.
typedef enum { MEMBER_END_CERTAIN, MEMBER_END_LINE, MEMBER_END_NAME } MacroMemberEnd;

// The tokens after a call that starts a statement. Only a braced initializer shows that the macro declares an object:
// `REGISTER(x) = 1;` assigns to one.
typedef enum { MACRO_OBJECT_NONE, MACRO_OBJECT_BOUNDS, MACRO_OBJECT_BOUND, MACRO_OBJECT_ASSIGNED } MacroObjectState;

typedef struct {
    MacroPhase phase, group;
    // `body_group` is one more than the index of the line whose body starts with a group that is still undecided.
    // `body_call` is the same for a call on the line of the macro, which is a body only if a `;` follows.
    uint32_t depth, column, indent, statement_indent, statement_end, body_group, body_call;
    int32_t previous;
    bool newline, directive, commented, sign, macro_case, opening, opened;
    MacroMemberEnd member_end;
    MacroObjectState object;
    bool several_arguments;
    uint32_t brackets;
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
    // Layout cannot tell an iterator from a macro that opens an indented run, but the latter says so in its name.
    if (cursor->opening) return MACRO_LINE_END;
    return call ? MACRO_LINE_BODY : MACRO_LINE_NONE;
}

static uint32_t macro_line_push(MacroLines *lines, uint32_t position, MacroLineKind kind);

static void macro_line_begin(MacroLines *lines, MacroLineCursor *cursor, int32_t c, int32_t next) {
    cursor->sign = false;
    MacroLineKind kind = macro_line_kind(cursor, c, next);
    if (!kind) return;
    if (kind == MACRO_LINE_END && cursor->phase == MACRO_PHASE_CALL && c != '*' && annotation_run_open(&lines->calls)) {
        annotation_run_confirm(&lines->calls);
        if (preproc_word(c, false)) cursor->member_end = MEMBER_END_LINE;
    }
    cursor->phase = MACRO_PHASE_START;
    uint32_t line = macro_line_push(lines, cursor->statement_end, kind);
    if (line) cursor->body_group = kind == MACRO_LINE_BODY && c == '(' ? line : 0;
}

// Returns one more than the index of the line, or zero without memory.
static uint32_t macro_line_push(MacroLines *lines, uint32_t position, MacroLineKind kind) {
    if (!directive_grow_items((void **)&lines->items, lines->count, &lines->capacity, sizeof(*lines->items))) return 0;
    lines->items[lines->count++] = (MacroLine){position, kind};
    return lines->count;
}

// Runs before the first character of each token outside comments. Returns false for the tokens of a directive.
static bool macro_line_token(MacroLines *lines, MacroLineCursor *cursor, int32_t c) {
    cursor->previous = c;
    if (cursor->directive) return false;
    if (!cursor->newline) return true;
    cursor->newline = false;
    cursor->directive = c == '#';
    if (!cursor->directive) cursor->indent = cursor->column;
    // Conditional branches can leave parentheses unbalanced, so a brace that closes a definition ends all of them.
    if (c == '}' && !cursor->indent) cursor->depth = 0;
    // The character after a sign is known once the sign is consumed.
    cursor->sign = c == '+' || c == '-';
    if (!cursor->sign) macro_line_begin(lines, cursor, c, 0);
    return !cursor->directive;
}

// The word and punctuation functions run after the lexer consumes their token.
// `opening` tells whether the name of a macro says that it opens a run of statements.
static void macro_line_word(MacroLines *lines, MacroLineCursor *cursor, TSLexer *lexer, uint32_t start, MacroWordRole role, bool opening) {
    cursor->opened = false;
    if (cursor->depth) return;
    cursor->member_end = cursor->member_end == MEMBER_END_LINE && role != MACRO_WORD_ORDINARY ? MEMBER_END_NAME : MEMBER_END_CERTAIN;
    annotation_run_drop(&lines->calls);
    if (cursor->object != MACRO_OBJECT_BOUNDS) cursor->object = MACRO_OBJECT_NONE;
    cursor->body_group = 0;
    cursor->body_call = 0;
    // `API(int) f(void);` is a declaration.
    bool name = role == MACRO_WORD_NAME || role == MACRO_WORD_MACRO_CASE;
    if (cursor->phase == MACRO_PHASE_CALL && name && cursor->indent && !cursor->macro_case && !cursor->opening) {
        cursor->phase = MACRO_PHASE_BODY;
    } else if (role == MACRO_WORD_HEADER) cursor->phase = MACRO_PHASE_HEADER;
    else if (role == MACRO_WORD_PREFIX) cursor->phase = MACRO_PHASE_START;
    else if (cursor->phase == MACRO_PHASE_START && name) {
        cursor->phase = MACRO_PHASE_NAME;
        annotation_run_add(&lines->calls, start, true);
        annotation_run_drop(&lines->objects);
        annotation_run_add(&lines->objects, start, true);
        cursor->macro_case = role == MACRO_WORD_MACRO_CASE;
        cursor->opening = opening;
        cursor->statement_indent = cursor->indent;
        cursor->statement_end = macro_line_position(lexer);
    } else cursor->phase = MACRO_PHASE_CODE;
}

static MacroPhase macro_line_group(MacroPhase phase) {
    if (phase == MACRO_PHASE_NAME) return MACRO_PHASE_CALL;
    return phase == MACRO_PHASE_HEADER ? MACRO_PHASE_START : MACRO_PHASE_CODE;
}

static void macro_line_nested_punctuation(MacroLineCursor *cursor, TSLexer *lexer, int32_t c) {
    if (c == ',' && cursor->depth == 1) cursor->several_arguments = true;
    if (c == '(') cursor->depth++;
    if (c != ')' || --cursor->depth) return;
    cursor->phase = cursor->group;
    if (cursor->phase == MACRO_PHASE_CALL) cursor->statement_end = macro_line_position(lexer);
}

static void macro_line_call_punctuation(MacroLines *lines, MacroLineCursor *cursor, int32_t c) {
    bool pointer = cursor->opened && c == '*';  // `T (*x);` declares a pointer.
    cursor->opened = !cursor->depth && c == '(';
    if (cursor->member_end == MEMBER_END_NAME && (c == ';' || c == ',' || c == '[' || c == ':')) lines->calls.confirmed--;
    cursor->member_end = MEMBER_END_CERTAIN;
    if (!cursor->depth && (c == ';' || (c == '[' && cursor->macro_case)) && cursor->phase == MACRO_PHASE_CALL) annotation_run_confirm(&lines->calls);
    if (pointer || (!cursor->depth && !(c == '(' && cursor->phase == MACRO_PHASE_NAME))) annotation_run_drop(&lines->calls);
}

static void macro_line_settle_body(MacroLines *lines, MacroLineCursor *cursor, bool statement) {
    // `(a, b);` alone is the second argument list of the call above, as in CURRIED(f).
    if (cursor->body_group && statement) lines->items[cursor->body_group - 1].kind = MACRO_LINE_NONE;
    if (cursor->body_call && statement) lines->items[cursor->body_call - 1].kind = MACRO_LINE_BODY;
    cursor->body_group = cursor->body_call = 0;
}

// Runs outside parentheses.
static void macro_line_object(MacroLines *lines, MacroLineCursor *cursor, int32_t c) {
    if (cursor->object == MACRO_OBJECT_BOUNDS) {
        cursor->brackets += c == '[' ? 1 : 0;
        if (c == ']' && !--cursor->brackets) cursor->object = MACRO_OBJECT_BOUND;
        return;
    }
    // `foo_t (x) = { 1 };` declares `x`.
    bool call = cursor->phase == MACRO_PHASE_CALL && (cursor->macro_case || cursor->several_arguments);
    bool declarator = call || cursor->object == MACRO_OBJECT_BOUND;
    if (cursor->object == MACRO_OBJECT_ASSIGNED && c == '{') annotation_run_confirm(&lines->objects);
    cursor->object = !declarator ? MACRO_OBJECT_NONE : c == '[' ? MACRO_OBJECT_BOUNDS : c == '=' ? MACRO_OBJECT_ASSIGNED : MACRO_OBJECT_NONE;
    cursor->brackets = 1;
}

static void macro_line_punctuation(MacroLines *lines, MacroLineCursor *cursor, TSLexer *lexer, int32_t c) {
    if (cursor->sign) macro_line_begin(lines, cursor, c, lexer->lookahead);
    macro_line_call_punctuation(lines, cursor, c);
    if (cursor->depth) {
        macro_line_nested_punctuation(cursor, lexer, c);
        return;
    }
    macro_line_object(lines, cursor, c);
    if (c == '(') {
        // Another group after the first one, as in `(*f)(x);`, makes the line a statement.
        if (cursor->phase == MACRO_PHASE_CODE) cursor->body_group = 0;
        cursor->body_call = cursor->phase == MACRO_PHASE_BODY ? macro_line_push(lines, cursor->statement_end, MACRO_LINE_NONE) : 0;
        cursor->group = macro_line_group(cursor->phase);
        cursor->depth = 1;
        cursor->several_arguments = false;
    } else {
        macro_line_settle_body(lines, cursor, c == ';');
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
