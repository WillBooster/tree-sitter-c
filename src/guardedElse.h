// code-gauge-allow-file fileNcss -- Guard matching, directive nesting and branch ownership share a single pass over the source.
#ifndef TREE_SITTER_C_GUARDED_ELSE_H_
#define TREE_SITTER_C_GUARDED_ELSE_H_

#include "guardedElseNames.h"
#include "guardedElseExpression.h"

typedef struct {
    uint32_t opener, name, key, previous_active;
    int32_t *condition;
    GuardedExpression compound;
    uint32_t length, negation_depth;
    char comparison[32];
    bool value_condition, has_elif, inactive, parent_inactive, any_taken;
    bool negated, multiple_arms, later_arm, changes_macros, direct_if, closed_arm;
    bool empty, earlier_empty, fallback, alternative, guaranteed;
} GuardedElseFrame;

typedef struct {
    GuardedNames names;
    GuardedElseFrame *frames;
    uint32_t depth, capacity, last_mutation, last_unknown;
} GuardedElseStack;

static bool guarded_else_update(GuardedElseStack *stack, uint8_t *cache, uint32_t i, const char *command, DirectiveInput input, const EmptyDirectives *state);
static void guarded_else_compact(DirectiveInput *input);
static void guarded_else_skip_line(DirectiveInput *input);
static bool guarded_else_trivia(DirectiveInput *input, int32_t c, bool *line);
static bool guarded_else_arm(DirectiveInput *input, GuardedElseFrame *frame, uint32_t end, const EmptyDirectives *state);
static DirectiveWord guarded_else_command(DirectiveInput *input, bool *ended);
static uint32_t guarded_else_index(const DirectiveOffsets *starts, uint32_t byte);

static void guarded_else_advance_arm(DirectiveInput *input, GuardedElseFrame *frame, const EmptyDirectives *state, uint32_t *index) {
    const DirectiveOffsets *starts = &state->directive_starts;
    while (++*index < starts->count) {
        uint32_t next = starts->items[*index];
        if (next < input->byte) continue;
        if (guarded_else_arm(input, frame, next, state) || input->byte <= next) break;
    }
}

static DirectiveWord guarded_else_word(DirectiveInput *input, int32_t first, bool raw) {
    DirectiveWord word = directive_word(input, first, raw, true, true);
    if (word.length >= sizeof word.directive) word.directive[0] = 0;
    return word;
}

static bool guarded_else_word_start(int32_t c) {
    return preproc_word(c, false) || (c >= '0' && c <= '9');
}

static bool guarded_else_opener(const char *word) {
    return strcmp(word, "if") == 0 || strcmp(word, "ifdef") == 0 || strcmp(word, "ifndef") == 0;
}

// code-gauge-allow functionNcss -- A single pass owns the stack and buffer until all nested directives have been classified.
static uint8_t guarded_else_lookup(EmptyDirectives *state, TSLexer *lexer, uint32_t byte, const char *keyword) {
    const DirectiveOffsets *starts = &state->directive_starts;
    uint32_t first = guarded_else_index(starts, byte);
    if (first == starts->count) return false;
    if (!state->guarded_else) state->guarded_else = calloc(starts->count, 1);
    if (!state->guarded_else) return false;
    if (state->guarded_else[first]) return state->guarded_else[first];

    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    DirectiveBuffer buffer = {.lexer = lexer, .fill_byte = position.bytes};
    directive_unit_classes(buffer.classes);
    DirectiveInput input = {.buffer = &buffer, .byte = position.bytes};
    GuardedElseStack stack = {0};
    uint32_t i = first;
    DirectiveWord command = {0};
    memcpy(command.directive, keyword, strlen(keyword) + 1);
    bool ended = false;
    while (!buffer.failed && guarded_else_update(&stack, state->guarded_else, i, command.directive, input, state)) {
        if (!ended) guarded_else_skip_line(&input);
        guarded_else_advance_arm(&input, &stack.frames[stack.depth - 1], state, &i);
        if (i == starts->count || input.byte != starts->items[i]) break;
        guarded_else_compact(&input);
        command = guarded_else_command(&input, &ended);
    }
    for (uint32_t j = 0; j < stack.depth; j++) {
        free(stack.frames[j].condition);
        free(stack.frames[j].compound.tokens);
    }
    free(stack.names.nodes);
    free(stack.frames);
    directive_release(&buffer);
    return state->guarded_else[first];
}

