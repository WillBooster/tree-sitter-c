#ifndef TREE_SITTER_C_OBJECT_SUFFIX_H_
#define TREE_SITTER_C_OBJECT_SUFFIX_H_

// A successor is a later group in the same suffix chain. The reverse walk resolves every link once.
static const uint32_t SUFFIX_NO = UINT32_MAX, SUFFIX_YES = UINT32_MAX - 1;

typedef struct {
    uint32_t byte, parent, successor, separators;
    int32_t close;
    bool attribute;
} ObjectSuffixGroup;

typedef struct {
    ObjectSuffixGroup *groups;
    uint32_t length, capacity, current, separators;
    unsigned leading_depth;
    bool initializer;
    MacroArgumentWord word;
} ObjectSuffixScan;

enum { PREFIX_OTHER = 1, PREFIX_NAME = 128, PREFIX_PRAGMA, PREFIX_TYPE, PREFIX_QUALIFIER, PREFIX_GROUP_MODIFIER, PREFIX_DUAL, PREFIX_GNU_ATTRIBUTE };
static int32_t attribute_prefix_name_kind(const MacroName *name);
static bool attribute_prefix_group_modifier(int32_t kind);
static bool object_suffix_walk(TSLexer *lexer, ObjectSuffixScan *scan, const MacroAttributeSymbols *symbols);
static bool object_suffix_start(TSLexer *lexer, ObjectSuffixScan *scan, int32_t close);
static bool object_suffix_close(TSLexer *lexer, ObjectSuffixScan *scan, const MacroAttributeSymbols *symbols);
static uint32_t object_suffix_successor(TSLexer *lexer, ObjectSuffixScan *scan, const MacroAttributeSymbols *symbols);
static uint32_t object_suffix_bracket(TSLexer *lexer, ObjectSuffixScan *scan, const PragmaTrivia *trivia);
static bool object_suffix_read_name(TSLexer *lexer, ObjectSuffixScan *scan, MacroName *name, bool escaped);
static uint32_t object_suffix_link(TSLexer *lexer, ObjectSuffixScan *scan, MacroProofMemo *memo, const MacroName *name);
static bool object_suffix_open(ObjectSuffixScan *scan, uint32_t byte, int32_t close);
static uint32_t object_suffix_resolve(ObjectSuffixScan *scan, MacroProofMemo *memo);

static bool function_macro_object_suffix(TSLexer *lexer, uint32_t opening, unsigned depth, const MacroAttributeSymbols *symbols, bool initializer) {
    unsigned cached = macro_proof_lookup(symbols->suffix_memo, (MacroProofKey){opening, initializer});
    if (cached) return cached == 2;
    ObjectSuffixScan scan = {.current = SUFFIX_NO, .leading_depth = depth, .initializer = initializer};
    if (!object_suffix_open(&scan, opening, ')')) return false;
    while (scan.current != SUFFIX_NO && !pragma_eof(lexer) && object_suffix_walk(lexer, &scan, symbols)) {}
    bool accepted = object_suffix_resolve(&scan, symbols->suffix_memo) == SUFFIX_YES;
    free(scan.groups);
    return accepted;
}

static bool object_suffix_walk(TSLexer *lexer, ObjectSuffixScan *scan, const MacroAttributeSymbols *symbols) {
    if (scan_pragma_empty(lexer, &symbols->trivia)) {
        scan->word = (MacroArgumentWord){0};
        return true;
    }
    int32_t c = lexer->lookahead;
    MacroArgumentToken token = function_macro_argument_token(lexer, &scan->word, NULL);
    if (token != MACRO_ARGUMENT_PLAIN) return token == MACRO_ARGUMENT_CONSUMED;
    function_macro_argument_word(&scan->word, c);
    switch (c) {
        case '(': return object_suffix_start(lexer, scan, ')');
        case '[': return object_suffix_start(lexer, scan, ']');
        case '{': return object_suffix_start(lexer, scan, '}');
        case ')': case ']': case '}': return object_suffix_close(lexer, scan, symbols);
        case ';': case '#': scan->separators++; break;
    }
    lexer->advance(lexer, false);
    return true;
}

