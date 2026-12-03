// code-gauge-allow-file fileNcss -- Annotation and argument scanners share lexical helpers and keyword tables.
#ifndef TREE_SITTER_C_FUNCTION_MACRO_H_
#define TREE_SITTER_C_FUNCTION_MACRO_H_

#include "pragma.h"
#ifndef TREE_SITTER_C_KEYWORDS_HEADER
#define TREE_SITTER_C_KEYWORDS_HEADER "keywords.h"
#endif
#include TREE_SITTER_C_KEYWORDS_HEADER
#include "macroProof.h"

typedef struct {
    bool identifier;
    bool number;
    int32_t last;
    GnuRawStringPrefix raw_prefix;
} MacroArgumentWord;

typedef enum {
    MACRO_ARGUMENT_PLAIN,
    MACRO_ARGUMENT_CONSUMED,
    MACRO_ARGUMENT_INVALID,
} MacroArgumentToken;

typedef struct {
    bool post_type;
    bool declarator_group;
    bool explicit_type;
    bool modifier;
    bool declarator_name;
    bool unterminated_raw;
} MacroPrototypeTail;

typedef struct {
    PragmaTrivia trivia;
    MacroProofMemo *proof_memo;
    MacroProofMemo *suffix_memo;
    MacroProofMemo *attribute_prefix_memo;
    TSSymbol pragma;
    TSSymbol object_start;
    TSSymbol inferred_auto, inferred_context;
    uint32_t *unproved_auto_end;
    bool allow_inferred_auto;
    bool allow_pragma;
    bool allow_object_start;
    TSSymbol braced_start;
    bool allow_braced_start;
    TSSymbol trailing_name;
    bool allow_trailing_name;
    TSSymbol bare_start;
    bool allow_bare_start;
} MacroAttributeSymbols;

typedef enum {
    MACRO_GROUP_INVALID, MACRO_GROUP_BALANCED, MACRO_GROUP_BRACED,
} MacroGroup;

static MacroArgumentToken function_macro_argument_token(TSLexer *lexer, MacroArgumentWord *word, bool *unterminated_raw);

static bool function_macro_balanced(TSLexer *lexer, int32_t open, int32_t close, bool *literal, bool *unterminated_raw, const PragmaTrivia *trivia);
static bool function_macro_modifier_balanced(TSLexer *lexer, int32_t open, int32_t close, const PragmaTrivia *trivia);
static MacroGroup function_macro_group_prefix(TSLexer *lexer, int32_t open, int32_t close, bool *literal, bool *unterminated_raw, bool type_argument, const PragmaTrivia *trivia);
static MacroGroup function_macro_group_contents(TSLexer *lexer, int32_t open, int32_t close, bool *literal, bool *unterminated_raw, bool type_argument, bool modifier, const PragmaTrivia *trivia);
static bool function_macro_group_separator(int32_t c, unsigned depth, unsigned nested, bool type_argument, unsigned braces);
static bool function_macro_type_prefix_keyword(const MacroName *name, const char *const *reserved_words, unsigned reserved_count);
static bool function_macro_group(int32_t c, int32_t open, int32_t close, unsigned *depth, unsigned *nested, unsigned *braces);
static void function_macro_note_literal(bool *literal, unsigned depth, unsigned nested, const MacroArgumentWord *word, int32_t c);
static bool function_macro_tail_word(TSLexer *lexer, bool escaped, MacroPrototypeTail *tail);
static bool function_macro_tail_modifier(const char *word, bool before_declarator);
static MacroGroup function_macro_tail_group(TSLexer *lexer, int32_t c, MacroPrototypeTail *tail, const PragmaTrivia *trivia);
static bool function_macro_tail_punctuator(TSLexer *lexer, int32_t c, MacroPrototypeTail *tail);
static bool function_macro_declaration_continues(TSLexer *lexer, bool post_type, bool allow_braced, const PragmaTrivia *trivia);
static bool function_macro_argument_quote(TSLexer *lexer, int32_t quote, bool raw, bool *unterminated_raw);
static bool function_macro_argument_escape(TSLexer *lexer, MacroArgumentWord *word);
static bool function_macro_argument_slash(TSLexer *lexer, bool allow_division);
static bool function_macro_tail_spacing(TSLexer *lexer, bool *escaped, const PragmaTrivia *trivia);
static bool function_macro_skip_trivia(TSLexer *lexer, bool *escaped, const PragmaTrivia *trivia, bool *separated);
static void function_macro_argument_word(MacroArgumentWord *word, int32_t c);

static bool function_macro_bare_start(TSLexer *lexer, const MacroAttributeSymbols *symbols, const MacroName *name, uint32_t byte, const TSLexerCheckpoint *start, bool escaped);
static bool function_macro_name_checkpoint(TSLexer *lexer, MacroName *name, bool escaped, TSLexerCheckpoint *end);
static void function_macro_start_checkpoint(TSLexer *lexer, bool escaped, TSLexerCheckpoint *start);
static bool function_macro_attribute_group(TSLexer *lexer, bool prototype, bool require_literal, const MacroAttributeSymbols *symbols);
static bool function_macro_trailing_argument_prefix(TSLexer *lexer, const MacroAttributeSymbols *symbols);
static bool function_macro_object_prefix(TSLexer *lexer, const MacroAttributeSymbols *symbols);
static bool function_macro_inferred_prefix(TSLexer *lexer, const MacroAttributeSymbols *symbols);
static bool function_macro_object_word(TSLexer *lexer, MacroName *name, bool escaped);
static bool function_macro_scalar_type_keyword(const char *word);
static bool function_macro_type_keyword(const char *word);
static bool function_macro_object_prefix_keyword(const char *word);
static bool function_macro_trailing_keyword(const char *word);
static bool function_macro_unmarked_call(const MacroName *name, bool try_trailing);
static bool function_macro_reserved_suffix(const char *word);
static bool function_macro_gnu_attribute(const char *word);
static bool function_macro_trailing_name(TSLexer *lexer, const MacroName *name, const MacroAttributeSymbols *symbols);
static bool function_macro_keyword(const char *word);
static bool function_macro_word_in(const char *word, const char *const *words, unsigned count);

// code-gauge-allow functionCognitiveComplexity -- Balanced delimiter recovery, trivia, and braced handoff share one consumed group.
// code-gauge-allow functionNcss -- Balanced delimiter recovery, trivia, and braced handoff share one consumed group.
static inline bool scan_raw_macro_type_tail(TSLexer *lexer, const PragmaTrivia *trivia) {
    while (pragma_space(lexer->lookahead)) lexer->advance(lexer, true);
    if (lexer->lookahead == ')' || pragma_eof(lexer)) return false;
    unsigned depth = 1;
    unsigned nested = 0;
    unsigned braces = 0;
    bool balanced = true;
    MacroArgumentWord word = {0};
    while (!pragma_eof(lexer)) {
        if (scan_pragma_empty(lexer, trivia)) {
            word = (MacroArgumentWord){0};
            continue;
        }
        int32_t c = lexer->lookahead;
        if (c == ')' && depth == 1) break;
        if (function_macro_argument_token(lexer, &word, NULL) != MACRO_ARGUMENT_PLAIN) continue;
        if (c == '{' && balanced) return false;
        if (balanced) balanced = function_macro_group(c, '(', ')', &depth, &nested, &braces);
        else if (c == '(') depth++;
        else if (c == ')') depth--;
        function_macro_argument_word(&word, c);
        lexer->advance(lexer, false);
    }
    lexer->mark_end(lexer);
    return true;
}

