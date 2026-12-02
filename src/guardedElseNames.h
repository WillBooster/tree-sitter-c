#ifndef TREE_SITTER_C_GUARDED_ELSE_NAMES_H_
#define TREE_SITTER_C_GUARDED_ELSE_NAMES_H_

#include "emptyDirectives.h"

typedef struct {
    uint32_t child, sibling, changed, active;
    uint8_t ch;
} GuardedNameNode;

typedef struct {
    GuardedNameNode *nodes;
    uint32_t count, capacity;
} GuardedNames;

static uint32_t guarded_name_edge(GuardedNames *names, uint32_t parent, uint8_t ch, bool insert) {
    uint32_t id = names->nodes[parent].child;
    while (id && names->nodes[id].ch != ch) id = names->nodes[id].sibling;
    if (id || !insert) return id;
    if (!directive_grow_items((void **)&names->nodes, names->count, &names->capacity, sizeof(*names->nodes))) return 0;
    id = names->count++;
    names->nodes[id] = (GuardedNameNode){.ch = ch, .sibling = names->nodes[parent].child};
    names->nodes[parent].child = id;
    return id;
}

static uint32_t guarded_name_step(GuardedNames *names, uint32_t parent, int32_t c, bool insert) {
    if (c < 128) return guarded_name_edge(names, parent, (uint8_t)c, insert);
    parent = guarded_name_edge(names, parent, 128 | (c >> 14), insert);
    if (parent) parent = guarded_name_edge(names, parent, 128 | ((c >> 7) & 127), insert);
    return parent ? guarded_name_edge(names, parent, c & 127, insert) : 0;
}

static uint32_t guarded_name_register(GuardedNames *names, const int32_t *text, uint32_t length) {
    if (!length) return 0;
    if (!names->count) {
        if (!directive_grow_items((void **)&names->nodes, 0, &names->capacity, sizeof(*names->nodes))) return 0;
        names->nodes[names->count++] = (GuardedNameNode){0};
    }
    uint32_t id = 0;
    for (uint32_t i = 0; i < length; i++) {
        id = guarded_name_step(names, id, text[i], true);
        if (!id) return 0;
    }
    return id;
}

#endif