static bool object_suffix_start(TSLexer *lexer, ObjectSuffixScan *scan, int32_t close) {
    if (!object_suffix_open(scan, macro_proof_byte(lexer), close)) return false;
    if (close == '}') scan->separators = 0;
    lexer->advance(lexer, false);
    return true;
}

static bool object_suffix_close(TSLexer *lexer, ObjectSuffixScan *scan, const MacroAttributeSymbols *symbols) {
    uint32_t closed = scan->current;
    ObjectSuffixGroup *group = &scan->groups[closed];
    if (group->close != lexer->lookahead) return false;
    lexer->advance(lexer, false);
    if (closed == 0 && scan->leading_depth > 1) {
        scan->leading_depth--;
        return true;
    }
    scan->current = group->parent;
    if (group->close == '}') scan->separators = group->separators;
    if ((group->close == ')' || group->attribute) && group->separators == scan->separators) {
        // Reading a following macro call can grow the group array.
        uint32_t successor = object_suffix_successor(lexer, scan, symbols);
        scan->groups[closed].successor = successor;
    }
    return true;
}

static uint32_t object_suffix_successor(TSLexer *lexer, ObjectSuffixScan *scan, const MacroAttributeSymbols *symbols) {
    bool escaped = false;
    const PragmaTrivia *trivia = &symbols->trivia;
    if (!function_macro_tail_spacing(lexer, &escaped, trivia)) return SUFFIX_NO;
    bool bare;
    do {
        switch (escaped ? 0 : lexer->lookahead) {
            case '=': return SUFFIX_YES;
            case '[': return object_suffix_bracket(lexer, scan, trivia);
        }
        char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
        MacroName name = {.word = word, .capacity = sizeof(word) - 1, .ascii = true, .lookahead_only = true, .preserve_end = true};
        if (!object_suffix_read_name(lexer, scan, &name, escaped)) return SUFFIX_NO;
        escaped = false;
        if (!function_macro_tail_spacing(lexer, &escaped, trivia)) return SUFFIX_NO;
        if (!escaped && lexer->lookahead == '(') return object_suffix_link(lexer, scan, symbols->suffix_memo, &name);
        bare = attribute_prefix_name_kind(&name) == PREFIX_NAME;
    } while (bare);
    return SUFFIX_NO;
}

static uint32_t object_suffix_bracket(TSLexer *lexer, ObjectSuffixScan *scan, const PragmaTrivia *trivia) {
    if (!object_suffix_start(lexer, scan, ']') || !scan_pragma_spacing_with(lexer, trivia) || lexer->lookahead != '[') return SUFFIX_NO;
    scan->groups[scan->current].attribute = true;
    return scan->initializer ? scan->current : SUFFIX_YES;
}

static bool object_suffix_read_name(TSLexer *lexer, ObjectSuffixScan *scan, MacroName *name, bool escaped) {
    if (!scan_macro_name_from(lexer, name, escaped)) return false;
    scan->word = (MacroArgumentWord){0};
    if (lexer->lookahead != '"') return true;
    for (unsigned i = 0; name->ascii && name->word[i]; i++) function_macro_argument_word(&scan->word, name->word[i]);
    return false;
}

static uint32_t object_suffix_link(TSLexer *lexer, ObjectSuffixScan *scan, MacroProofMemo *memo, const MacroName *name) {
    if (!scan->initializer && name->ascii && function_macro_gnu_attribute(name->word)) return SUFFIX_YES;
    uint32_t byte = macro_proof_byte(lexer);
    if (scan->current == SUFFIX_NO) {
        unsigned cached = macro_proof_lookup(memo, (MacroProofKey){byte, scan->initializer});
        if (cached) return cached == 2 ? SUFFIX_YES : SUFFIX_NO;
    }
    if (!object_suffix_open(scan, byte, ')')) return SUFFIX_NO;
    lexer->advance(lexer, false);
    return scan->current;
}