static bool function_macro_first_word(TSLexer *lexer, const MacroName *name, const MacroAttributeSymbols *symbols, bool *handled) {
    const PragmaTrivia *trivia = &symbols->trivia;
    *handled = true;
    if (name->ascii && strcmp(name->word, pragma_word) == 0) {
        lexer->result_symbol = symbols->pragma;
        return symbols->allow_pragma && scan_pragma_suffix_end_with(lexer, true, trivia);
    }
    if (symbols->allow_inferred_auto && symbols->unproved_auto_end && name->ascii && strcmp(name->word, "auto") == 0) {
        uint32_t end = macro_proof_byte(lexer);
        if (*symbols->unproved_auto_end != end) {
            if (function_macro_inferred_prefix(lexer, symbols)) {
                lexer->result_symbol = symbols->inferred_auto;
            } else {
                *symbols->unproved_auto_end = end;
                lexer->result_symbol = symbols->inferred_context;
            }
            return true;
        }
    }
    if (symbols->allow_object_start && name->ascii && function_macro_scalar_type_keyword(name->word)) {
        lexer->result_symbol = symbols->object_start;
        return function_macro_object_prefix(lexer, symbols);
    }
    *handled = false;
    return false;
}

typedef enum {
    PEEK_EXTRAS_NONE,
    PEEK_EXTRAS_DIRECTIVE,
    PEEK_EXTRAS_DECLARATION,
    PEEK_EXTRAS_UNKNOWN,
} PeekExtrasKind;

typedef struct {
    const char *units;
    uint32_t count, size;
} PeekUnitsView;

static bool scan_function_attribute_guard_from(TSLexer *lexer, bool prototype, bool require_literal, bool trailing, bool consumed_backslash, const MacroAttributeSymbols *symbols);
static PeekExtrasKind peek_extras_kind(const TSLexer *lexer, bool allow_directive, bool allow_object, bool allow_pragma);
static PeekExtrasKind peek_extras_first(uint16_t first, bool allow_directive, bool allow_object, bool allow_pragma);
static PeekExtrasKind peek_extras_word(PeekUnitsView view, uint32_t i, bool allow_object, bool allow_pragma);
static bool peek_object_declarator_units(PeekUnitsView view, uint32_t i);
static uint32_t peek_skip_ident(PeekUnitsView view, uint32_t i, bool *non_plain);
static inline bool peek_object_starter(uint16_t c);
static inline uint16_t peek_unit_at(const char *units, uint32_t size, uint32_t index);
static inline bool peek_ascii_space(uint16_t c);
static inline bool peek_ascii_ident(uint16_t c, bool continuation);

// code-gauge-allow functionCognitiveComplexity -- Attribute roles share first-word dispatch, token ranges, and group results.
// code-gauge-allow functionNcss -- Attribute roles share first-word dispatch, token ranges, and group results.
static bool scan_function_attribute_guard_from(TSLexer *lexer, bool prototype, bool require_literal, bool trailing, bool consumed_backslash, const MacroAttributeSymbols *symbols) {
    const PragmaTrivia *trivia = &symbols->trivia;
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    TSLexerCheckpoint start;
    bool track_start = trailing && symbols->allow_inferred_auto && lexer->lookahead == 'a';
    if (track_start || symbols->allow_bare_start) function_macro_start_checkpoint(lexer, consumed_backslash, &start);
    bool alternate = !trailing && symbols->allow_trailing_name;
    uint32_t name_byte = symbols->allow_bare_start ? macro_proof_byte(lexer) : 0;
    TSLexerCheckpoint name_end;
    MacroName name = {.word = word, .capacity = sizeof(word) - 1, .ascii = true, .lookahead_only = !trailing && !alternate};
    if (!function_macro_name_checkpoint(lexer, &name, consumed_backslash, alternate ? &name_end : NULL)) return false;
    bool handled;
    bool accepted = function_macro_first_word(lexer, &name, symbols, &handled);
    if (handled) {
        if (track_start && (lexer->result_symbol == symbols->inferred_auto || lexer->result_symbol == symbols->inferred_context))
            lexer->mark_end_at(lexer, &start);
        return accepted;
    }
    if (lexer->result_symbol == symbols->object_start || (symbols->allow_inferred_auto && lexer->result_symbol == symbols->inferred_auto)) return false;
    bool escaped = false;
    if (lexer->lookahead != '(' && !function_macro_tail_spacing(lexer, &escaped, trivia)) return false;
    if (escaped || lexer->lookahead != '(')
        return symbols->allow_bare_start && function_macro_bare_start(lexer, symbols, &name, name_byte, &start, escaped);
    if (lexer->result_symbol == symbols->bare_start && symbols->allow_bare_start) return false;
    if (!trailing && name.ascii && function_macro_keyword(word)) {
        if (!symbols->allow_trailing_name) return false;
        lexer->mark_end_at(lexer, &name_end);
        lexer->result_symbol = symbols->trailing_name;
        trailing = true;
    }
    if (trailing) return function_macro_trailing_name(lexer, &name, symbols);
    return function_macro_attribute_group(lexer, prototype, require_literal, symbols);
}

static bool function_macro_attribute_group(TSLexer *lexer, bool prototype, bool require_literal, const MacroAttributeSymbols *symbols) {
    const PragmaTrivia *trivia = &symbols->trivia;
    bool braced_only = symbols->allow_braced_start && lexer->result_symbol == symbols->braced_start;
    bool literal = false;
    bool unterminated_raw = false;
    MacroGroup group = function_macro_group_prefix(lexer, '(', ')', &literal, &unterminated_raw, false, trivia);
    if (group == MACRO_GROUP_BRACED && symbols->allow_braced_start) {
        lexer->result_symbol = symbols->braced_start;
        return true;
    }
    if (braced_only) return false;
    if (unterminated_raw) return true;
    if (group != MACRO_GROUP_BALANCED) return false;
    return (!require_literal || literal) && (!prototype || function_macro_declaration_continues(lexer, require_literal, symbols->allow_braced_start, trivia));
}

static bool function_macro_name_checkpoint(TSLexer *lexer, MacroName *name, bool escaped, TSLexerCheckpoint *end) {
    if (!end) return scan_macro_name_from(lexer, name, escaped);
    TSLexerCheckpoint guard_end;
    function_macro_start_checkpoint(lexer, escaped, &guard_end);
    if (!scan_macro_name_from(lexer, name, escaped)) return false;
    lexer->get_mark_end_checkpoint(lexer, end);
    lexer->mark_end_at(lexer, &guard_end);
    return true;
}

static void function_macro_start_checkpoint(TSLexer *lexer, bool escaped, TSLexerCheckpoint *start) {
    if (escaped) lexer->get_mark_end_checkpoint(lexer, start);
    else lexer->get_checkpoint(lexer, start);
}