static bool guarded_else_skip_horizontal(DirectiveInput *input) {
    while (directive_has(input, input->index)) {
        int32_t c = directive_peek(input);
        if (c == '\n') return false;
        DirectiveInput probe = *input;
        directive_next(&probe);
        bool line = false;
        if (!guarded_else_trivia(&probe, c, &line)) return true;
        *input = probe;
        if (line) return false;
    }
    return false;
}

// code-gauge-allow functionNcss -- Grouping depth is recorded at the point each unary negation is read.
// code-gauge-allow functionCognitiveComplexity -- Unary operators and grouping jointly determine whether a following macro is a value or a defined test.
static bool guarded_else_condition_prefix(DirectiveInput *input, GuardedElseFrame *frame, uint32_t *groups) {
    for (;;) {
        int32_t c = directive_peek(input);
        if (c != '(' && c != '!') break;
        directive_next(input);
        if (c == '(') (*groups)++;
        else { frame->negated = !frame->negated; frame->negation_depth = *groups + 1; }
        if (!guarded_else_skip_horizontal(input)) return false;
    }
    DirectiveInput probe = *input;
    for (const char *letter = "defined"; *letter; letter++) {
        if (directive_next(&probe) == *letter) continue;
        frame->value_condition = true;
        return true;
    }
    if (preproc_word(directive_peek(&probe), true) || directive_peek(&probe) == '\\') { frame->value_condition = true; return true; }
    if (!guarded_else_skip_horizontal(&probe)) return false;
    if (directive_peek(&probe) == '(') {
        directive_next(&probe);
        (*groups)++;
        if (!guarded_else_skip_horizontal(&probe)) return false;
    }
    *input = probe;
    return true;
}

// code-gauge-allow functionCognitiveComplexity -- Operand grouping and the comparison operator must be checked against the same cursor.
static bool guarded_else_condition_tail(DirectiveInput *input, GuardedElseFrame *frame, uint32_t groups) {
    bool more = guarded_else_skip_horizontal(input);
    while (more && groups && directive_peek(input) == ')') {
        directive_next(input);
        groups--;
        more = guarded_else_skip_horizontal(input);
    }
    int32_t op = directive_peek(input);
    if (more && frame->value_condition && (op == '!' || op == '=')) {
        if (frame->negation_depth > groups) return false;
        directive_next(input);
        if (directive_next(input) != '=' || !guarded_else_skip_horizontal(input)) return false;
        frame->negated ^= op == '!';
        unsigned length = 0;
        while (preproc_word(directive_peek(input), true)) {
            int32_t c = directive_next(input);
            if (c > 127 || length + 1 >= sizeof(frame->comparison)) return false;
            frame->comparison[length++] = (char)c;
        }
        if (!length || frame->comparison[0] < '0' || frame->comparison[0] > '9') return false;
        more = guarded_else_skip_horizontal(input);
    }
    while (groups--) {
        if (!more || directive_next(input) != ')') return false;
        more = guarded_else_skip_horizontal(input);
    }
    return !more;
}