static bool object_suffix_open(ObjectSuffixScan *scan, uint32_t byte, int32_t close) {
    if (scan->length == scan->capacity) {
        uint32_t next = scan->capacity ? scan->capacity * 2 : 16;
        if (next <= scan->capacity || next >= SUFFIX_YES || (size_t)next > SIZE_MAX / sizeof(*scan->groups)) return false;
        ObjectSuffixGroup *groups = realloc(scan->groups, (size_t)next * sizeof(*groups));
        if (!groups) return false;
        scan->groups = groups;
        scan->capacity = next;
    }
    scan->groups[scan->length] = (ObjectSuffixGroup){byte, scan->current, SUFFIX_NO, scan->separators, close, false};
    scan->current = scan->length++;
    return true;
}

static uint32_t object_suffix_resolve(ObjectSuffixScan *scan, MacroProofMemo *memo) {
    for (uint32_t i = scan->length; i-- > 0;) {
        ObjectSuffixGroup *group = &scan->groups[i];
        if (group->close != ')' && !group->attribute) continue;
        if (group->successor < scan->length) group->successor = scan->groups[group->successor].successor;
        if (group->close == ')') macro_proof_store(memo, (MacroProofKey){group->byte, scan->initializer}, group->successor == SUFFIX_YES);
    }
    return scan->groups[0].successor;
}

// Bracket keys use a different source byte from the parenthesis keys used by the ordinary suffix proof.
// Zero is unknown, one is failure and higher values encode two plus the number of enclosing ')' tokens.
enum { PREFIX_NO = 1, PREFIX_DIRECT = 2 };

typedef struct {
    // An open group links to its parent until its matching closing token replaces that link.
    uint32_t byte, match, prefix, before_name;
    int32_t kind;
    bool initializer, suffix_anchor;
} AttributePrefixToken;

typedef struct {
    AttributePrefixToken *tokens;
    uint32_t length, capacity, open;
    MacroArgumentWord word;
} AttributePrefixIndex;

static void attribute_prefix_index(TSLexer *lexer, AttributePrefixIndex *index, const MacroAttributeSymbols *symbols);
static int32_t attribute_prefix_token(TSLexer *lexer, MacroArgumentWord *word, const PragmaTrivia *trivia, uint32_t *byte);
static int32_t attribute_prefix_word(TSLexer *lexer, MacroArgumentWord *word, bool escaped);
static bool attribute_prefix_record(AttributePrefixIndex *index, int32_t kind, uint32_t byte);
static bool attribute_prefix_add(AttributePrefixIndex *index, int32_t kind, uint32_t byte);
static void attribute_prefix_resolve(AttributePrefixIndex *index, MacroProofMemo *memo, bool object);
static void attribute_prefix_bare_result(AttributePrefixToken *item, const AttributePrefixToken *next);
static void attribute_prefix_name_result(AttributePrefixToken *item, AttributePrefixToken *tokens, uint32_t i, uint32_t length);
static void attribute_prefix_parenthesis_result(AttributePrefixToken *tokens, uint32_t i, uint32_t length, MacroProofMemo *memo, bool object);
static void attribute_prefix_bracket_result(AttributePrefixToken *item, AttributePrefixToken *tokens, uint32_t i, uint32_t length, MacroProofMemo *memo, bool object);
static uint32_t attribute_prefix_modifier_result(const AttributePrefixToken *tokens, uint32_t i, uint32_t length);
static bool attribute_prefix_double_bracket(const AttributePrefixToken *tokens, uint32_t i);
static uint32_t *attribute_prefix_entry(MacroProofMemo *memo, uint32_t byte, bool create);