static bool function_macro_bracket_attribute(TSLexer *lexer, const PragmaTrivia *trivia) {
    lexer->advance(lexer, false);
    if (!scan_pragma_spacing_with(lexer, trivia) || lexer->lookahead != '[') return false;
    if (!function_macro_modifier_balanced(lexer, '[', ']', trivia) ||
        !scan_pragma_spacing_with(lexer, trivia) || lexer->lookahead != ']') return false;
    lexer->advance(lexer, false);
    return true;
}

static bool function_macro_type_modifier_word(const MacroName *name) {
    return name->ascii && function_macro_word_in(name->word, function_macro_group_modifiers,
        sizeof(function_macro_group_modifiers) / sizeof(function_macro_group_modifiers[0])) &&
        !function_macro_type_keyword(name->word);
}

typedef enum {
    MACRO_TYPE_PREFIX_INVALID, MACRO_TYPE_PREFIX_UNMARKED_CALL, MACRO_TYPE_PREFIX_MODIFIER, MACRO_TYPE_PREFIX_MARKER, MACRO_TYPE_PREFIX_TYPE,
    MACRO_TYPE_PREFIX_KNOWN_TYPE, MACRO_TYPE_PREFIX_BALANCED_TYPE, MACRO_TYPE_PREFIX_TAGGED_TYPE,
} MacroTypePrefix;

typedef struct {
    bool marker, known_type, tag, body, started;
} MacroTypeState;

typedef enum { MACRO_TYPE_CONTINUE, MACRO_TYPE_ACCEPT, MACRO_TYPE_REJECT } MacroTypeResult;

static MacroTypePrefix function_macro_type_prefix_item(TSLexer *lexer, const MacroName *name, const char *const *reserved_words, unsigned reserved_count, const MacroTypeState *state, const MacroAttributeSymbols *symbols);
static MacroTypePrefix function_macro_known_type_item(TSLexer *lexer, const MacroName *name, const PragmaTrivia *trivia);
static MacroTypePrefix function_macro_macro_type_item(TSLexer *lexer, const MacroTypeState *state, const PragmaTrivia *trivia);

static MacroTypeResult function_macro_type_transition(MacroTypeState *state, MacroTypePrefix kind);
static MacroTypeResult function_macro_type_group(TSLexer *lexer, MacroTypeState *state, const PragmaTrivia *trivia);
static MacroTypeResult function_macro_type_word(TSLexer *lexer, bool consumed_backslash, const MacroAttributeSymbols *symbols,
    const char *const *reserved_words, unsigned reserved_count, MacroTypeState *state);

static bool function_macro_prove_braced_type(TSLexer *lexer, bool consumed_backslash, const MacroAttributeSymbols *symbols,
    const char *const *reserved_words, unsigned reserved_count, MacroProofMemo *memo);
static unsigned function_macro_type_trivia(TSLexer *lexer, const MacroTypeState *state, const PragmaTrivia *trivia, MacroProofMemo *memo);

static inline bool scan_braced_macro_type_start_from(TSLexer *lexer, bool consumed_backslash, const MacroAttributeSymbols *symbols, const char *const *reserved_words, unsigned reserved_count) {
    MacroProofMemo *memo = symbols->proof_memo;
    if (!macro_proof_begin(memo, reserved_words, reserved_count, &symbols->trivia)) memo = NULL;
    bool accepted = function_macro_prove_braced_type(lexer, consumed_backslash, symbols, reserved_words, reserved_count, memo);
    macro_proof_finish(memo, accepted);
    return accepted;
}

static inline bool scan_braced_macro_type_start(TSLexer *lexer, const MacroAttributeSymbols *symbols, const char *const *reserved_words, unsigned reserved_count) {
    return scan_braced_macro_type_start_from(lexer, false, symbols, reserved_words, reserved_count);
}

static bool function_macro_prove_braced_type(TSLexer *lexer, bool consumed_backslash, const MacroAttributeSymbols *symbols,
    const char *const *reserved_words, unsigned reserved_count, MacroProofMemo *memo) {
    const PragmaTrivia *trivia = &symbols->trivia;
    MacroTypeState state = {0};
    for (;;) {
        unsigned cached = consumed_backslash ? 0 : function_macro_type_trivia(lexer, &state, trivia, memo);
        if (cached) return cached == 2;
        bool escaped = consumed_backslash;
        consumed_backslash = false;
        MacroTypeResult result = !escaped && (lexer->lookahead == '[' || lexer->lookahead == '{')
            ? function_macro_type_group(lexer, &state, trivia)
            : function_macro_type_word(lexer, escaped, symbols, reserved_words, reserved_count, &state);
        if (result != MACRO_TYPE_CONTINUE) return result == MACRO_TYPE_ACCEPT;
    }
}

static unsigned function_macro_type_trivia(TSLexer *lexer, const MacroTypeState *state, const PragmaTrivia *trivia, MacroProofMemo *memo) {
    uint8_t key = state->marker | (state->known_type << 1) | (state->tag << 2) | (state->body << 3);
    for (;;) {
        while (pragma_space(lexer->lookahead)) lexer->advance(lexer, !state->started);
        unsigned cached = state->started ? macro_proof_step(memo, lexer, key) : 0;
        if (cached || !scan_pragma_empty(lexer, trivia)) return cached;
    }
}

static MacroTypeResult function_macro_type_group(TSLexer *lexer, MacroTypeState *state, const PragmaTrivia *trivia) {
    if (lexer->lookahead == '[') {
        if (!state->started) lexer->mark_end(lexer);
        state->started = true;
        return function_macro_bracket_attribute(lexer, trivia) && scan_pragma_spacing_with(lexer, trivia) ? MACRO_TYPE_CONTINUE : MACRO_TYPE_REJECT;
    }
    if (!state->body || !function_macro_modifier_balanced(lexer, '{', '}', trivia)) return MACRO_TYPE_REJECT;
    state->body = state->tag = false;
    return MACRO_TYPE_CONTINUE;
}

static MacroTypeResult function_macro_type_word(TSLexer *lexer, bool consumed_backslash, const MacroAttributeSymbols *symbols,
    const char *const *reserved_words, unsigned reserved_count, MacroTypeState *state) {
    bool try_trailing = !state->started && symbols->allow_trailing_name;
    TSLexerCheckpoint name_end;
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    MacroName name = {.word = word, .capacity = sizeof(word) - 1, .ascii = true, .lookahead_only = !try_trailing, .preserve_end = state->started || consumed_backslash};
    if (!function_macro_name_checkpoint(lexer, &name, consumed_backslash, try_trailing ? &name_end : NULL)) return MACRO_TYPE_REJECT;
    if (!state->started) {
        bool handled;
        bool accepted = function_macro_first_word(lexer, &name, symbols, &handled);
        if (handled) return accepted ? MACRO_TYPE_ACCEPT : MACRO_TYPE_REJECT;
    }
    MacroTypePrefix kind = function_macro_type_prefix_item(lexer, &name, reserved_words, reserved_count, state, symbols);
    state->started = true;
    if (try_trailing && kind == MACRO_TYPE_PREFIX_UNMARKED_CALL &&
        function_macro_trailing_name(lexer, &name, symbols)) {
        lexer->mark_end_at(lexer, &name_end);
        lexer->result_symbol = symbols->trailing_name;
        return MACRO_TYPE_ACCEPT;
    }
    return function_macro_type_transition(state, kind);
}

