#ifndef TREE_SITTER_C_PARAMETER_ANNOTATIONS_H_
#define TREE_SITTER_C_PARAMETER_ANNOTATIONS_H_

#include "directiveBuffer.h"

typedef struct {
    uint32_t child, next;
    int32_t character;
    DirectiveSpans active;
} AnnotationName;

typedef struct {
    AnnotationName *names;
    uint32_t count, capacity, skipped_depth;
    bool nonascii;
    uint32_t *taken, taken_count, taken_capacity;
} ParameterAnnotations;

static uint32_t annotation_edge(ParameterAnnotations *index, uint32_t parent, int32_t c, bool create) {
    uint32_t child = index->names[parent].child;
    while (child && index->names[child].character != c) child = index->names[child].next;
    if (child || !create) return child;
    if (!directive_grow_items((void **)&index->names, index->count, &index->capacity, sizeof(*index->names))) return 0;
    child = index->count++;
    index->names[child] = (AnnotationName){.character = c, .next = index->names[parent].child};
    index->names[parent].child = child;
    return child;
}

static uint32_t annotation_child(ParameterAnnotations *index, uint32_t parent, int32_t c, bool create) {
    if (c < 128) return annotation_edge(index, parent, c, create);
    parent = annotation_edge(index, parent, 128 | ((uint32_t)c >> 14), create);
    if (parent) parent = annotation_edge(index, parent, 128 | ((c >> 7) & 127), create);
    return parent ? annotation_edge(index, parent, c & 127, create) : 0;
}

static void annotation_release(ParameterAnnotations *index) {
    for (uint32_t i = 0; i < index->count; i++) free(index->names[i].active.items);
    free(index->names);
    free(index->taken);
    *index = (ParameterAnnotations){0};
}

static bool annotation_directive(const char *word) {
    return strcmp(word, "define") == 0 || strcmp(word, "undef") == 0;
}

static bool directive_comment(DirectiveInput *input, bool *line);

static void annotation_spaces(DirectiveInput *input) {
    for (;;) {
        while (directive_horizontal(directive_peek(input))) directive_next(input);
        DirectiveInput comment = *input;
        if (directive_next(&comment) != '/' || directive_peek(&comment) != '*') return;
        bool single;
        if (!directive_comment(&comment, &single)) return;
        *input = comment;
    }
}

static bool annotation_needs_operand(const ParameterAnnotations *index, const char *word) {
    return annotation_directive(word) || (index->count && (
        strcmp(word, "if") == 0 || strcmp(word, "elif") == 0 ||
        strcmp(word, "else") == 0 || strcmp(word, "endif") == 0 ||
        strcmp(word, "elifdef") == 0 || strcmp(word, "elifndef") == 0));
}

static int annotation_constant(DirectiveInput input) {
    annotation_spaces(&input);
    int32_t value = directive_next(&input);
    if (value != '0' && value != '1') return -1;
    annotation_spaces(&input);
    int32_t c = directive_next(&input);
    return c < 0 || c == '\n' || (c == '/' && directive_peek(&input) == '/') ? value - '0' : -1;
}

static bool annotation_unselected_alternative(ParameterAnnotations *index, const char *word, uint32_t depth) {
    if (!depth || (strncmp(word, "elif", 4) != 0 && strcmp(word, "else") != 0 && strcmp(word, "endif") != 0)) return false;
    index->skipped_depth = 0;
    bool taken = index->taken_count && index->taken[index->taken_count - 1] == depth;
    if (strcmp(word, "endif") == 0) {
        if (taken) index->taken_count--;
        return false;
    }
    if (taken) {
        index->skipped_depth = depth;
        return false;
    }
    return strcmp(word, "elif") == 0;
}

static void annotation_condition(ParameterAnnotations *index, DirectiveInput input, const char *word) {
    uint32_t depth = input.buffer->conditional_depth;
    if (!index->count || (index->skipped_depth && depth > index->skipped_depth)) return;
    if (strcmp(word, "if") == 0) {
        if (index->skipped_depth) return;
        depth++;
    } else if (!annotation_unselected_alternative(index, word, depth)) return;
    int value = annotation_constant(input);
    if (value == 0) index->skipped_depth = depth;
    else if (value == 1 && directive_grow_items((void **)&index->taken, index->taken_count, &index->taken_capacity, sizeof(*index->taken)))
        index->taken[index->taken_count++] = depth;
}

