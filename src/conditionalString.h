#ifndef TREE_SITTER_C_CONDITIONAL_STRING_H_
#define TREE_SITTER_C_CONDITIONAL_STRING_H_

#include "markedPointer.h"

typedef enum {
    STRING_NONE,
    STRING_LITERAL,  // After a string literal and the names that follow it, as `PRIu64` in `"%" PRIu64`.
    STRING_GROUP,    // In a group after a literal.
} StringState;

// Positions of the `#if` groups that continue a string literal, as each of their branches has only literals, names and
// such groups. A group without tokens continues it only if a later part does, since `{ "a"\n#if 0\n#endif\n, "b" }` has
// it between two elements.
typedef struct {
    AnnotationRun groups;
    StringState state;
    uint32_t depth;     // Open groups after the literal.
    uint32_t position;  // Of the last directive.
    bool command;       // The next word names a directive.
    bool filled;        // The outermost open group has a token.
} ConditionalStrings;

static void conditional_string_reset(ConditionalStrings *strings);

static void conditional_string_directive(ConditionalStrings *strings, uint32_t position) {
    strings->command = strings->state != STRING_NONE;
    strings->position = position;
}

static void conditional_string_command(ConditionalStrings *strings, const char *word) {
    if (!strings->command) return;
    strings->command = false;
    static const char *const openers[] = {"if", "ifdef", "ifndef"};
    static const char *const branches[] = {"elif", "elifdef", "elifndef", "else"};
    if (function_macro_word_in(word, openers, sizeof(openers) / sizeof(openers[0]))) {
        annotation_run_add(&strings->groups, strings->position, true);
        if (!strings->depth++) strings->filled = false;
        strings->state = STRING_GROUP;
    } else if (strings->state == STRING_GROUP && !strcmp(word, "endif")) {
        if (--strings->depth) return;
        if (strings->filled) annotation_run_confirm(&strings->groups);
        strings->state = STRING_LITERAL;
    } else if (strings->state != STRING_GROUP || !function_macro_word_in(word, branches, sizeof(branches) / sizeof(branches[0]))) {
        conditional_string_reset(strings);
    }
}

static void conditional_string_token(ConditionalStrings *strings, int32_t c, bool identifier) {
    if (!identifier && c != '"') conditional_string_reset(strings);
    else if (strings->state == STRING_GROUP) strings->filled = true;
    else {
        if (strings->state == STRING_LITERAL) annotation_run_confirm(&strings->groups);
        if (c == '"') strings->state = STRING_LITERAL;
    }
}

static void conditional_string_reset(ConditionalStrings *strings) {
    annotation_run_drop(&strings->groups);
    strings->state = STRING_NONE;
    strings->depth = 0;
}

#endif