static MacroTypeResult function_macro_type_transition(MacroTypeState *state, MacroTypePrefix kind) {
    switch (kind) {
        case MACRO_TYPE_PREFIX_UNMARKED_CALL:
        case MACRO_TYPE_PREFIX_INVALID:
            return MACRO_TYPE_REJECT;
        case MACRO_TYPE_PREFIX_TYPE:
            return state->marker ? MACRO_TYPE_ACCEPT : MACRO_TYPE_REJECT;
        case MACRO_TYPE_PREFIX_MODIFIER:
            return MACRO_TYPE_CONTINUE;
        case MACRO_TYPE_PREFIX_MARKER:
            if (state->known_type && !state->tag) return MACRO_TYPE_REJECT;
            state->marker |= !state->known_type;
            state->body = state->tag;
            state->tag = false;
            return MACRO_TYPE_CONTINUE;
        case MACRO_TYPE_PREFIX_KNOWN_TYPE:
        case MACRO_TYPE_PREFIX_BALANCED_TYPE:
        case MACRO_TYPE_PREFIX_TAGGED_TYPE:
            if (!state->marker || (state->known_type && kind == MACRO_TYPE_PREFIX_BALANCED_TYPE)) return MACRO_TYPE_REJECT;
            state->known_type = true;
            state->tag = state->body = kind == MACRO_TYPE_PREFIX_TAGGED_TYPE;
            return MACRO_TYPE_CONTINUE;
    }
    return MACRO_TYPE_REJECT;
}

// code-gauge-allow functionCognitiveComplexity -- Keyword, modifier, and group alternatives classify one consumed type-prefix word.
static MacroTypePrefix function_macro_type_prefix_item(TSLexer *lexer, const MacroName *name, const char *const *reserved_words, unsigned reserved_count, const MacroTypeState *state, const MacroAttributeSymbols *symbols) {
    const PragmaTrivia *trivia = &symbols->trivia;
    if (name->ascii && strcmp(name->word, pragma_word) == 0) {
        return scan_pragma_suffix_end_with(lexer, false, trivia) && scan_pragma_spacing_with(lexer, trivia)
            ? MACRO_TYPE_PREFIX_MODIFIER : MACRO_TYPE_PREFIX_INVALID;
    }
    if (!scan_pragma_spacing_with(lexer, trivia)) return MACRO_TYPE_PREFIX_INVALID;
    if (!state->marker && lexer->lookahead == '(' && function_macro_unmarked_call(name, !state->started && symbols->allow_trailing_name)) {
        return MACRO_TYPE_PREFIX_UNMARKED_CALL;
    }
    if (function_macro_type_modifier_word(name)) {
        return lexer->lookahead == '(' && function_macro_modifier_balanced(lexer, '(', ')', trivia) && scan_pragma_spacing_with(lexer, trivia)
            ? MACRO_TYPE_PREFIX_MODIFIER : MACRO_TYPE_PREFIX_INVALID;
    }
    // Before a marker, function_macro_type_transition rejects every type, so its parentheses need not be scanned.
    if (name->ascii && function_macro_type_keyword(name->word)) {
        return state->marker ? function_macro_known_type_item(lexer, name, trivia) : MACRO_TYPE_PREFIX_INVALID;
    }
    if (name->ascii && function_macro_word_in(name->word, function_macro_type_prefix_modifiers,
        sizeof(function_macro_type_prefix_modifiers) / sizeof(function_macro_type_prefix_modifiers[0]))) return MACRO_TYPE_PREFIX_MODIFIER;
    if (function_macro_type_prefix_keyword(name, reserved_words, reserved_count)) return MACRO_TYPE_PREFIX_INVALID;
    if (lexer->lookahead == '(') {
        return state->marker ? function_macro_macro_type_item(lexer, state, trivia) : MACRO_TYPE_PREFIX_INVALID;
    }
    return MACRO_TYPE_PREFIX_MARKER;
}

static MacroTypePrefix function_macro_known_type_item(TSLexer *lexer, const MacroName *name, const PragmaTrivia *trivia) {
    if (lexer->lookahead == '(' && (!function_macro_modifier_balanced(lexer, '(', ')', trivia) || !scan_pragma_spacing_with(lexer, trivia))) return MACRO_TYPE_PREFIX_INVALID;
    if (function_macro_word_in(name->word, function_macro_tagged_type_keywords,
        sizeof(function_macro_tagged_type_keywords) / sizeof(*function_macro_tagged_type_keywords))) return MACRO_TYPE_PREFIX_TAGGED_TYPE;
    return MACRO_TYPE_PREFIX_KNOWN_TYPE;
}

static MacroTypePrefix function_macro_macro_type_item(TSLexer *lexer, const MacroTypeState *state, const PragmaTrivia *trivia) {
    MacroGroup group = function_macro_group_prefix(lexer, '(', ')', NULL, NULL, !state->known_type, trivia);
    if (group == MACRO_GROUP_BRACED) return MACRO_TYPE_PREFIX_TYPE;
    if (group == MACRO_GROUP_BALANCED && scan_pragma_spacing_with(lexer, trivia)) return MACRO_TYPE_PREFIX_BALANCED_TYPE;
    return MACRO_TYPE_PREFIX_INVALID;
}

static bool function_macro_object_suffix(TSLexer *lexer, uint32_t opening, unsigned depth, const MacroAttributeSymbols *symbols, bool initializer);
static bool function_macro_literal_prefix(TSLexer *lexer);
static bool function_macro_encoded_literal(TSLexer *lexer);

static bool function_macro_unmarked_call(const MacroName *name, bool try_trailing) {
    if (!name->ascii) return true;
    return try_trailing ? !function_macro_reserved_suffix(name->word) : !function_macro_trailing_keyword(name->word);
}

static bool function_macro_suffix_from_open(TSLexer *lexer, const MacroAttributeSymbols *symbols, bool initializer) {
    uint32_t opening = macro_proof_byte(lexer);
    lexer->advance(lexer, false);
    return function_macro_object_suffix(lexer, opening, 1, symbols, initializer);
}

static bool function_macro_trailing_name(TSLexer *lexer, const MacroName *name, const MacroAttributeSymbols *symbols) {
    if (name->ascii && function_macro_reserved_suffix(name->word)) return false;
    if (!name->ascii || !function_macro_trailing_keyword(name->word)) return function_macro_trailing_argument_prefix(lexer, symbols);
    return function_macro_suffix_from_open(lexer, symbols, false);
}

static bool function_macro_reserved_suffix(const char *word) {
    static const char *const assembler[] = {"__asm", "__asm__", "asm"};
    return strcmp(word, pragma_word) == 0 || function_macro_gnu_attribute(word) ||
        function_macro_word_in(word, assembler, sizeof(assembler) / sizeof(assembler[0]));
}

static bool function_macro_gnu_attribute(const char *word) {
    return strcmp(word, "__attribute__") == 0 || strcmp(word, "__attribute") == 0;
}

