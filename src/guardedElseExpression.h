#ifndef TREE_SITTER_C_GUARDED_ELSE_EXPRESSION_H_
#define TREE_SITTER_C_GUARDED_ELSE_EXPRESSION_H_

typedef struct {
    int32_t token;
    uint32_t group;
} GuardedToken;

typedef struct {
    GuardedToken *tokens;
    uint32_t start, end, capacity;
    bool negative;
} GuardedExpression;

static bool guarded_else_skip_horizontal(DirectiveInput *input);
static bool guarded_else_name_character(DirectiveInput *input, bool continuation, int32_t *value);

static bool guarded_expression_add(GuardedExpression *expr, int32_t token, uint32_t group) {
    if (!directive_grow_items((void **)&expr->tokens, expr->end, &expr->capacity, sizeof(*expr->tokens))) return false;
    expr->tokens[expr->end++] = (GuardedToken){token, group};
    return true;
}

static int32_t guarded_expression_operator(int32_t c, DirectiveInput *input) {
    int32_t n = directive_peek(input);
    if (((c == '<' || c == '>' || c == '=' || c == '!') && n == '=') ||
        ((c == '&' || c == '|' || c == '<' || c == '>') && c == n)) {
        directive_next(input);
        return c * 256 + n;
    }
    return c;
}

static uint32_t guarded_expression_atom_end(const GuardedToken *t, uint32_t i, uint32_t end) {
    if (t[i].token != -1) return i;
    while (++i < end && t[i].token < -1) {}
    return i < end && t[i].token == '(' ? t[i].group + 1 : i;
}

// code-gauge-allow functionCognitiveComplexity -- An outer negation applies to the whole expression only when its operand reaches the closing boundary.
static void guarded_expression_strip_groups(GuardedExpression *expr) {
    GuardedToken *t = expr->tokens;
    uint32_t i = expr->start, end = expr->end;
    while (i < end) {
        if (t[i].token == '(' && t[i].group == end - 1) { i++; end--; continue; }
        if (t[i].token != '!') break;
        uint32_t j = i;
        while (j < end && t[j].token == '!') j++;
        if (j == end) break;
        if (t[j].token == '(' && t[j].group == end - 1) {
            expr->negative ^= (j - i) % 2;
            i = j;
            continue;
        }
        if (guarded_expression_atom_end(t, j, end) == end) { expr->negative ^= (j - i) % 2; i = j; }
        break;
    }
    expr->start = i;
    expr->end = end;
}

// code-gauge-allow functionCognitiveComplexity -- A relation can be inverted only when it is the outermost operator.
static void guarded_expression_normalize(GuardedExpression *expr) {
    guarded_expression_strip_groups(expr);
    GuardedToken *t = expr->tokens;
    uint32_t end = expr->end;
    uint32_t relation = end;
    for (uint32_t j = expr->start; j < end; j++) {
        int32_t op = t[j].token;
        if (op == '(') { j = t[j].group; continue; }
        if (op == '?' || op == ',' || op == '|' || op == '&' || op == '^' ||
            op == '|' * 256 + '|' || op == '&' * 256 + '&') return;
        if (op == '<' || op == '>' || op == '<' * 256 + '=' || op == '>' * 256 + '=' ||
            op == '=' * 256 + '=' || op == '!' * 256 + '=') {
            if (relation != end) return;
            relation = j;
        }
    }
    if (relation == end) return;
    int32_t *op = &t[relation].token;
    if (*op == '>' * 256 + '=') { *op = '<'; expr->negative ^= true; }
    else if (*op == '<' * 256 + '=') { *op = '>'; expr->negative ^= true; }
    else if (*op == '!' * 256 + '=') { *op = '=' * 256 + '='; expr->negative ^= true; }
}

static bool guarded_expression_word(GuardedExpression *expr, DirectiveInput *input, int32_t c) {
    if (!guarded_expression_add(expr, -1, 0)) return false;
    do {
        if (!guarded_expression_add(expr, -2 - c, 0)) return false;
    } while (guarded_else_name_character(input, true, &c));
    return true;
}

// code-gauge-allow functionCognitiveComplexity -- The token cursor and matching parentheses are recorded together in one pass.
static void guarded_expression_read(GuardedExpression *expr, DirectiveInput input) {
    uint32_t open = UINT32_MAX;
    while (guarded_else_skip_horizontal(&input)) {
        int32_t c = directive_peek(&input);
        if (guarded_else_name_character(&input, false, &c) || (c >= '0' && c <= '9' && directive_next(&input) == c)) {
            if (!guarded_expression_word(expr, &input, c)) goto invalid;
            continue;
        }
        if (c <= 0 || c == '\'' || c == '"' || c == '\\') goto invalid;
        directive_next(&input);
        c = guarded_expression_operator(c, &input);
        uint32_t at = expr->end;
        if (!guarded_expression_add(expr, c, open)) goto invalid;
        if (c == '(') open = at;
        else if (c == ')') {
            if (open == UINT32_MAX) goto invalid;
            uint32_t parent = expr->tokens[open].group;
            expr->tokens[open].group = at;
            open = parent;
        }
    }
    if (open == UINT32_MAX) { guarded_expression_normalize(expr); return; }
invalid:
    expr->end = 0;
}

static bool guarded_expression_complements(const GuardedExpression *a, const GuardedExpression *b) {
    uint32_t count = a->end - a->start;
    if (!count || count != b->end - b->start || a->negative == b->negative) return false;
    for (uint32_t i = 0; i < count; i++) {
        if (a->tokens[a->start + i].token != b->tokens[b->start + i].token) return false;
    }
    return true;
}

#endif