static bool object_suffix_after_prefix_group(TSLexer *lexer, unsigned depth, bool object, const MacroAttributeSymbols *symbols) {
    MacroProofMemo *memo = object ? symbols->suffix_memo : symbols->attribute_prefix_memo;
    uint32_t *entry = attribute_prefix_entry(memo, macro_proof_byte(lexer), false);
    if (entry && *entry) return *entry == PREFIX_DIRECT + depth;
    AttributePrefixIndex index = {.open = SUFFIX_NO};
    attribute_prefix_index(lexer, &index, symbols);
    uint32_t result = PREFIX_NO;
    if (attribute_prefix_add(&index, PREFIX_OTHER, 0)) {
        attribute_prefix_resolve(&index, memo, object);
        if (index.tokens[0].kind == '(') result = attribute_prefix_modifier_result(index.tokens, 0, index.length);
        else result = object ? index.tokens[0].prefix : index.tokens[0].before_name;
    }
    free(index.tokens);
    return result == PREFIX_DIRECT + depth;
}

static void attribute_prefix_index(TSLexer *lexer, AttributePrefixIndex *index, const MacroAttributeSymbols *symbols) {
    while (!pragma_eof(lexer)) {
        uint32_t byte;
        int32_t kind = attribute_prefix_token(lexer, &index->word, &symbols->trivia, &byte);
        bool tail = index->length && index->open == SUFFIX_NO;
        if (tail && kind < PREFIX_NAME && kind != '(' && kind != '[' && kind != ')' && kind != '=') break;
        if (!attribute_prefix_record(index, kind, byte)) break;
        if (tail && kind == '=') break;
        if (index->length == 2 && index->tokens[0].kind == '[' && kind != '[') break;
    }
}

static int32_t attribute_prefix_token(TSLexer *lexer, MacroArgumentWord *word, const PragmaTrivia *trivia, uint32_t *byte) {
    uint32_t start = macro_proof_byte(lexer);
    bool escaped = false;
    bool spaced = function_macro_tail_spacing(lexer, &escaped, trivia);
    *byte = macro_proof_byte(lexer);
    if (*byte != start) *word = (MacroArgumentWord){0};
    if (!spaced || pragma_eof(lexer)) return PREFIX_OTHER;
    int32_t c = lexer->lookahead;
    if (escaped || (!word->number && preproc_word(c, false))) return attribute_prefix_word(lexer, word, escaped);
    MacroArgumentToken token = function_macro_argument_token(lexer, word, NULL);
    if (token != MACRO_ARGUMENT_PLAIN) return PREFIX_OTHER;
    function_macro_argument_word(word, c);
    lexer->advance(lexer, false);
    return c > 0 && c < 128 && strchr("()[]{}=", c) ? c : PREFIX_OTHER;
}