static bool function_macro_trailing_argument_prefix(TSLexer *lexer, const MacroAttributeSymbols *symbols) {
    uint32_t opening = macro_proof_byte(lexer);
    unsigned depth = 0;
    do {
        depth++;
        lexer->advance(lexer, false);
        bool escaped = false;
        if (!function_macro_tail_spacing(lexer, &escaped, &symbols->trivia)) return false;
        if (escaped) return function_macro_object_suffix(lexer, opening, depth, symbols, false);
    } while (lexer->lookahead == '(');
    return function_macro_literal_prefix(lexer) || function_macro_object_suffix(lexer, opening, depth, symbols, false);
}

static bool function_macro_literal_prefix(TSLexer *lexer) {
    int32_t first = lexer->lookahead;
    if (first == '.') {
        lexer->advance(lexer, false);
        if (!scan_preproc_splices(lexer)) return false;
        first = lexer->lookahead;
        return first >= '0' && first <= '9';
    }
    if (first == 'R' || first == 'L' || first == 'u' || first == 'U') return function_macro_encoded_literal(lexer);
    return first == ',' || first == '"' || first == '\'' || (first >= '0' && first <= '9');
}

static bool function_macro_encoded_literal(TSLexer *lexer) {
    int32_t first = lexer->lookahead;
    GnuRawStringPrefix prefix = {0};
    while (preproc_word(lexer->lookahead, true) && prefix.length < sizeof(prefix.value)) {
        gnu_raw_string_prefix_character(&prefix, lexer->lookahead);
        lexer->advance(lexer, false);
        if (!scan_preproc_splices(lexer)) return false;
    }
    if (lexer->lookahead != '"' && lexer->lookahead != '\'') return false;
    if ((prefix.length == 1 && first != 'R') || (prefix.length == 2 && strcmp(prefix.value, "u8") == 0)) return true;
    return lexer->lookahead == '"' && gnu_raw_string_prefix(&prefix);
}

#include "objectSuffix.h"

static MacroTypeResult function_macro_read_inferred_word(TSLexer *lexer, const MacroAttributeSymbols *symbols, bool *escaped, bool *object, unsigned depth);
static MacroTypeResult function_macro_inferred_item(TSLexer *lexer, int32_t kind, const MacroAttributeSymbols *symbols, bool escaped, bool *object, unsigned depth);
static MacroTypeResult function_macro_inferred_step(TSLexer *lexer, const MacroAttributeSymbols *symbols, bool *escaped, bool *object, unsigned *depth);

static bool function_macro_inferred_prefix(TSLexer *lexer, const MacroAttributeSymbols *symbols) {
    bool object = false, escaped = false;
    unsigned depth = 0;
    if (!function_macro_tail_spacing(lexer, &escaped, &symbols->trivia)) return false;
    if (!escaped && lexer->lookahead == '(' && symbols->allow_trailing_name) return false;
    do {
        if (!escaped && lexer->lookahead == '[') return attribute_prefix_matches(lexer, depth, object ? PREFIX_AFTER_NAME : PREFIX_BEFORE_NAME, macro_proof_byte(lexer), symbols);
        MacroTypeResult result = function_macro_inferred_step(lexer, symbols, &escaped, &object, &depth);
        if (result != MACRO_TYPE_CONTINUE) return result == MACRO_TYPE_ACCEPT;
    } while (function_macro_tail_spacing(lexer, &escaped, &symbols->trivia));
    return false;
}

static MacroTypeResult function_macro_inferred_step(TSLexer *lexer, const MacroAttributeSymbols *symbols, bool *escaped, bool *object, unsigned *depth) {
    if (!*escaped && lexer->lookahead == '(') {
        if (*object) return MACRO_TYPE_REJECT;
        (*depth)++;
    } else if (!*escaped && lexer->lookahead == ')') {
        if (!*object || !*depth) return MACRO_TYPE_REJECT;
        (*depth)--;
    } else {
        return function_macro_read_inferred_word(lexer, symbols, escaped, object, *depth);
    }
    lexer->advance(lexer, false);
    return MACRO_TYPE_CONTINUE;
}

static MacroTypeResult function_macro_read_inferred_word(TSLexer *lexer, const MacroAttributeSymbols *symbols, bool *escaped, bool *object, unsigned depth) {
    uint32_t byte = macro_proof_byte(lexer);
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    MacroName name = {.word = word, .capacity = sizeof(word) - 1, .ascii = true};
    if (!function_macro_object_word(lexer, &name, *escaped)) return MACRO_TYPE_REJECT;
    *escaped = false;
    if (!function_macro_tail_spacing(lexer, escaped, &symbols->trivia)) return MACRO_TYPE_REJECT;
    int32_t kind = attribute_prefix_name_kind(&name);
    if (kind == PREFIX_TYPEDEF_NAME && (*escaped || lexer->lookahead != '('))
        return attribute_prefix_matches(lexer, depth, PREFIX_AFTER_TYPEDEF, byte, symbols) ? MACRO_TYPE_ACCEPT : MACRO_TYPE_REJECT;
    return function_macro_inferred_item(lexer, kind, symbols, *escaped, object, depth);
}

static MacroTypeResult function_macro_inferred_item(TSLexer *lexer, int32_t kind, const MacroAttributeSymbols *symbols, bool escaped, bool *object, unsigned depth) {
    if (escaped || lexer->lookahead != '(') {
        if (kind == PREFIX_TYPE) return MACRO_TYPE_REJECT;
        *object = kind == PREFIX_NAME;
        return MACRO_TYPE_CONTINUE;
    }
    if (kind == PREFIX_PRAGMA)
        return function_macro_modifier_balanced(lexer, '(', ')', &symbols->trivia) ? MACRO_TYPE_CONTINUE : MACRO_TYPE_REJECT;
    if (!*object && attribute_prefix_group_modifier(kind))
        return attribute_prefix_matches(lexer, depth, PREFIX_BEFORE_NAME, macro_proof_byte(lexer), symbols) ? MACRO_TYPE_ACCEPT : MACRO_TYPE_REJECT;
    if (!*object && kind == PREFIX_QUALIFIER) return MACRO_TYPE_CONTINUE;
    return *object && !depth && function_macro_suffix_from_open(lexer, symbols, true) ? MACRO_TYPE_ACCEPT : MACRO_TYPE_REJECT;
}

static bool function_macro_object_prefix(TSLexer *lexer, const MacroAttributeSymbols *symbols) {
    const PragmaTrivia *trivia = &symbols->trivia;
    bool escaped = false;
    if (!function_macro_tail_spacing(lexer, &escaped, trivia)) return false;
    while (!escaped && lexer->lookahead == '*') {
        lexer->advance(lexer, false);
        if (!function_macro_tail_spacing(lexer, &escaped, trivia)) return false;
    }
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    MacroName name = {.word = word, .capacity = sizeof(word) - 1, .ascii = true};
    if (!function_macro_object_word(lexer, &name, escaped) ||
        (name.ascii && (function_macro_object_prefix_keyword(word) || strcmp(word, pragma_word) == 0))) return false;
    escaped = false;
    if (!function_macro_tail_spacing(lexer, &escaped, trivia)) return false;
    name = (MacroName){.word = word, .capacity = sizeof(word) - 1, .ascii = true};
    if (!function_macro_object_word(lexer, &name, escaped)) return false;
    return scan_pragma_spacing_with(lexer, trivia) && lexer->lookahead == '(' && function_macro_trailing_name(lexer, &name, symbols);
}

