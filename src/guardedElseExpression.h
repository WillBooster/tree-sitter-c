#ifndef TREE_SITTER_C_GUARDED_ELSE_EXPRESSION_H_
#define TREE_SITTER_C_GUARDED_ELSE_EXPRESSION_H_

typedef struct {
    int32_t token;
    uint32_t group;
} GuardedToken;

typedef struct {
    GuardedToken *tokens;
    uint32_t start, end, capacity;
    bool negative, direct_names, volatile_value;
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

static bool guarded_expression_spelling(const GuardedToken *tokens, uint32_t n, const char *word) {
    if (strlen(word) != n) return false;
    for (uint32_t i = 0; i < n; i++) if (tokens[i].token != -2 - word[i]) return false;
    return true;
}

static bool guarded_expression_redundant_group(const GuardedToken *t, uint32_t open, uint32_t end) {
    if (open + 1 >= end || t[open + 1].token != -1) return false;
    for (uint32_t k = open + 2; k < end; k++) if (t[k].token >= -1) return false;
    if (!open || t[open - 1].token >= -1) return true;
    uint32_t head = open;
    while (head && t[head - 1].token < -1) head--;
    return guarded_expression_spelling(t + head, open - head, "defined");
}

static void guarded_expression_compact(GuardedExpression *expr, uint32_t count) {
    GuardedToken *t = expr->tokens;
    uint32_t open = UINT32_MAX;
    expr->end = 0;
    for (uint32_t i = 0; i < count; i++) {
        if (!t[i].token) continue;
        uint32_t at = expr->end++;
        t[at] = t[i];
        if (t[at].token == '(') { t[at].group = open; open = at; }
        else if (t[at].token == ')') {
            uint32_t parent = t[open].group;
            t[open].group = at;
            open = parent;
        }
    }
}

// code-gauge-allow functionNcss -- Token spans and matching delimiters are compacted together to preserve function-call groups.
// code-gauge-allow functionCognitiveComplexity -- Token spans and matching delimiters are compacted together to preserve function-call groups.
static void guarded_expression_strip_atoms(GuardedExpression *expr) {
    GuardedToken *t = expr->tokens;
    uint32_t write = 0, open = UINT32_MAX;
    bool defined = false;
    expr->direct_names = true;
    for (uint32_t i = 0; i < expr->end;) {
        int32_t token = t[i].token;
        if (token == -1) {
            uint32_t stop = i + 1;
            while (stop < expr->end && t[stop].token < -1) stop++;
            bool keyword = guarded_expression_spelling(t + i + 1, stop - i - 1, "defined");
            int32_t first = -2 - t[i + 1].token;
            if (!defined && !keyword && first != 39 && !(first >= '0' && first <= '9')) expr->direct_names = false;
            if (!defined && first == '_' && (guarded_expression_spelling(t + i + 1, stop - i - 1, "__COUNTER__") ||
                guarded_expression_spelling(t + i + 1, stop - i - 1, "__LINE__") ||
                guarded_expression_spelling(t + i + 1, stop - i - 1, "__FILE__") ||
                guarded_expression_spelling(t + i + 1, stop - i - 1, "__INCLUDE_LEVEL__"))) expr->volatile_value = true;
            defined = keyword;
            while (i < stop) t[write++] = t[i++];
            continue;
        }
        if (token == '(') {
            t[write] = (GuardedToken){'(', open};
            open = write++;
        } else if (token == ')') {
            uint32_t parent = t[open].group;
            if (guarded_expression_redundant_group(t, open, write)) t[open].token = 0;
            else t[write++] = (GuardedToken){')', open};
            open = parent;
        } else { t[write++] = t[i]; defined = false; }
        i++;
    }
    guarded_expression_compact(expr, write);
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
    bool number = c >= '0' && c <= '9';
    for (;;) {
        if (!guarded_expression_add(expr, -2 - c, 0)) return false;
        if (guarded_else_name_character(input, true, &c)) continue;
        if (!number || directive_peek(input) != 39) break;
        c = directive_next(input);
    }
    return true;
}

static bool guarded_expression_character(GuardedExpression *expr, DirectiveInput *input) {
    if (!guarded_expression_add(expr, -1, 0) || !guarded_expression_add(expr, -2 - directive_next(input), 0)) return false;
    bool escaped = false;
    while (directive_has(input, input->index)) {
        int32_t c = directive_next(input);
        if (c == '\n' || !guarded_expression_add(expr, -2 - c, 0)) return false;
        if (c == 39 && !escaped) return true;
        escaped = !escaped && c == 92;
    }
    return false;
}

// code-gauge-allow functionCognitiveComplexity -- The token cursor and matching parentheses are recorded together in one pass.
// code-gauge-allow functionNcss -- The cursor and group stack advance once per input token.
static void guarded_expression_read(GuardedExpression *expr, DirectiveInput input) {
    uint32_t open = UINT32_MAX;
    while (guarded_else_skip_horizontal(&input)) {
        int32_t c = directive_peek(&input);
        if (guarded_else_name_character(&input, false, &c) || (c >= '0' && c <= '9' && directive_next(&input) == c)) {
            if (!guarded_expression_word(expr, &input, c)) goto invalid;
            continue;
        }
        if (c == 39) {
            if (!guarded_expression_character(expr, &input)) goto invalid;
            continue;
        }
        if (c <= 0 || c == '"' || c == '\\') goto invalid;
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
    if (open == UINT32_MAX) { guarded_expression_strip_atoms(expr); guarded_expression_normalize(expr); return; }
invalid:
    expr->end = 0;
}

// code-gauge-allow functionCognitiveComplexity -- Registration and mutation checks must use identical token boundaries.
static uint32_t guarded_expression_dependencies(GuardedExpression *expr, GuardedNames *names, bool add) {
    if (!expr->direct_names) return 0;
    uint32_t latest = 0;
    for (uint32_t i = 0; i < expr->end; i++) {
        if (expr->tokens[i].token != -1) continue;
        uint32_t start = ++i;
        while (i < expr->end && expr->tokens[i].token < -1) i++;
        if (add) {
            static const int32_t seed[] = {'?'};
            if (!guarded_name_register(names, seed, 1)) return UINT32_MAX;
            uint32_t id = 0;
            for (uint32_t j = start; j < i; j++) {
                id = guarded_name_step(names, id, -2 - expr->tokens[j].token, true);
                if (!id) return UINT32_MAX;
            }
            expr->tokens[start - 1].group = id;
        } else {
            uint32_t id = expr->tokens[start - 1].group;
            if (id && names->nodes[id].changed > latest) latest = names->nodes[id].changed;
        }
        i--;
    }
    return latest;
}

// code-gauge-allow functionCognitiveComplexity -- The literal base, digits and suffix must agree before a constant arm is guaranteed.
// code-gauge-allow functionNcss -- The literal base, digits and suffix must agree before a constant arm is guaranteed.
static int guarded_expression_integer(const GuardedExpression *expr) {
    uint32_t i = expr->start, end = expr->end;
    const GuardedToken *t = expr->tokens;
    if (i + 1 >= end || t[i++].token != -1) return -1;
    int32_t first = -2 - t[i].token;
    if (first < '0' || first > '9') return -1;
    int base = first == '0' ? 8 : 10;
    if (first == '0' && i + 1 < end) {
        int32_t prefix = (-2 - t[i+1].token) | 32;
        if (prefix == 'x' || prefix == 'b') { base = prefix == 'x' ? 16 : 2; i += 2; }
    }
    bool nonzero = false, digit_seen = false;
    while (i < end) {
        int32_t c = -2 - t[i].token;
        if (c == 39) { i++; continue; }
        int digit = directive_hex_digit(c);
        if (digit < 0 || digit >= base) break;
        digit_seen = true;
        nonzero |= digit != 0;
        i++;
    }
    if (!digit_seen) return -1;
    char suffix[5] = {0};
    if (end - i >= sizeof suffix) return -1;
    for (unsigned n = 0; i < end; i++, n++) suffix[n] = (char)((-2 - t[i].token) | 32);
    static const char *const suffixes[] = {"", "u", "l", "ll", "ul", "ull", "lu", "llu", "wb", "uwb", "wbu"};
    for (size_t n = 0; n < sizeof suffixes / sizeof *suffixes; n++) {
        if (!strcmp(suffix, suffixes[n])) return nonzero != expr->negative;
    }
    return -1;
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