static int32_t attribute_prefix_word(TSLexer *lexer, MacroArgumentWord *word, bool escaped) {
    char text[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    MacroName name = {.word = text, .capacity = sizeof(text) - 1, .ascii = true, .lookahead_only = true, .preserve_end = true};
    if (!scan_macro_name_from(lexer, &name, escaped)) return PREFIX_OTHER;
    *word = (MacroArgumentWord){0};
    if (lexer->lookahead == '"') {
        for (unsigned i = 0; name.ascii && text[i]; i++) function_macro_argument_word(word, text[i]);
    }
    return attribute_prefix_name_kind(&name);
}

static int32_t attribute_prefix_name_kind(const MacroName *name) {
    if (!name->ascii) return PREFIX_NAME;
    if (strcmp(name->word, pragma_word) == 0) return PREFIX_PRAGMA;
    if (strcmp(name->word, "auto") == 0) return PREFIX_TYPE;
    if (function_macro_type_keyword(name->word))
        return function_macro_tail_modifier(name->word, true) ? PREFIX_DUAL : PREFIX_TYPE;
    if (function_macro_gnu_attribute(name->word)) return PREFIX_GNU_ATTRIBUTE;
    if (function_macro_type_modifier_word(name)) return PREFIX_GROUP_MODIFIER;
    return function_macro_object_prefix_keyword(name->word) ? PREFIX_QUALIFIER : PREFIX_NAME;
}

static bool attribute_prefix_group_modifier(int32_t kind) {
    return kind == PREFIX_GROUP_MODIFIER || kind == PREFIX_GNU_ATTRIBUTE;
}

static bool attribute_prefix_record(AttributePrefixIndex *index, int32_t kind, uint32_t byte) {
    uint32_t position = index->length;
    if (!attribute_prefix_add(index, kind, byte)) return false;
    AttributePrefixToken *tokens = index->tokens;
    switch (kind) {
        case '(': case '[': case '{':
            tokens[position].match = index->open;
            index->open = position;
            break;
        case ')': case ']': case '}': {
            if (index->open == SUFFIX_NO) return kind == ')';
            AttributePrefixToken *opening = &tokens[index->open];
            if (kind != (opening->kind == '(' ? ')' : opening->kind + 2)) return false;
            index->open = opening->match;
            opening->match = position;
            break;
        }
    }
    return true;
}

static bool attribute_prefix_add(AttributePrefixIndex *index, int32_t kind, uint32_t byte) {
    if (index->length == index->capacity) {
        uint32_t next = index->capacity ? index->capacity * 2 : 32;
        if (next <= index->capacity || (size_t)next > SIZE_MAX / sizeof(*index->tokens)) return false;
        AttributePrefixToken *tokens = realloc(index->tokens, (size_t)next * sizeof(*tokens));
        if (!tokens) return false;
        index->tokens = tokens;
        index->capacity = next;
    }
    index->tokens[index->length++] = (AttributePrefixToken){.kind = kind, .byte = byte, .prefix = PREFIX_NO, .before_name = PREFIX_NO};
    return true;
}

static void attribute_prefix_resolve(AttributePrefixIndex *index, MacroProofMemo *memo, bool object) {
    AttributePrefixToken *tokens = index->tokens;
    for (uint32_t i = index->length - 1; i-- > 0;) {
        AttributePrefixToken *item = &tokens[i], *next = &tokens[i + 1];
        if (item->kind >= PREFIX_NAME && next->kind == '(') attribute_prefix_name_result(item, tokens, i, index->length);
        else if (item->kind >= PREFIX_NAME) attribute_prefix_bare_result(item, next);
        else if (item->kind == '[') attribute_prefix_bracket_result(item, tokens, i, index->length, memo, object);
        else if (item->kind == '=') item->initializer = true;
        else if (item->kind == ')' && next->prefix >= PREFIX_DIRECT) item->prefix = next->prefix + 1;
        else if (item->kind == '(') attribute_prefix_parenthesis_result(tokens, i, index->length, memo, object);
    }
}

static void attribute_prefix_bare_result(AttributePrefixToken *item, const AttributePrefixToken *next) {
    if (item->kind == PREFIX_TYPE) return;
    item->before_name = next->before_name;
    if (item->kind != PREFIX_NAME) return;
    item->initializer = next->initializer;
    if (next->prefix >= PREFIX_DIRECT) item->before_name = next->prefix;
}

static void attribute_prefix_name_result(AttributePrefixToken *item, AttributePrefixToken *tokens, uint32_t i, uint32_t length) {
    AttributePrefixToken *next = &tokens[i + 1];
    if (item->kind == PREFIX_QUALIFIER) item->before_name = next->before_name;
    if (next->match <= i + 1 || next->match >= length - 1) return;
    AttributePrefixToken *after = &tokens[next->match + 1];
    item->initializer = after->initializer;
    item->prefix = item->kind == PREFIX_PRAGMA ? after->prefix : after->initializer ? PREFIX_DIRECT : PREFIX_NO;
    if (item->kind == PREFIX_PRAGMA || attribute_prefix_group_modifier(item->kind)) item->before_name = after->before_name;
}

static void attribute_prefix_parenthesis_result(AttributePrefixToken *tokens, uint32_t i, uint32_t length, MacroProofMemo *memo, bool object) {
    if (tokens[i + 1].before_name > PREFIX_DIRECT) tokens[i].before_name = tokens[i + 1].before_name - 1;
    if (object || (i && !attribute_prefix_group_modifier(tokens[i - 1].kind))) return;
    uint32_t *entry = attribute_prefix_entry(memo, tokens[i].byte, true);
    if (entry) *entry = attribute_prefix_modifier_result(tokens, i, length);
}

static void attribute_prefix_bracket_result(AttributePrefixToken *item, AttributePrefixToken *tokens, uint32_t i, uint32_t length, MacroProofMemo *memo, bool object) {
    if (item->match < length - 1 && attribute_prefix_double_bracket(tokens, i)) {
        const AttributePrefixToken *after = &tokens[item->match + 1];
        item->initializer = after->initializer;
        item->prefix = after->kind == PREFIX_NAME && after->initializer ? PREFIX_DIRECT : after->prefix;
        item->before_name = after->before_name;
    }
    uint32_t *entry = attribute_prefix_entry(memo, item->byte, true);
    if (entry) *entry = object ? item->prefix : item->before_name;
}

static uint32_t attribute_prefix_modifier_result(const AttributePrefixToken *tokens, uint32_t i, uint32_t length) {
    uint32_t close = tokens[i].match;
    return close > i && close < length - 1 ? tokens[close + 1].before_name : PREFIX_NO;
}

static bool attribute_prefix_double_bracket(const AttributePrefixToken *tokens, uint32_t i) {
    return tokens[i].kind == '[' && tokens[i].match > i && tokens[i + 1].kind == '[' && tokens[i + 1].match == tokens[i].match - 1;
}

enum { BARE_ATTRIBUTE_EVIDENCE = 2 };

static bool bare_suffix_has_anchor(TSLexer *lexer, const MacroAttributeSymbols *symbols, bool escaped) {
    AttributePrefixIndex index = {.open = SUFFIX_NO};
    if (escaped) {
        uint32_t byte = macro_proof_byte(lexer);
        int32_t kind = attribute_prefix_word(lexer, &index.word, true);
        if (!attribute_prefix_record(&index, kind, byte)) return false;
    }
    attribute_prefix_index(lexer, &index, symbols);
    bool found = false;
    if (attribute_prefix_add(&index, PREFIX_OTHER, 0)) {
        for (uint32_t i = index.length - 1; i-- > 0;) {
            AttributePrefixToken *item = &index.tokens[i], *next = &index.tokens[i + 1];
            if (item->kind == '=' || attribute_prefix_double_bracket(index.tokens, i)) {
                item->suffix_anchor = true;
            } else if (item->kind >= PREFIX_NAME && next->kind == '(' && next->match > i + 1 && next->match < index.length - 1) {
                item->suffix_anchor = item->kind == PREFIX_GNU_ATTRIBUTE || index.tokens[next->match + 1].suffix_anchor;
            } else if (item->kind == PREFIX_NAME && next->kind != '(') {
                item->suffix_anchor = next->suffix_anchor;
                macro_proof_store(symbols->suffix_memo, (MacroProofKey){item->byte, BARE_ATTRIBUTE_EVIDENCE}, item->suffix_anchor);
            }
        }
        found = index.tokens[0].suffix_anchor;
    }
    free(index.tokens);
    return found;
}

static bool function_macro_bare_start(TSLexer *lexer, const MacroAttributeSymbols *symbols, const MacroName *name, uint32_t byte, const TSLexerCheckpoint *start, bool escaped) {
    if (attribute_prefix_name_kind(name) != PREFIX_NAME) return false;
    int32_t next = lexer->lookahead;
    if (!escaped && next != '=' && next != '[' && !preproc_word(next, false)) return false;
    MacroProofKey key = {byte, BARE_ATTRIBUTE_EVIDENCE};
    unsigned cached = macro_proof_lookup(symbols->suffix_memo, key);
    bool accepted = cached ? cached == 2 : bare_suffix_has_anchor(lexer, symbols, escaped);
    if (!cached) macro_proof_store(symbols->suffix_memo, key, accepted);
    if (!accepted) return false;
    lexer->mark_end_at(lexer, start);
    lexer->result_symbol = symbols->bare_start;
    return true;
}

static uint32_t *attribute_prefix_entry(MacroProofMemo *memo, uint32_t byte, bool create) {
    MacroProofPage *page = memo ? macro_proof_page(memo, byte, create) : NULL;
    return page ? &page->values[byte & 255] : NULL;
}

#endif