static bool function_macro_object_word(TSLexer *lexer, MacroName *name, bool escaped) {
    memset(name->word, 0, name->capacity + 1);
    if (escaped) {
        name->ascii = false;
        if (!scan_macro_name_ucn(lexer)) return false;
    }
    bool continuation = escaped;
    for (;;) {
        MacroNameCharacter c = scan_macro_name_character(lexer, continuation, name);
        if (c == MACRO_NAME_END) return continuation;
        if (c == MACRO_NAME_SPLICE) continue;
        if (c != MACRO_NAME_CHARACTER) return false;
        continuation = true;
    }
}

static bool function_macro_type_keyword(const char *word) {
    return function_macro_word_in(word, function_macro_type_keywords, sizeof(function_macro_type_keywords) / sizeof(*function_macro_type_keywords));
}

static bool function_macro_scalar_type_keyword(const char *word) {
    return function_macro_word_in(word, function_macro_scalar_type_keywords,
        sizeof(function_macro_scalar_type_keywords) / sizeof(function_macro_scalar_type_keywords[0]));
}

// Conservative lookahead: rules out `#` directives, `_Pragma`, and scalar-typed object declarations from
// `lexer->lookahead` and buffered ASCII units without moving the lexer cursor.
static PeekExtrasKind peek_extras_kind(const TSLexer *lexer, bool allow_directive, bool allow_object, bool allow_pragma) {
    int32_t look = lexer->lookahead;
    if (look > 0 && look < 0x80 && !peek_ascii_space((uint16_t)look) && look != '\\') {
        PeekExtrasKind direct = peek_extras_first((uint16_t)look, allow_directive, allow_object, allow_pragma);
        if (direct != PEEK_EXTRAS_UNKNOWN) return direct;
    }
    PeekUnitsView view = {0};
    view.units = lexer->peek_units(lexer, &view.count, &view.size);
    if (!view.count) return PEEK_EXTRAS_UNKNOWN;
    uint32_t i = 0;
    while (i < view.count && peek_ascii_space(peek_unit_at(view.units, view.size, i))) i++;
    if (i >= view.count) return PEEK_EXTRAS_UNKNOWN;
    uint16_t first = peek_unit_at(view.units, view.size, i);
    if (first >= 0x80 || first == '\\') return PEEK_EXTRAS_UNKNOWN;
    PeekExtrasKind direct = peek_extras_first(first, allow_directive, allow_object, allow_pragma);
    if (direct != PEEK_EXTRAS_UNKNOWN) return direct;
    return peek_extras_word(view, i, allow_object, allow_pragma);
}

static PeekExtrasKind peek_extras_first(uint16_t first, bool allow_directive, bool allow_object, bool allow_pragma) {
    if (first == '#') return allow_directive ? PEEK_EXTRAS_DIRECTIVE : PEEK_EXTRAS_NONE;
    bool pragma_possible = allow_pragma && first == '_';
    bool object_possible = allow_object && peek_object_starter(first);
    return object_possible || pragma_possible ? PEEK_EXTRAS_UNKNOWN : PEEK_EXTRAS_NONE;
}

enum { PEEK_EXTRAS_WORD_CAPACITY = FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1 > sizeof pragma_word ?
    FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1 : sizeof pragma_word };

static PeekExtrasKind peek_extras_word(PeekUnitsView view, uint32_t i, bool allow_object, bool allow_pragma) {
    char word[PEEK_EXTRAS_WORD_CAPACITY] = {0};
    unsigned length = 0;
    while (i < view.count) {
        uint16_t c = peek_unit_at(view.units, view.size, i);
        if (c >= 0x80 || c == '\\') return PEEK_EXTRAS_UNKNOWN;
        if (!peek_ascii_ident(c, true)) break;
        if (length < sizeof word - 1) word[length++] = (char)c;
        else length = sizeof word;
        i++;
    }
    if (i >= view.count) return PEEK_EXTRAS_UNKNOWN;
    if (allow_pragma && length == sizeof pragma_word - 1 && strcmp(word, pragma_word) == 0) return PEEK_EXTRAS_DECLARATION;
    if (!allow_object || length >= sizeof word || !function_macro_scalar_type_keyword(word)) return PEEK_EXTRAS_NONE;
    return peek_object_declarator_units(view, i) ? PEEK_EXTRAS_DECLARATION : PEEK_EXTRAS_NONE;
}

static bool peek_object_declarator_units(PeekUnitsView view, uint32_t i) {
    while (i < view.count && (peek_ascii_space(peek_unit_at(view.units, view.size, i)) || peek_unit_at(view.units, view.size, i) == '*')) i++;
    if (i >= view.count) return true;
    uint16_t decl = peek_unit_at(view.units, view.size, i);
    if (decl >= 0x80 || decl == '\\' || decl == '/' || decl == '#') return true;
    if (!peek_ascii_ident(decl, false)) return false;
    bool non_plain = false;
    i = peek_skip_ident(view, i + 1, &non_plain);
    if (non_plain) return true;
    while (i < view.count && peek_ascii_space(peek_unit_at(view.units, view.size, i))) i++;
    if (i >= view.count) return true;
    uint16_t after = peek_unit_at(view.units, view.size, i);
    return after >= 0x80 || after == '\\' || after == '/' || after == '#' || peek_ascii_ident(after, false);
}

static uint32_t peek_skip_ident(PeekUnitsView view, uint32_t i, bool *non_plain) {
    for (; i < view.count; i++) {
        uint16_t c = peek_unit_at(view.units, view.size, i);
        if (c >= 0x80 || c == '\\') {
            *non_plain = true;
            return i;
        }
        if (!peek_ascii_ident(c, true)) break;
    }
    return i;
}

static inline bool peek_object_starter(uint16_t c) {
    unsigned low = 0, high = sizeof(function_macro_scalar_type_keywords) / sizeof(*function_macro_scalar_type_keywords);
    if (c >= 128) return false;
    while (low < high) {
        unsigned mid = low + (high - low) / 2;
        unsigned first = (unsigned char)function_macro_scalar_type_keywords[mid][0];
        if (first == c) return true;
        if (first < c) low = mid + 1;
        else high = mid;
    }
    return false;
}

static inline uint16_t peek_unit_at(const char *units, uint32_t size, uint32_t index) {
    uint16_t c = (uint8_t)units[index * size];
    if (size == 2) memcpy(&c, units + index * size, sizeof c);
    return c;
}

static inline bool peek_ascii_space(uint16_t c) {
    return c == ' ' || (uint32_t)(c - '\t') < 5;
}

static inline bool peek_ascii_ident(uint16_t c, bool continuation) {
    return c < 0x80 && ((preproc_identifier_continue_ascii[c / 64] >> (c % 64)) & 1) &&
        (continuation || c < '0' || c > '9');
}

