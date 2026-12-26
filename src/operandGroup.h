#ifndef TREE_SITTER_C_OPERAND_GROUP_H_
#define TREE_SITTER_C_OPERAND_GROUP_H_

#include "directiveFacts.h"
#include "functionMacro.h"

typedef struct {
    uint32_t position;
    uint32_t parent;  // One more than the index of the group around it, or 0.
    bool after_operand;
    bool started;     // The current branch has a token.
    bool ampersand;   // The current branch has only a `&` after the operand: `&&` continues it, and `&x` is another value.
    bool operands;    // A branch starts with an operator after the operand, or ends with one.
} OperandGroup;

// The `#if` groups of a file, of which those that `operands` marks add operands to the expression around them, as in
// `a\n#if X\n || b\n#endif` and `x =\n#if X\n a |\n#endif\n b`. The grammar alone would have to read every other
// group beside an operand in two ways.
typedef struct {
    OperandGroup *items;
    uint32_t count, capacity;
    uint32_t open;      // One more than the index of the innermost open group, or 0.
    uint32_t position;  // Of the last directive.
    bool command;       // The next word names a directive.
    bool operand;       // The previous token ends an operand.
    bool joins;         // The previous token is `|` or `&`, or ends a group whose branch ends with one.
} OperandGroups;

static void operand_group_directive(OperandGroups *groups, uint32_t position) {
    groups->command = true;
    groups->position = position;
}

static void operand_group_command(OperandGroups *groups, const char *word) {
    if (!groups->command) return;
    groups->command = false;
    if (!strncmp(word, "if", 2)) {
        if (!directive_grow_items((void **)&groups->items, groups->count, &groups->capacity, sizeof(*groups->items))) return;
        groups->items[groups->count++] = (OperandGroup){.position = groups->position, .parent = groups->open, .after_operand = groups->operand};
        groups->open = groups->count;
    } else if (groups->open && (!strcmp(word, "endif") || !strncmp(word, "el", 2))) {
        OperandGroup *group = &groups->items[groups->open - 1];
        group->operands |= group->started && groups->joins;
        if (*word == 'e' && word[1] == 'n') {
            groups->joins = group->operands;
            groups->open = group->parent;
        } else {
            group->started = group->ampersand = false;
            groups->operand = group->after_operand;
        }
    }
}

static void operand_group_token(OperandGroups *groups, int32_t c, bool identifier) {
    for (uint32_t i = groups->open; i && groups->items[i - 1].ampersand; i = groups->items[i - 1].parent) {
        groups->items[i - 1].ampersand = false;
        groups->items[i - 1].operands |= c == '&';
    }
    // A group that has started lies only in groups that have started too.
    for (uint32_t i = groups->open; i && !groups->items[i - 1].started; i = groups->items[i - 1].parent) {
        groups->items[i - 1].started = true;
        groups->items[i - 1].operands |= groups->operand && c == '|';
        groups->items[i - 1].ampersand = groups->operand && c == '&';
    }
    groups->joins = c == '|' || c == '&';
    groups->operand = identifier || (c >= '0' && c <= '9') || c == ')' || c == ']' || c == '"' || c == '\'';
}

// `&x` after `return` is an operand of its own.
static void operand_group_name(OperandGroups *groups, const char *word) {
    if (!strcmp(word, "return")) groups->operand = false;
}

static bool operand_group_at(const OperandGroups *groups, TSLexer *lexer) {
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = 0, high = groups->count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (groups->items[mid].position < position.bytes) low = mid + 1;
        else high = mid;
    }
    return low < groups->count && groups->items[low].position == position.bytes && groups->items[low].operands;
}

#endif
