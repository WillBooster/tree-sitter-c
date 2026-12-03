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

static int32_t attribute_prefix_name_kind(const MacroName *name);
static bool attribute_prefix_identifier(int32_t kind);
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
        bare = attribute_prefix_identifier(attribute_prefix_name_kind(&name));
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

#include "attributePrefix.h"

#endif