static bool function_macro_object_prefix_keyword(const char *word) {
    return function_macro_word_in(word, function_macro_object_prefix_keywords,
        sizeof(function_macro_object_prefix_keywords) / sizeof(function_macro_object_prefix_keywords[0]));
}

static bool function_macro_trailing_keyword(const char *word) {
    return strcmp(word, pragma_word) == 0 || function_macro_word_in(word, function_macro_group_modifiers,
        sizeof(function_macro_group_modifiers) / sizeof(function_macro_group_modifiers[0]));
}

static bool function_macro_balanced(TSLexer *lexer, int32_t open, int32_t close, bool *literal, bool *unterminated_raw, const PragmaTrivia *trivia) {
    return function_macro_group_prefix(lexer, open, close, literal, unterminated_raw, false, trivia) == MACRO_GROUP_BALANCED;
}

static bool function_macro_modifier_balanced(TSLexer *lexer, int32_t open, int32_t close, const PragmaTrivia *trivia) {
    lexer->advance(lexer, false);
    return function_macro_group_contents(lexer, open, close, NULL, NULL, false, true, trivia) == MACRO_GROUP_BALANCED;
}

// code-gauge-allow functionParameterCount -- One group proof uses its delimiter pair, optional outputs, grammar mode, and trivia context.
static MacroGroup function_macro_group_prefix(TSLexer *lexer, int32_t open, int32_t close, bool *literal, bool *unterminated_raw, bool type_argument, const PragmaTrivia *trivia) {
    lexer->advance(lexer, false);
    if (type_argument && (!scan_pragma_spacing_with(lexer, trivia) || (!preproc_word(lexer->lookahead, false) && lexer->lookahead != '\\'))) {
        return MACRO_GROUP_INVALID;
    }
    return function_macro_group_contents(lexer, open, close, literal, unterminated_raw, type_argument, false, trivia);
}

// code-gauge-allow functionCognitiveComplexity -- Trivia and delimiter alternatives update the same nesting and argument-word state.
// code-gauge-allow functionParameterCount -- The shared group lexer uses its delimiter pair, optional outputs, two grammar modes, and trivia context.
static MacroGroup function_macro_group_contents(TSLexer *lexer, int32_t open, int32_t close, bool *literal, bool *unterminated_raw, bool type_argument, bool modifier, const PragmaTrivia *trivia) {
    unsigned depth = 1;
    unsigned nested = 0;
    unsigned braces = open == '{';
    MacroArgumentWord word = {0};
    while (depth) {
        if (scan_pragma_empty(lexer, trivia)) {
            word = (MacroArgumentWord){0};
            continue;
        }
        if (pragma_eof(lexer)) return MACRO_GROUP_INVALID;
        int32_t c = lexer->lookahead;
        if (c == '{' && !modifier) return MACRO_GROUP_BRACED;
        if (function_macro_group_separator(c, depth, nested, type_argument, braces)) return MACRO_GROUP_INVALID;
        function_macro_note_literal(literal, depth, nested, &word, c);
        MacroArgumentToken token = function_macro_argument_token(lexer, &word, unterminated_raw);
        if (token == MACRO_ARGUMENT_INVALID) return MACRO_GROUP_INVALID;
        if (token == MACRO_ARGUMENT_CONSUMED) continue;
        function_macro_argument_word(&word, c);
        if (!function_macro_group(c, open, close, &depth, &nested, &braces)) return MACRO_GROUP_INVALID;
        lexer->advance(lexer, false);
    }
    return nested == 0 ? MACRO_GROUP_BALANCED : MACRO_GROUP_INVALID;
}

static bool function_macro_group_separator(int32_t c, unsigned depth, unsigned nested, bool type_argument, unsigned braces) {
    return ((c == ';' || c == '#') && !braces) || (type_argument && c == ',' && depth == 1 && !nested);
}

static bool function_macro_type_prefix_keyword(const MacroName *name, const char *const *reserved_words, unsigned reserved_count) {
    if (!name->ascii) return false;
    if (function_macro_keyword(name->word)) return true;
    for (unsigned i = 0; i < reserved_count; i++) {
        if (strcmp(name->word, reserved_words[i]) == 0) return true;
    }
    return false;
}

static bool function_macro_group(int32_t c, int32_t open, int32_t close, unsigned *depth, unsigned *nested, unsigned *braces) {
    if (c == '{') (*braces)++;
    else if (c == '}' && *braces) (*braces)--;
    if (c == open) (*depth)++;
    else if (c == close) (*depth)--;
    else if (c > 0 && c < 128 && strchr("([{", c)) (*nested)++;
    else if (c > 0 && c < 128 && strchr(")]}", c)) {
        if (!*nested) return false;
        (*nested)--;
    }
    return true;
}

static void function_macro_note_literal(bool *literal, unsigned depth, unsigned nested, const MacroArgumentWord *word, int32_t c) {
    if (!literal || depth != 1 || nested) return;
    if (c == '"' || (c == '\'' && !word->number) || (c >= '0' && c <= '9' && !word->identifier)) *literal = true;
}

// code-gauge-allow functionCognitiveComplexity -- Words, groups, and punctuators advance the same declaration-tail state.
static bool function_macro_declaration_continues(TSLexer *lexer, bool post_type, bool allow_braced, const PragmaTrivia *trivia) {
    MacroPrototypeTail tail = {.post_type = post_type, .explicit_type = post_type};
    for (;;) {
        bool escaped = false;
        if (!function_macro_tail_spacing(lexer, &escaped, trivia) || pragma_eof(lexer)) return false;
        int32_t c = lexer->lookahead;
        if (escaped || preproc_word(c, false)) {
            if (!function_macro_tail_word(lexer, escaped, &tail)) return false;
        } else if (c == ';') {
            return tail.declarator_group && tail.explicit_type;
        } else if (c <= 127 && strchr("{}#)]", c)) {
            return false;
        } else if (c == '(' || c == '[') {
            MacroGroup group = function_macro_tail_group(lexer, c, &tail, trivia);
            if (group != MACRO_GROUP_BALANCED) return tail.unterminated_raw || (allow_braced && group == MACRO_GROUP_BRACED);
        } else if (c == '"' || c == '\'') {
            if (!function_macro_argument_quote(lexer, c, false, NULL)) return false;
        } else if (!function_macro_tail_punctuator(lexer, c, &tail)) {
            return false;
        }
    }
}

static bool function_macro_tail_punctuator(TSLexer *lexer, int32_t c, MacroPrototypeTail *tail) {
    if (c == '*' && tail->post_type && tail->declarator_name && !tail->declarator_group) return false;
    lexer->advance(lexer, false);
    tail->modifier = false;
    return true;
}

static MacroGroup function_macro_tail_group(TSLexer *lexer, int32_t c, MacroPrototypeTail *tail, const PragmaTrivia *trivia) {
    bool literal = false;
    MacroGroup group = function_macro_group_prefix(lexer, c, c == '(' ? ')' : ']', &literal, &tail->unterminated_raw, false, trivia);
    if (group != MACRO_GROUP_BALANCED) return group;
    if (c == '(' && !tail->modifier) {
        if (literal && tail->post_type && !tail->declarator_group) tail->declarator_name = false;
        else tail->declarator_group = true;
    }
    tail->modifier = false;
    return MACRO_GROUP_BALANCED;
}