static bool annotation_replacement(DirectiveInput input) {
    annotation_spaces(&input);
    int32_t c = directive_next(&input);
    if (c == '[') return directive_peek(&input) == '[';
    if (c != '_') return false;
    char word[16] = "_";
    unsigned length = 1;
    while (length < sizeof(word) - 1 && preproc_word(directive_peek(&input), true)) {
        int32_t ch = directive_next(&input);
        if (ch > 127) return false;
        word[length++] = (char)ch;
    }
    annotation_spaces(&input);
    return directive_peek(&input) == '(' &&
        (strcmp(word, "__attribute__") == 0 || strcmp(word, "__attribute") == 0 || strcmp(word, "__declspec") == 0);
}

static bool directive_ucn_value(DirectiveInput *input, bool continuation, int32_t *value);

static bool annotation_character(DirectiveInput *input, bool continuation, int32_t *value) {
    int32_t c = directive_peek(input);
    if (preproc_word(c, continuation)) {
        *value = directive_next(input);
        return true;
    }
    if (c != '\\') return false;
    DirectiveInput probe = *input;
    directive_next(&probe);
    if (!directive_ucn_value(&probe, continuation, value)) return false;
    *input = probe;
    return true;
}

// code-gauge-allow functionCognitiveComplexity -- Reading the replacement and recording its name share the directive cursor and activation interval.
static void annotation_record(ParameterAnnotations *index, DirectiveInput input, bool define) {
    annotation_spaces(&input);
    if (index->skipped_depth) return;
    DirectiveInput name = input;
    int32_t value;
    if (!annotation_character(&input, false, &value)) return;
    while (annotation_character(&input, true, &value)) {}
    bool active = define && !input.buffer->conditional_depth && annotation_replacement(input);
    if (!index->count) {
        if (!active || !directive_grow_items((void **)&index->names, 0, &index->capacity, sizeof(*index->names))) return;
        index->names[index->count++] = (AnnotationName){0};
    }
    uint32_t id = 0;
    while (name.byte < input.byte) {
        annotation_character(&name, id != 0, &value);
        index->nonascii |= active && value >= 128;
        id = annotation_child(index, id, value, active);
        if (!id) return;
    }
    DirectiveSpans *spans = &index->names[id].active;
    bool open = spans->count && spans->items[spans->count - 1].end == UINT32_MAX;
    if (active && !open) directive_spans_push(spans, input.byte, UINT32_MAX);
    else if (!active && open) spans->items[spans->count - 1].end = input.byte;
}

static bool annotation_active(const DirectiveSpans *spans, uint32_t byte) {
    uint32_t low = 0, high = spans->count;
    while (low < high) {
        uint32_t middle = low + (high - low) / 2;
        if (spans->items[middle].end <= byte) low = middle + 1;
        else high = middle;
    }
    return low < spans->count && spans->items[low].start <= byte;
}

static int32_t annotation_escape(TSLexer *lexer, bool continuation) {
    if (!scan_preproc_splices(lexer)) return -1;
    int32_t prefix = lexer->lookahead;
    lexer->advance(lexer, false);
    if (!scan_preproc_splices(lexer)) return -1;
    bool braced = prefix == 'u' && lexer->lookahead == '{';
    DirectiveUcn ucn;
    if (!directive_ucn_start(&ucn, prefix, braced)) return -1;
    if (braced) lexer->advance(lexer, false);
    for (bool done = false; !done;) {
        if (!scan_preproc_splices(lexer) || !directive_ucn_feed(&ucn, lexer->lookahead, continuation, &done)) return -1;
        lexer->advance(lexer, false);
    }
    return (int32_t)ucn.value;
}

// code-gauge-allow functionCognitiveComplexity -- Splices and escaped code points advance both the lexer and the annotation-name trie.
static bool annotation_scan(ParameterAnnotations *index, TSLexer *lexer, bool escaped) {
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t id = 0;
    while (escaped || lexer->lookahead == '\\' || preproc_word(lexer->lookahead, id != 0)) {
        int32_t c = lexer->lookahead;
        if (!escaped) lexer->advance(lexer, false);
        if (escaped || c == '\\') {
            escaped = false;
            if (scan_preproc_newline(lexer, false)) continue;
            c = annotation_escape(lexer, id != 0);
            if (c < 0) return false;
        }
        id = annotation_child(index, id, c, false);
        if (!id) return false;
    }
    if (!id || !annotation_active(&index->names[id].active, position.bytes)) return false;
    lexer->mark_end(lexer);
    return true;
}

#endif
