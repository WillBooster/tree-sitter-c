#ifndef TREE_SITTER_C_PARAMETER_ANNOTATIONS_H_
#define TREE_SITTER_C_PARAMETER_ANNOTATIONS_H_

#include "directiveBuffer.h"

typedef struct {
    uint32_t child[4], first, last, shift;
} AnnotationRange;

typedef struct {
    uint32_t child, next, root, current;
    int32_t character;
    DirectiveSpans active;
} AnnotationName;

typedef enum { ANNOTATION_NEVER, ANNOTATION_MAYBE, ANNOTATION_ALWAYS } AnnotationActivity;

typedef struct {
    AnnotationActivity current, remaining;
} AnnotationBranch;

typedef struct {
    AnnotationName *names;
    AnnotationRange *ranges;
    uint32_t range_count, range_capacity;
    uint32_t count, capacity;
    bool nonascii;
    AnnotationBranch *branches;
    uint32_t depth, branch_capacity;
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
    free(index->branches);
    free(index->ranges);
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

static bool annotation_opening(const char *word) {
    return strcmp(word, "if") == 0 || strcmp(word, "ifdef") == 0 || strcmp(word, "ifndef") == 0;
}

static bool annotation_alternative(const char *word) {
    return strcmp(word, "elif") == 0 || strcmp(word, "elifdef") == 0 ||
           strcmp(word, "elifndef") == 0 || strcmp(word, "else") == 0;
}

static bool annotation_needs_operand(const char *word) {
    return annotation_directive(word) || annotation_opening(word) || annotation_alternative(word) || strcmp(word, "endif") == 0;
}

static int annotation_digit(int32_t c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    return 16;
}

static bool annotation_integer_suffix(DirectiveInput *input) {
    char suffix[4] = {0};
    unsigned length = 0;
    while (preproc_word(directive_peek(input), true)) {
        if (length == sizeof suffix - 1) return false;
        int32_t c = directive_next(input);
        if (c > 127) return false;
        suffix[length++] = (char)c;
    }
    char *part = suffix;
    if (*part == 'u' || *part == 'U') part++;
    else if (length && (suffix[length - 1] == 'u' || suffix[length - 1] == 'U')) suffix[length - 1] = 0;
    return !*part || strcmp(part, "L") == 0 || strcmp(part, "l") == 0 ||
           strcmp(part, "LL") == 0 || strcmp(part, "ll") == 0 || strcmp(part, "wb") == 0 || strcmp(part, "WB") == 0;
}

static int annotation_base(DirectiveInput *input) {
    if (directive_peek(input) != '0') return 10;
    directive_next(input);
    int32_t prefix = directive_peek(input);
    if (prefix != 'b' && prefix != 'B' && prefix != 'x' && prefix != 'X') return 8;
    directive_next(input);
    return prefix == 'b' || prefix == 'B' ? 2 : 16;
}

static AnnotationActivity annotation_integer(DirectiveInput *input) {
    int32_t first = directive_peek(input);
    if (first < '0' || first > '9') return ANNOTATION_MAYBE;
    int base = annotation_base(input);
    bool digits = base == 8, nonzero = false;
    while (annotation_digit(directive_peek(input)) < base || (digits && directive_peek(input) == '\'')) {
        int32_t c = directive_next(input);
        if (c == '\'') {
            if (annotation_digit(directive_peek(input)) >= base) return ANNOTATION_MAYBE;
        } else {
            digits = true;
            nonzero |= c != '0';
        }
    }
    if (!digits || !annotation_integer_suffix(input)) return ANNOTATION_MAYBE;
    return nonzero ? ANNOTATION_ALWAYS : ANNOTATION_NEVER;
}

static AnnotationActivity annotation_constant(DirectiveInput input) {
    uint32_t parentheses = 0;
    annotation_spaces(&input);
    while (directive_peek(&input) == '(') {
        directive_next(&input);
        annotation_spaces(&input);
        parentheses++;
    }
    AnnotationActivity value = annotation_integer(&input);
    annotation_spaces(&input);
    while (parentheses && directive_peek(&input) == ')') {
        directive_next(&input);
        annotation_spaces(&input);
        parentheses--;
    }
    int32_t c = directive_next(&input);
    if (parentheses || (c >= 0 && c != '\n' && !(c == '/' && directive_peek(&input) == '/'))) return ANNOTATION_MAYBE;
    return value;
}

static AnnotationActivity annotation_activity(const ParameterAnnotations *index) {
    return index->depth ? index->branches[index->depth - 1].current : ANNOTATION_ALWAYS;
}

static void annotation_condition(ParameterAnnotations *index, DirectiveInput input, const char *word) {
    if (annotation_opening(word)) {
        AnnotationActivity enclosing = annotation_activity(index);
        if (!directive_grow_items((void **)&index->branches, index->depth, &index->branch_capacity, sizeof(*index->branches))) {
            input.buffer->failed = true;
            return;
        }
        index->branches[index->depth++].remaining = enclosing;
    } else if (!index->depth) return;
    else if (strcmp(word, "endif") == 0) { index->depth--; return; }
    else if (!annotation_alternative(word)) return;
    AnnotationBranch *branch = &index->branches[index->depth - 1];
    AnnotationActivity value = ANNOTATION_MAYBE;
    if (strcmp(word, "else") == 0) value = ANNOTATION_ALWAYS;
    else if (strcmp(word, "if") == 0 || strcmp(word, "elif") == 0) value = annotation_constant(input);
    branch->current = value < branch->remaining ? value : branch->remaining;
    AnnotationActivity complement = (AnnotationActivity)(ANNOTATION_ALWAYS - value);
    if (complement < branch->remaining) branch->remaining = complement;
}

static bool directive_quoted(DirectiveInput *input, int32_t quote);

// code-gauge-allow functionCognitiveComplexity -- Replacement-list quoting, comment boundaries and paired delimiters share a single cursor.
static bool annotation_complete_group(DirectiveInput *input, int32_t open, int32_t close) {
    uint32_t depth = 1;
    while (depth) {
        int32_t c = directive_next(input);
        if (c < 0 || c == '\n') return false;
        if (c == open) depth++;
        else if (c == close) depth--;
        else if (c == '"' || c == '\'') {
            if (directive_quoted(input, c)) return false;
        } else if (c == '/' && directive_peek(input) == '*') {
            bool line;
            if (!directive_comment(input, &line)) return false;
        } else if (c == '/' && directive_peek(input) == '/') return false;
    }
    annotation_spaces(input);
    int32_t end = directive_next(input);
    return end < 0 || end == '\n' || (end == '/' && directive_peek(input) == '/');
}

static bool annotation_replacement(DirectiveInput input) {
    annotation_spaces(&input);
    int32_t c = directive_next(&input);
    if (c == '[') return directive_peek(&input) == '[' && annotation_complete_group(&input, '[', ']');
    if (c != '_') return false;
    char word[16] = "_";
    unsigned length = 1;
    while (length < sizeof(word) - 1 && preproc_word(directive_peek(&input), true)) {
        int32_t ch = directive_next(&input);
        if (ch > 127) return false;
        word[length++] = (char)ch;
    }
    annotation_spaces(&input);
    if (directive_next(&input) != '(') return false;
    if (strcmp(word, "__declspec") != 0) {
        if (strcmp(word, "__attribute__") != 0 && strcmp(word, "__attribute") != 0) return false;
        annotation_spaces(&input);
        if (directive_peek(&input) != '(') return false;
    }
    return annotation_complete_group(&input, '(', ')');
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
    AnnotationActivity activity = annotation_activity(index);
    if (activity == ANNOTATION_NEVER) return;
    DirectiveInput name = input;
    int32_t value;
    if (!annotation_character(&input, false, &value)) return;
    while (annotation_character(&input, true, &value)) {}
    bool active = define && activity == ANNOTATION_ALWAYS && annotation_replacement(input);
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

static uint32_t annotation_range(ParameterAnnotations *index, const DirectiveSpan *spans, uint32_t first, uint32_t last) {
    if (!directive_grow_items((void **)&index->ranges, index->range_count, &index->range_capacity, sizeof(*index->ranges))) return 0;
    uint32_t id = index->range_count++;
    AnnotationRange node = {.first = first, .last = last};
    if (first < last) {
        node.shift = 30;
        while ((spans[first].start >> node.shift) == (spans[last].start >> node.shift)) node.shift -= 2;
        uint32_t start = first;
        do {
            unsigned group = (spans[start].start >> node.shift) & 3;
            uint32_t end = start;
            while (end < last && ((spans[end + 1].start >> node.shift) & 3) == group) end++;
            node.child[group] = annotation_range(index, spans, start, end);
            if (!node.child[group]) return 0;
            start = end + 1;
        } while (start <= last);
    }
    index->ranges[id] = node;
    return id + 1;
}

static uint32_t annotation_range_lookup(const ParameterAnnotations *index, const AnnotationName *name, uint32_t byte) {
    const DirectiveSpan *spans = name->active.items;
    uint32_t id = name->root;
    for (;;) {
        const AnnotationRange *node = &index->ranges[id - 1];
        if (spans[node->last].start <= byte) return node->last;
        unsigned group = (byte >> node->shift) & 3;
        while (!node->child[group] || byte < spans[index->ranges[node->child[group] - 1].first].start) group--;
        id = node->child[group];
    }
}

// code-gauge-allow functionCognitiveComplexity -- A cached interval serves repeated offsets and falls back to a bounded radix lookup when the interval changes.
static bool annotation_active(ParameterAnnotations *index, AnnotationName *name, uint32_t byte) {
    const DirectiveSpans *spans = &name->active;
    if (!spans->count || byte < spans->items[0].start) return false;
    uint32_t i = name->current;
    if (byte < spans->items[i].start || (i + 1 < spans->count && byte >= spans->items[i + 1].start)) {
        if (spans->count > 4 && !name->root) {
            uint32_t start = index->range_count;
            name->root = annotation_range(index, spans->items, 0, spans->count - 1);
            if (!name->root) {
                index->range_count = start;
                name->root = UINT32_MAX;
            }
        }
        if (name->root && name->root != UINT32_MAX) i = annotation_range_lookup(index, name, byte);
        else {
            uint32_t lo = 0, hi = spans->count;
            while (hi - lo > 1) {
                uint32_t mid = lo + (hi - lo) / 2;
                if (spans->items[mid].start <= byte) lo = mid;
                else hi = mid;
            }
            i = lo;
        }
        name->current = i;
    }
    return byte < spans->items[i].end;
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
        lexer->mark_end(lexer);
    }
    return id && annotation_active(index, &index->names[id], position.bytes);
}

#endif
