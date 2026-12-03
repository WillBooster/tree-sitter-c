#ifndef TREE_SITTER_C_ATTRIBUTE_PREFIX_H_
#define TREE_SITTER_C_ATTRIBUTE_PREFIX_H_

enum { PREFIX_OTHER = 1, PREFIX_NAME = 128, PREFIX_TYPEDEF_NAME, PREFIX_PRAGMA, PREFIX_TYPE, PREFIX_QUALIFIER, PREFIX_GROUP_MODIFIER, PREFIX_DUAL, PREFIX_GNU_ATTRIBUTE };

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
static void attribute_prefix_bare_result(AttributePrefixToken *item, const AttributePrefixToken *next, MacroProofMemo *memo);
static uint32_t attribute_prefix_typedef_result(const AttributePrefixToken *following);
static void attribute_prefix_name_result(AttributePrefixToken *item, AttributePrefixToken *tokens, uint32_t i, uint32_t length);
static void attribute_prefix_parenthesis_result(AttributePrefixToken *tokens, uint32_t i, uint32_t length, MacroProofMemo *memo, bool object);
static void attribute_prefix_bracket_result(AttributePrefixToken *item, AttributePrefixToken *tokens, uint32_t i, uint32_t length, MacroProofMemo *memo, bool object);
static uint32_t attribute_prefix_modifier_result(const AttributePrefixToken *tokens, uint32_t i, uint32_t length);
static bool attribute_prefix_double_bracket(const AttributePrefixToken *tokens, uint32_t i);
static uint32_t *attribute_prefix_entry(MacroProofMemo *memo, uint32_t byte, bool create);

enum { PREFIX_BEFORE_NAME, PREFIX_AFTER_NAME, PREFIX_AFTER_TYPEDEF };

static bool attribute_prefix_matches(TSLexer *lexer, unsigned depth, unsigned context, uint32_t byte, const MacroAttributeSymbols *symbols) {
    bool object = context == PREFIX_AFTER_NAME;
    MacroProofMemo *memo = object ? symbols->suffix_memo : symbols->attribute_prefix_memo;
    uint32_t *entry = attribute_prefix_entry(memo, byte, false);
    if (entry && *entry) return *entry == PREFIX_DIRECT + depth;
    AttributePrefixIndex index = {.open = SUFFIX_NO};
    attribute_prefix_index(lexer, &index, symbols);
    uint32_t result = PREFIX_NO;
    if (attribute_prefix_add(&index, PREFIX_OTHER, 0)) {
        attribute_prefix_resolve(&index, memo, object);
        if (context == PREFIX_AFTER_TYPEDEF) {
            result = attribute_prefix_typedef_result(&index.tokens[0]);
            entry = attribute_prefix_entry(memo, byte, true);
            if (entry) *entry = result;
        } else if (index.tokens[0].kind == '(') result = attribute_prefix_modifier_result(index.tokens, 0, index.length);
        else result = object ? index.tokens[0].prefix : index.tokens[0].before_name;
    }
    free(index.tokens);
    return result == PREFIX_DIRECT + depth;
}

static void attribute_prefix_index(TSLexer *lexer, AttributePrefixIndex *index, const MacroAttributeSymbols *symbols) {
    while (!pragma_eof(lexer)) {
        uint32_t byte;
        int32_t kind = attribute_prefix_token(lexer, &index->word, &symbols->trivia, &byte);
        bool tail = index->open == SUFFIX_NO;
        if (tail && kind < PREFIX_NAME && kind != '(' && kind != '[' && kind != ')' && kind != '=') break;
        if (!attribute_prefix_record(index, kind, byte)) break;
        if (tail && kind == '=') break;
        if (index->length == 2 && index->tokens[0].kind == '[' && kind != '[') break;
    }
}

static int32_t attribute_prefix_token(TSLexer *lexer, MacroArgumentWord *word, const PragmaTrivia *trivia, uint32_t *byte) {
    bool escaped = false, separated;
    bool spaced = function_macro_skip_trivia(lexer, &escaped, trivia, &separated);
    *byte = macro_proof_byte(lexer);
    if (separated) *word = (MacroArgumentWord){0};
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
    if (function_macro_type_keyword(name->word)) {
        if (function_macro_tail_modifier(name->word, true)) return PREFIX_DUAL;
        return function_macro_scalar_type_keyword(name->word) && !function_macro_object_prefix_keyword(name->word) ? PREFIX_TYPEDEF_NAME : PREFIX_TYPE;
    }
    if (function_macro_gnu_attribute(name->word)) return PREFIX_GNU_ATTRIBUTE;
    if (function_macro_type_modifier_word(name)) return PREFIX_GROUP_MODIFIER;
    return function_macro_object_prefix_keyword(name->word) ? PREFIX_QUALIFIER : PREFIX_NAME;
}

static bool attribute_prefix_identifier(int32_t kind) {
    return kind == PREFIX_NAME || kind == PREFIX_TYPEDEF_NAME;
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
        else if (item->kind >= PREFIX_NAME) attribute_prefix_bare_result(item, next, object ? NULL : memo);
        else if (item->kind == '[') attribute_prefix_bracket_result(item, tokens, i, index->length, memo, object);
        else if (item->kind == '=') item->initializer = true;
        else if (item->kind == ')' && next->prefix >= PREFIX_DIRECT) item->prefix = next->prefix + 1;
        else if (item->kind == '(') attribute_prefix_parenthesis_result(tokens, i, index->length, memo, object);
    }
}

static void attribute_prefix_bare_result(AttributePrefixToken *item, const AttributePrefixToken *next, MacroProofMemo *memo) {
    if (item->kind == PREFIX_TYPE) return;
    if (item->kind == PREFIX_TYPEDEF_NAME) {
        item->before_name = attribute_prefix_typedef_result(next);
        uint32_t *entry = attribute_prefix_entry(memo, item->byte, true);
        if (entry) *entry = item->before_name;
        item->initializer = next->initializer;
        return;
    }
    item->before_name = next->before_name;
    if (item->kind != PREFIX_NAME) return;
    item->initializer = next->initializer;
    if (next->prefix >= PREFIX_DIRECT) item->before_name = next->prefix;
}

static uint32_t attribute_prefix_typedef_result(const AttributePrefixToken *following) {
    // A header can define the spelling as a type; keep that reading when another declarator follows.
    return following->before_name >= PREFIX_DIRECT ? PREFIX_NO : following->prefix;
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
        item->prefix = attribute_prefix_identifier(after->kind) && after->initializer ? PREFIX_DIRECT : after->prefix;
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
            } else if (attribute_prefix_identifier(item->kind) && next->kind != '(') {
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
    if (!attribute_prefix_identifier(attribute_prefix_name_kind(name))) return false;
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