static bool guarded_else_name_character(DirectiveInput *input, bool continuation, int32_t *value) {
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

static void guarded_else_record_condition(GuardedElseFrame *frame, DirectiveInput input, const char *command) {
    if (!guarded_else_skip_horizontal(&input)) return;
    uint32_t groups = 0;
    frame->negated = strcmp(command, "ifndef") == 0;
    if (strcmp(command, "if") == 0) {
        if (!guarded_else_condition_prefix(&input, frame, &groups)) return;
    } else if (!frame->negated && strcmp(command, "ifdef") != 0) return;
    uint32_t capacity = 0;
    int32_t value;
    while (guarded_else_name_character(&input, frame->length != 0, &value)) {
        if (!directive_grow_items((void **)&frame->condition, frame->length, &capacity, sizeof(*frame->condition))) {
            frame->length = 0;
            return;
        }
        frame->condition[frame->length++] = value;
    }
    if (!guarded_else_condition_tail(&input, frame, groups)) frame->length = 0;
}

static bool guarded_else_pragma(DirectiveInput *input, const EmptyDirectives *state, bool *diagnostic);

static bool guarded_else_diagnostic(DirectiveInput input);

static bool guarded_else_hash_trivia(DirectiveInput *input, const EmptyDirectives *state) {
    DirectiveInput probe = *input;
    directive_next(&probe);
    uint32_t hash = probe.previous_byte;
    probe = *input;
    bool ended = false;
    DirectiveWord command = guarded_else_command(&probe, &ended);
    if (!directive_bit(state, state->starts, hash) &&
        (ended || strcmp(command.directive, "pragma") != 0 || !guarded_else_diagnostic(probe))) return false;
    guarded_else_skip_line(input);
    return true;
}

// code-gauge-allow functionCognitiveComplexity -- Directive and operator pragmas both participate in the same source gap.
static bool guarded_else_next_hash(DirectiveInput *input, const EmptyDirectives *state) {
    for (;;) {
        if (!directive_has(input, input->index)) return false;
        int32_t c = directive_peek(input);
        if (c == '#') {
            if (!guarded_else_hash_trivia(input, state)) return true;
            continue;
        }
        directive_next(input);
        if (c == '_') {
            DirectiveWord word = guarded_else_word(input, c, false);
            bool diagnostic = false;
            if (strcmp(word.directive, pragma_word) != 0 || !guarded_else_pragma(input, state, &diagnostic) || !diagnostic) return false;
            continue;
        }
        bool line = false;
        if (!guarded_else_trivia(input, c, &line)) return false;
    }
}

static int32_t guarded_else_pragma_token(DirectiveInput *input, const EmptyDirectives *state);

// code-gauge-allow functionCognitiveComplexity -- Only a leading else before the outer arm closes proves a continuation.
static bool guarded_else_starts_continuation(DirectiveInput input, const EmptyDirectives *state) {
    guarded_else_skip_line(&input);
    uint32_t nesting = 0;
    for (;;) {
        int32_t first = guarded_else_pragma_token(&input, state);
        if (first == '#') {
            if (!guarded_else_skip_horizontal(&input)) continue;
            DirectiveWord command = guarded_else_word(&input, directive_next(&input), false);
            if (guarded_else_opener(command.directive)) nesting++;
            else if (!strcmp(command.directive, "endif")) {
                if (!nesting) return false;
                nesting--;
            } else if (!nesting && (!strcmp(command.directive, "else") || !strncmp(command.directive, "elif", 4))) return false;
            guarded_else_skip_line(&input);
            continue;
        }
        if (first != 'e' && first != '_') return false;
        DirectiveWord token = guarded_else_word(&input, first, false);
        if (strcmp(token.directive, "else") == 0) return true;
        bool diagnostic = false;
        if (strcmp(token.directive, pragma_word) != 0 || !guarded_else_pragma(&input, state, &diagnostic)) return false;
    }
}

static bool guarded_else_has_complement(const GuardedElseFrame *frame, DirectiveInput input, const EmptyDirectives *state) {
    if ((!frame->length && !frame->compound.end) || frame->multiple_arms) return false;
    guarded_else_skip_line(&input);
    if (!guarded_else_next_hash(&input, state)) return false;
    bool ended = false;
    DirectiveWord next = guarded_else_command(&input, &ended);
    if (ended || !guarded_else_opener(next.directive)) return false;
    GuardedElseFrame other = {0};
    guarded_else_record_condition(&other, input, next.directive);
    bool complementary = frame->length && other.length == frame->length && other.negated != frame->negated && other.value_condition == frame->value_condition &&
        strcmp(other.comparison, frame->comparison) == 0 &&
        memcmp(other.condition, frame->condition, frame->length * sizeof(*other.condition)) == 0;
    if (!complementary && frame->compound.end && strcmp(next.directive, "if") == 0) {
        guarded_expression_read(&other.compound, input);
        complementary = guarded_expression_complements(&frame->compound, &other.compound);
    }
    free(other.compound.tokens);
    free(other.condition);
    return complementary && guarded_else_starts_continuation(input, state);
}

// code-gauge-allow functionCognitiveComplexity -- Each condition kind contributes its complete identity to the same source-indexed trie.
static uint32_t guarded_else_key(GuardedNames *names, const GuardedElseFrame *frame) {
    if (!frame->length && !frame->compound.end) return 0;
    int32_t seed[] = {'?', frame->length ? 'n' : 'e'};
    uint32_t id = guarded_name_register(names, seed, 2);
    if (frame->length) {
        if (id) id = guarded_name_edge(names, id, frame->value_condition, true);
        for (unsigned i = 0; id && i < sizeof(frame->name); i++) id = guarded_name_edge(names, id, frame->name >> (i * 8), true);
        for (const char *p = frame->comparison; id && *p; p++) id = guarded_name_edge(names, id, *p, true);
    } else {
        for (uint32_t i = frame->compound.start; id && i < frame->compound.end; i++) {
            uint32_t value = (uint32_t)frame->compound.tokens[i].token;
            for (unsigned j = 0; id && j < 4; j++) id = guarded_name_edge(names, id, value >> (j * 8), true);
        }
    }
    return id;
}

static int guarded_else_truth(GuardedElseStack *stack, GuardedElseFrame *frame) {
    int literal = guarded_expression_integer(&frame->compound);
    if (literal >= 0) return literal;
    if (!frame->previous_active) return -1;
    GuardedElseFrame *ancestor = &stack->frames[frame->previous_active - 1];
    if (ancestor->has_elif || ancestor->opener < stack->last_unknown) return -1;
    if (frame->name && stack->names.nodes[frame->name].changed > ancestor->opener) return -1;
    if (!frame->name && (frame->compound.direct_names ? guarded_expression_dependencies(&frame->compound, &stack->names, false) : stack->last_mutation) > ancestor->opener) return -1;
    bool negative = frame->name ? frame->negated : frame->compound.negative;
    bool ancestor_negative = ancestor->name ? ancestor->negated : ancestor->compound.negative;
    return negative == (ancestor_negative != ancestor->fallback);
}

static bool guarded_else_push(GuardedElseStack *stack, uint8_t *cache, uint32_t i, const char *command, DirectiveInput input) {
    if (!directive_grow_items((void **)&stack->frames, stack->depth, &stack->capacity, sizeof(*stack->frames))) return false;
    stack->frames[stack->depth++] = (GuardedElseFrame){.opener = i, .empty = true};
    GuardedElseFrame *frame = &stack->frames[stack->depth - 1];
    guarded_else_record_condition(frame, input, command);
    if (strcmp(command, "if") == 0 && (!frame->length || frame->comparison[0] ||
        (frame->value_condition && frame->condition[0] == '_'))) {
        guarded_expression_read(&frame->compound, input);
        if (frame->compound.volatile_value) {
            frame->length = 0;
            frame->compound.end = 0;
        }
        if (guarded_expression_dependencies(&frame->compound, &stack->names, true) == UINT32_MAX) input.buffer->failed = true;
    }
    frame->name = guarded_name_register(&stack->names, frame->condition, frame->length);
    if (frame->length && !frame->name) input.buffer->failed = true;
    frame->key = guarded_else_key(&stack->names, frame);
    if (frame->key) {
        frame->previous_active = stack->names.nodes[frame->key].active;
        stack->names.nodes[frame->key].active = stack->depth;
    }
    int truth = guarded_else_truth(stack, frame);
    frame->guaranteed = frame->any_taken = truth == 1;
    frame->parent_inactive = stack->depth > 1 && (frame - 1)->inactive;
    frame->inactive = frame->parent_inactive || truth == 0;
    cache[i] = 1;
    return true;
}

static bool guarded_else_changes_name(const GuardedElseFrame *frame, DirectiveInput input) {
    if (!guarded_else_skip_horizontal(&input)) return true;
    int32_t value;
    for (uint32_t i = 0; i < frame->length; i++) {
        if (!guarded_else_name_character(&input, i != 0, &value)) {
            if (directive_next(&input) != '\\' || directive_peek(&input) != 'N' || !directive_ucn(&input, i != 0)) return false;
            continue;
        }
        if (value != frame->condition[i]) return false;
    }
    return !preproc_word(directive_peek(&input), true) && directive_peek(&input) != '\\';
}

static bool guarded_else_note_mutation(GuardedNames *names, DirectiveInput input, uint32_t directive) {
    if (!names->count) return true;
    if (!guarded_else_skip_horizontal(&input)) return false;
    uint32_t id = 0;
    int32_t c;
    while (guarded_else_name_character(&input, id != 0, &c)) {
        id = guarded_name_step(names, id, c, false);
        if (!id) return true;
    }
    if (directive_peek(&input) == '\\') return false;
    if (id) names->nodes[id].changed = directive;
    return true;
}

static bool guarded_else_diagnostic(DirectiveInput input) {
    if (!guarded_else_skip_horizontal(&input)) return false;
    DirectiveWord compiler = guarded_else_word(&input, directive_next(&input), false);
    if (strcmp(compiler.directive, "GCC") != 0 && strcmp(compiler.directive, "clang") != 0) return false;
    if (!guarded_else_skip_horizontal(&input)) return false;
    DirectiveWord command = guarded_else_word(&input, directive_next(&input), false);
    return strcmp(command.directive, "diagnostic") == 0;
}

// code-gauge-allow functionCognitiveComplexity -- Closing an arm propagates its established ownership and mutation facts to the parent.
static bool guarded_else_close(GuardedElseStack *stack, GuardedElseFrame *frame, uint8_t *cache, DirectiveInput input, const EmptyDirectives *state) {
    if (frame->key) stack->names.nodes[frame->key].active = frame->previous_active;
    if (!frame->name && frame->compound.end && (frame->compound.direct_names ?
        guarded_expression_dependencies(&frame->compound, &stack->names, false) : stack->last_mutation) > frame->opener) frame->multiple_arms = true;
    if (frame->name) frame->multiple_arms |= stack->names.nodes[frame->name].changed > frame->opener;
    cache[frame->opener] = !frame->alternative ? 1 : frame->direct_if && !frame->closed_arm ? 4 : guarded_else_has_complement(frame, input, state) ? 3 : 2;
    free(frame->condition);
    free(frame->compound.tokens);
    if (!--stack->depth) return false;
    GuardedElseFrame *parent = frame - 1;
    parent->direct_if = false;
    parent->multiple_arms |= frame->changes_macros || (parent->later_arm && frame->alternative);
    parent->changes_macros |= frame->changes_macros;
    parent->alternative |= parent->empty && frame->alternative;
    parent->empty &= frame->empty || frame->earlier_empty || (!frame->fallback && !frame->guaranteed);
    return true;
}

static void guarded_else_switch_arm(GuardedElseFrame *frame, const char *command, DirectiveInput input) {
    frame->multiple_arms |= !frame->alternative;
    frame->closed_arm |= !frame->direct_if;
    frame->direct_if = false;
    frame->later_arm = true;
    int truth = strcmp(command, "else") == 0 ? 1 : -1;
    if (strcmp(command, "elif") == 0) {
        GuardedExpression operand = {0};
        guarded_expression_read(&operand, input);
        truth = guarded_expression_integer(&operand);
        free(operand.tokens);
    }
    frame->inactive = frame->parent_inactive || frame->any_taken || truth == 0;
    frame->any_taken |= truth == 1;
    frame->has_elif |= strcmp(command, "else") != 0;
    frame->earlier_empty |= frame->empty;
    frame->empty = true;
    frame->fallback |= strcmp(command, "else") == 0;
}

static bool guarded_else_update(GuardedElseStack *stack, uint8_t *cache, uint32_t i, const char *command, DirectiveInput input, const EmptyDirectives *state) {
    if (guarded_else_opener(command)) return guarded_else_push(stack, cache, i, command, input);
    GuardedElseFrame *frame = &stack->frames[stack->depth - 1];
    if (strcmp(command, "endif") == 0) {
        return guarded_else_close(stack, frame, cache, input, state);
    } else if (strcmp(command, "else") == 0 || strcmp(command, "elif") == 0 ||
               strcmp(command, "elifdef") == 0 || strcmp(command, "elifndef") == 0) {
        guarded_else_switch_arm(frame, command, input);
    } else if (frame->inactive) return true;
    else if (strcmp(command, "define") == 0 || strcmp(command, "undef") == 0) {
        stack->last_mutation = i;
        if (!guarded_else_note_mutation(&stack->names, input, i)) {
            frame->multiple_arms |= guarded_else_changes_name(frame, input);
            frame->changes_macros = true;
        }
    } else if (strcmp(command, "include") == 0 || strcmp(command, "include_next") == 0 || strcmp(command, "import") == 0 ||
               (strcmp(command, "pragma") == 0 && !guarded_else_diagnostic(input))) {
        stack->last_unknown = i;
        frame->multiple_arms = frame->changes_macros = true;
    }
    return true;
}

static void guarded_else_compact(DirectiveInput *input) {
    if (input->index < DIRECTIVE_PAGE_SIZE || input->index < input->buffer->length - input->index) return;
    directive_shift(input->buffer, input->index);
    *input = (DirectiveInput){.buffer = input->buffer, .byte = input->byte};
}

static void guarded_else_skip_line(DirectiveInput *input) {
    while (directive_has(input, input->index)) {
        int32_t c = directive_next(input);
        bool line = false;
        if (c == '\n' || (guarded_else_trivia(input, c, &line) && line)) break;
        if (c == '"' || c == '\'') {
            if (directive_quoted(input, c)) break;
        } else if (guarded_else_word_start(c)) {
            directive_word(input, c, true, false, false);
        }
    }
}

static bool guarded_else_trivia(DirectiveInput *input, int32_t c, bool *line) {
    if (pragma_space(c)) return true;
    if (c != '/') return false;
    int32_t next = directive_peek(input);
    return (next == '/' || next == '*') && directive_comment(input, line);
}

static int32_t guarded_else_pragma_token(DirectiveInput *input, const EmptyDirectives *state) {
    for (;;) {
        int32_t c = directive_next(input);
        if (c == '#' && directive_bit(state, state->starts, input->previous_byte)) {
            guarded_else_skip_line(input);
            continue;
        }
        bool line = false;
        if (!guarded_else_trivia(input, c, &line)) return c;
    }
}

static bool guarded_else_pragma(DirectiveInput *input, const EmptyDirectives *state, bool *diagnostic) {
    DirectiveInput probe = *input;
    if (guarded_else_pragma_token(&probe, state) != '(') return false;
    int32_t c = guarded_else_pragma_token(&probe, state);
    if (c == 'u' || c == 'U' || c == 'L') {
        int32_t prefix = c;
        c = directive_next(&probe);
        if (prefix == 'u' && c == '8') c = directive_next(&probe);
    }
    *diagnostic = c == '"' && guarded_else_diagnostic(probe);
    if (c == 'R') {
        if (directive_peek(&probe) != '"' || !directive_raw(&probe)) return false;
    } else if (c != '"' || directive_quoted(&probe, c)) return false;
    if (guarded_else_pragma_token(&probe, state) != ')') return false;
    *input = probe;
    return true;
}

static bool guarded_else_skip_splice(DirectiveInput *input) {
    if (directive_character(input, input->index) != '\\') return false;
    DirectiveInput copy = *input;
    directive_physical_next(&copy);
    if (!directive_skip_splice(&copy)) return false;
    *input = copy;
    return true;
}

static bool guarded_else_skip_group(DirectiveInput *input, const EmptyDirectives *state, int32_t open, int32_t close) {
    unsigned depth = 1;
    while (depth) {
        int32_t c = guarded_else_pragma_token(input, state);
        if (c < 0 || c == '#') return false;
        if (c == open) depth++;
        if (c == close) depth--;
        if (c == '"' || c == '\'') directive_quoted(input, c);
    }
    return true;
}

static bool guarded_else_case_label(DirectiveInput *input, const EmptyDirectives *state, int32_t c) {
    while (c != ':') {
        if (c < 0 || c == '?' || c == '#' || c == ';' || c == '{') return false;
        if (c == '"' || c == '\'') directive_quoted(input, c);
        c = guarded_else_pragma_token(input, state);
    }
    return true;
}

static bool guarded_else_control_group(const char *word, int32_t c) {
    return c == '(' && (strcmp(word, "while") == 0 || strcmp(word, "for") == 0 || strcmp(word, "switch") == 0);
}

// code-gauge-allow functionCognitiveComplexity -- Loop, label and attributed statement prefixes use the same source cursor.
static bool guarded_else_open_body(DirectiveInput input, const EmptyDirectives *state) {
    for (;;) {
        int32_t c = guarded_else_pragma_token(&input, state);
        if (c == '[' && directive_peek(&input) == '[' && guarded_else_skip_group(&input, state, '[', ']')) continue;
        if (!preproc_word(c, false)) return false;
        DirectiveWord word = guarded_else_word(&input, c, false);
        if (strcmp(word.directive, "if") == 0) return true;
        c = guarded_else_pragma_token(&input, state);
        if (c == ':') continue;
        if (strcmp(word.directive, "case") == 0) {
            if (!guarded_else_case_label(&input, state, c)) return false;
        } else {
            if (!guarded_else_control_group(word.directive, c) || !guarded_else_skip_group(&input, state, '(', ')')) return false;
        }
    }
}

static bool guarded_else_skip_operator(DirectiveInput *input, GuardedElseFrame *frame, const EmptyDirectives *state, int32_t c) {
    DirectiveWord word = guarded_else_word(input, c, true);
    bool diagnostic = false;
    if (strcmp(word.directive, pragma_word) == 0) {
        bool complete = guarded_else_pragma(input, state, &diagnostic);
        if (!frame->inactive && (!complete || !diagnostic)) frame->multiple_arms = frame->changes_macros = true;
        return complete;
    }
    if (strcmp(word.directive, "else") == 0) {
        frame->direct_if = false;
        if (!frame->empty) return false;
        frame->direct_if = guarded_else_open_body(*input, state);
        frame->multiple_arms |= frame->later_arm;
        frame->alternative = true;
    }
    return false;
}

// code-gauge-allow functionCognitiveComplexity -- Trivia and quoted operands must advance with the same arm boundary and source cursor.
static bool guarded_else_arm(DirectiveInput *input, GuardedElseFrame *frame, uint32_t end, const EmptyDirectives *state) {
    while (input->byte < end && directive_has(input, input->index)) {
        guarded_else_compact(input);
        if (!frame->empty && !frame->direct_if && (!state->pragmas || frame->multiple_arms)) {
            directive_physical_next(input);
            continue;
        }
        if (guarded_else_skip_splice(input)) continue;
        int32_t c = directive_next(input);
        bool line = false;
        if (guarded_else_trivia(input, c, &line)) continue;
        if (guarded_else_word_start(c) && guarded_else_skip_operator(input, frame, state, c)) continue;
        if (c == '"' || c == '\'') directive_quoted(input, c);
        frame->empty = false;
    }
    return input->byte == end && directive_peek(input) == '#';
}

static DirectiveWord guarded_else_command(DirectiveInput *input, bool *ended) {
    *ended = false;
    directive_next(input);
    while (directive_has(input, input->index)) {
        int32_t c = directive_peek(input);
        if (c == '\n') break;
        directive_next(input);
        bool line = false;
        if (!guarded_else_trivia(input, c, &line)) return guarded_else_word(input, c, false);
        if (line) { *ended = true; break; }
    }
    return (DirectiveWord){0};
}

static uint32_t guarded_else_index(const DirectiveOffsets *starts, uint32_t byte) {
    uint32_t low = 0, high = starts->count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (starts->items[mid] < byte) low = mid + 1;
        else high = mid;
    }
    return low < starts->count && starts->items[low] == byte ? low : starts->count;
}

#endif