static bool function_macro_tail_spacing(TSLexer *lexer, bool *escaped, const PragmaTrivia *trivia) {
    bool separated;
    return function_macro_skip_trivia(lexer, escaped, trivia, &separated);
}

static bool function_macro_skip_trivia(TSLexer *lexer, bool *escaped, const PragmaTrivia *trivia, bool *separated) {
    *separated = false;
    for (;;) {
        if (scan_pragma_empty(lexer, trivia)) {
            *separated = true;
            continue;
        }
        int32_t c = lexer->lookahead;
        if (pragma_space(c)) {
            *separated = true;
            lexer->advance(lexer, false);
        } else if (c == '\\') {
            lexer->advance(lexer, false);
            if (scan_preproc_newline(lexer, false)) continue;
            *escaped = true;
            return true;
        } else if (c == '/') {
            *separated = true;
            if (!function_macro_argument_slash(lexer, false)) return false;
        } else {
            return true;
        }
    }
}

static bool function_macro_tail_word(TSLexer *lexer, bool escaped, MacroPrototypeTail *tail) {
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    MacroName name = {.word = word, .capacity = sizeof(word) - 1, .ascii = !escaped};
    if (!function_macro_object_word(lexer, &name, escaped)) return false;
    bool pragma = name.ascii && strcmp(word, pragma_word) == 0;
    bool keyword = name.ascii && function_macro_keyword(word);
    if (tail->post_type && !tail->declarator_group && !keyword && !pragma) {
        if (tail->declarator_name) return false;
        tail->declarator_name = true;
    }
    tail->explicit_type |= name.ascii && function_macro_word_in(word, function_macro_type_keywords,
        sizeof(function_macro_type_keywords) / sizeof(function_macro_type_keywords[0]));
    tail->modifier = pragma || (name.ascii && function_macro_word_in(word, function_macro_group_modifiers,
        sizeof(function_macro_group_modifiers) / sizeof(function_macro_group_modifiers[0])));
    return !tail->post_type || !keyword ||
        function_macro_tail_modifier(word, !tail->declarator_name && !tail->declarator_group);
}

static bool function_macro_tail_modifier(const char *word, bool before_declarator) {
    if (before_declarator) {
        return function_macro_word_in(word, function_macro_type_prefix_modifiers,
            sizeof(function_macro_type_prefix_modifiers) / sizeof(function_macro_type_prefix_modifiers[0]));
    }
    return function_macro_word_in(word, function_macro_declaration_modifiers,
        sizeof(function_macro_declaration_modifiers) / sizeof(function_macro_declaration_modifiers[0]));
}

static bool function_macro_argument_escape(TSLexer *lexer, MacroArgumentWord *word) {
    lexer->advance(lexer, false);
    if (scan_preproc_newline(lexer, false)) return true;
    gnu_raw_string_prefix_invalidate(&word->raw_prefix);
    if (!scan_preproc_ucn(lexer, &word->number)) return false;
    word->identifier = !word->number;
    return true;
}

static MacroArgumentToken function_macro_argument_token(TSLexer *lexer, MacroArgumentWord *word, bool *unterminated_raw) {
    int32_t c = lexer->lookahead;
    if (pragma_space(c)) {
        lexer->advance(lexer, false);
        *word = (MacroArgumentWord){0};
    } else if (c == '/') {
        if (!function_macro_argument_slash(lexer, true)) return MACRO_ARGUMENT_INVALID;
        *word = (MacroArgumentWord){0};
    } else if (c == '\\') {
        if (!function_macro_argument_escape(lexer, word)) return MACRO_ARGUMENT_INVALID;
    } else if (c == '"' || (c == '\'' && !word->number)) {
        if (!function_macro_argument_quote(lexer, c,
            c == '"' && gnu_raw_string_prefix(&word->raw_prefix), unterminated_raw)) return MACRO_ARGUMENT_INVALID;
        *word = (MacroArgumentWord){0};
    } else {
        return MACRO_ARGUMENT_PLAIN;
    }
    return MACRO_ARGUMENT_CONSUMED;
}

// code-gauge-allow functionCognitiveComplexity -- Raw and escaped quote scanning share delimiter, newline, and splice termination.
static bool function_macro_argument_quote(TSLexer *lexer, int32_t quote, bool raw, bool *unterminated_raw) {
    lexer->advance(lexer, false);
    if (raw) {
        bool terminated = scan_gnu_raw_string_end(lexer);
        if (!terminated && unterminated_raw) *unterminated_raw = pragma_eof(lexer);
        return terminated;
    }
    while (!pragma_eof(lexer)) {
        int32_t c = lexer->lookahead;
        lexer->advance(lexer, false);
        if (c == quote) return true;
        if (c == '\n' || c == '\r') return false;
        if (c != '\\') continue;
        if (scan_preproc_newline(lexer, false)) continue;
        if (!scan_preproc_splices(lexer)) continue;
        if (pragma_eof(lexer)) return false;
        lexer->advance(lexer, false);
    }
    return false;
}

static bool function_macro_argument_slash(TSLexer *lexer, bool allow_division) {
    lexer->advance(lexer, false);
    if (!scan_preproc_splices(lexer)) return allow_division;
    if (lexer->lookahead == '/') return scan_preproc_line_comment(lexer);
    if (lexer->lookahead == '*') return scan_preproc_block_comment(lexer);
    return allow_division;
}

// code-gauge-allow functionCognitiveComplexity -- Identifier, pp-number, and GNU raw-string prefix transitions share token-character state.
static void function_macro_argument_word(MacroArgumentWord *word, int32_t c) {
    bool member = preproc_word(c, word->identifier || word->number);
    bool digit = c >= '0' && c <= '9';
    bool exponent_sign = word->number && (c == '+' || c == '-') &&
                         (word->last == 'e' || word->last == 'E' || word->last == 'p' || word->last == 'P');
    if (c == '.') word->identifier = false;
    if (!member && !digit && c != '.' && c != '\'' && !exponent_sign) *word = (MacroArgumentWord){0};
    if (digit && !word->identifier) word->number = true;
    if (member && !word->number) word->identifier = true;
    if (word->number) {
        word->last = c;
        gnu_raw_string_prefix_invalidate(&word->raw_prefix);
    }
    else if (member || digit || exponent_sign) gnu_raw_string_prefix_character(&word->raw_prefix, c);
    else word->raw_prefix = (GnuRawStringPrefix){0};
}

static bool function_macro_keyword(const char *word) {
    return function_macro_word_in(word, function_macro_keywords,
        sizeof(function_macro_keywords) / sizeof(function_macro_keywords[0]));
}

static bool function_macro_word_in(const char *word, const char *const *words, unsigned count) {
    unsigned start = 0;
    unsigned end = count;
    while (start < end) {
        unsigned middle = start + (end - start) / 2;
        int order = (unsigned char)word[0] - (unsigned char)words[middle][0];
        if (!order && word[0]) order = strcmp(word + 1, words[middle] + 1);
        if (order == 0) return true;
        if (order < 0) end = middle;
        else start = middle + 1;
    }
    return false;
}

#endif
