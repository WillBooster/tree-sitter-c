#ifndef TREE_SITTER_C_CONDITIONAL_MACRO_H_
#define TREE_SITTER_C_CONDITIONAL_MACRO_H_

#include "functionMacro.h"
#include "directiveFacts.h"

typedef struct {
    TSSymbol ifdef, ifndef, leading_ifdef, leading_ifndef;
    // Optional, unordered ASCII words of at most FUNCTION_MACRO_KEYWORD_MAX_LENGTH bytes.
    // Excludes unknown type aliases and marker names; recognized C type/modifier prefixes are unchanged.
    const char *const *reserved_words;
    unsigned reserved_word_count;
    bool (*skip_empty)(TSLexer *, void *);
    void *empty_context;
    const EmptyDirectives *directives;
} ConditionalMacroSymbols;

static bool conditional_macro_condition(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped);
static bool scan_conditional_macro_after_marker(TSLexer *lexer, const char *word, bool ifdef, const ConditionalMacroSymbols *symbols, const bool *valid_symbols, bool escaped);
static bool conditional_macro_word(TSLexer *lexer, MacroName *name, bool escaped);
static bool conditional_macro_spacing(TSLexer *lexer, bool *separated, bool *escaped, bool directive);
static bool conditional_macro_space(int32_t c, bool directive);
static bool conditional_macro_next_line(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped);
static bool conditional_macro_directive(TSLexer *lexer, MacroName *name);
static bool conditional_macro_continuation(TSLexer *lexer, const ConditionalMacroSymbols *symbols);
static bool conditional_macro_closing(TSLexer *lexer);
static bool conditional_macro_qualifier_declarator(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool escaped);
static bool conditional_macro_type_prefix(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool escaped, bool qualifier);
static bool conditional_macro_skip_lines(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped);
static bool conditional_macro_reserved_word(const ConditionalMacroSymbols *symbols, const char *word);
static bool conditional_macro_modifier_group(TSLexer *lexer, const ConditionalMacroSymbols *symbols, const char *word, bool *escaped);
static bool conditional_macro_attribute_declaration(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped);

static bool conditional_macro_condition(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped) {
    bool separated = false;
    MacroName condition = {.ascii = true};
    return conditional_macro_spacing(lexer, &separated, escaped, false) && separated &&
        conditional_macro_word(lexer, &condition, *escaped) && conditional_macro_next_line(lexer, symbols, escaped);
}

static bool scan_conditional_macro_after_marker(TSLexer *lexer, const char *word, bool ifdef, const ConditionalMacroSymbols *symbols, const bool *valid_symbols, bool escaped) {
    TSSymbol leading_symbol = ifdef ? symbols->leading_ifdef : symbols->leading_ifndef;
    TSSymbol generic_symbol = ifdef ? symbols->ifdef : symbols->ifndef;

    bool qualifier = word && (macro_keyword_categories(word) & WORD_TYPE_QUALIFIER);
    if (word && (conditional_macro_reserved_word(symbols, word) ||
        (function_macro_keyword(word) && !qualifier))) return false;
    if (!conditional_macro_next_line(lexer, symbols, &escaped) || !conditional_macro_closing(lexer) ||
        !conditional_macro_skip_lines(lexer, symbols, &escaped) || pragma_eof(lexer)) return false;
    bool directive = lexer->lookahead == '#';
    if (directive && (!qualifier || !conditional_macro_continuation(lexer, symbols))) return false;
    lexer->result_symbol = valid_symbols[leading_symbol] &&
        (directive || conditional_macro_type_prefix(lexer, symbols, escaped, qualifier)) ? leading_symbol : generic_symbol;
    return valid_symbols[lexer->result_symbol];
}

static inline bool scan_conditional_macro_after_keyword(TSLexer *lexer, bool ifdef, const ConditionalMacroSymbols *symbols, const bool *valid_symbols) {
    bool escaped = false;
    if (!conditional_macro_condition(lexer, symbols, &escaped)) return false;
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    MacroName marker = {.word = word, .capacity = sizeof(word) - 1, .ascii = true};
    if (!conditional_macro_word(lexer, &marker, escaped)) return false;
    return scan_conditional_macro_after_marker(lexer, marker.ascii ? word : NULL, ifdef, symbols, valid_symbols, escaped);
}

static bool conditional_macro_closing(TSLexer *lexer) {
    char directive[7] = {0};
    MacroName command = {.word = directive, .capacity = sizeof(directive) - 1, .ascii = true};
    if (!conditional_macro_directive(lexer, &command) || !command.ascii || strcmp(directive, "endif") != 0)
        return false;
    bool separated = false;
    bool escaped = false;
    if (!conditional_macro_spacing(lexer, &separated, &escaped, false)) return false;
    return !escaped && (pragma_eof(lexer) || lexer->lookahead == '\n' || lexer->lookahead == '\r');
}

typedef enum {
    CONDITIONAL_TYPE, CONDITIONAL_MODIFIER, CONDITIONAL_TYPE_MODIFIER, CONDITIONAL_ALIAS, CONDITIONAL_RESERVED,
    CONDITIONAL_INVALID,
} ConditionalMacroPrefix;

static ConditionalMacroPrefix conditional_macro_prefix_kind(const ConditionalMacroSymbols *symbols, const MacroName *name, const char *word);

static ConditionalMacroPrefix conditional_macro_prefix(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped);

static bool conditional_macro_type_prefix(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool escaped, bool qualifier) {
    ConditionalMacroPrefix kind;
    do {
        kind = conditional_macro_prefix(lexer, symbols, &escaped);
    } while (kind == CONDITIONAL_MODIFIER);
    if (kind == CONDITIONAL_TYPE) return true;
    if (kind != CONDITIONAL_ALIAS) return false;
    if (!qualifier) {
        if (lexer->lookahead == '*') return true;
        MacroName declarator = {.ascii = true};
        return conditional_macro_word(lexer, &declarator, escaped);
    }
    return conditional_macro_qualifier_declarator(lexer, symbols, escaped);
}

// code-gauge-allow functionCognitiveComplexity -- The alias continuation consumes grouped declarator starters and complete attributes before deciding which field owns the guard.
static bool conditional_macro_qualifier_declarator(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool escaped) {
    for (;;) {
        if (lexer->lookahead == '*') return true;
        if (lexer->lookahead == '(') {
            lexer->advance(lexer, false);
            if (!conditional_macro_skip_lines(lexer, symbols, &escaped)) return false;
            continue;
        }
        if (lexer->lookahead == '[') {
            if (!conditional_macro_attribute_declaration(lexer, symbols, &escaped)) return false;
            continue;
        }
        char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
        MacroName name = {.ascii = true, .capacity = sizeof(word) - 1, .word = word};
        if (!conditional_macro_word(lexer, &name, escaped)) return false;
        if (!name.ascii || !function_macro_attribute_keyword(word, true)) return true;
        if (!conditional_macro_skip_lines(lexer, symbols, &escaped)) return false;
        if (lexer->lookahead != '(') return true;
        if (!conditional_macro_modifier_group(lexer, symbols, word, &escaped)) return false;
    }
}

static ConditionalMacroPrefix conditional_macro_prefix(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped) {
    if (lexer->lookahead == '[') {
        return conditional_macro_attribute_declaration(lexer, symbols, escaped) ? CONDITIONAL_MODIFIER : CONDITIONAL_INVALID;
    }
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    MacroName type = {.word = word, .capacity = sizeof(word) - 1, .ascii = true};
    if (!conditional_macro_word(lexer, &type, *escaped)) return CONDITIONAL_INVALID;
    ConditionalMacroPrefix kind = conditional_macro_prefix_kind(symbols, &type, word);
    if (kind == CONDITIONAL_TYPE) return kind;
    if (!conditional_macro_skip_lines(lexer, symbols, escaped)) return CONDITIONAL_INVALID;
    if (kind == CONDITIONAL_TYPE_MODIFIER && lexer->lookahead == '(') return CONDITIONAL_TYPE;
    if (kind == CONDITIONAL_MODIFIER || kind == CONDITIONAL_TYPE_MODIFIER) {
        return conditional_macro_modifier_group(lexer, symbols, word, escaped) ? CONDITIONAL_MODIFIER : CONDITIONAL_INVALID;
    }
    return kind;
}

static ConditionalMacroPrefix conditional_macro_prefix_kind(const ConditionalMacroSymbols *symbols, const MacroName *name, const char *word) {
    if (name->ascii && strcmp(word, pragma_word) == 0) return CONDITIONAL_MODIFIER;
    if (!name->ascii) return CONDITIONAL_ALIAS;
    unsigned categories = macro_keyword_categories(word);
    if (!(categories & WORD_KEYWORD)) {
        return conditional_macro_reserved_word(symbols, word) ? CONDITIONAL_RESERVED : CONDITIONAL_ALIAS;
    }
    bool type = categories & WORD_TYPE;
    bool modifier = (!type && (categories & WORD_OBJECT_PREFIX)) || (categories & WORD_DECLARATION_MODIFIER);
    if (type) return modifier ? CONDITIONAL_TYPE_MODIFIER : CONDITIONAL_TYPE;
    return modifier ? CONDITIONAL_MODIFIER : CONDITIONAL_RESERVED;
}

static bool conditional_macro_reserved_word(const ConditionalMacroSymbols *symbols, const char *word) {
    if (!symbols->reserved_words) return false;
    for (unsigned i = 0; i < symbols->reserved_word_count; i++) {
        if (strcmp(word, symbols->reserved_words[i]) == 0) return true;
    }
    return false;
}

static bool conditional_macro_modifier_group(TSLexer *lexer, const ConditionalMacroSymbols *symbols, const char *word, bool *escaped) {
    if (!function_macro_attribute_keyword(word, true) || lexer->lookahead != '(') return true;
    return function_macro_modifier_balanced(lexer, '(', ')', &(PragmaTrivia){symbols->skip_empty, symbols->empty_context}) && conditional_macro_skip_lines(lexer, symbols, escaped);
}

static bool conditional_macro_attribute_declaration(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped) {
    lexer->advance(lexer, false);
    if (!conditional_macro_skip_lines(lexer, symbols, escaped) || lexer->lookahead != '[') return false;
    if (!function_macro_modifier_balanced(lexer, '[', ']', &(PragmaTrivia){symbols->skip_empty, symbols->empty_context}) ||
        !conditional_macro_skip_lines(lexer, symbols, escaped) || lexer->lookahead != ']') return false;
    lexer->advance(lexer, false);
    return conditional_macro_skip_lines(lexer, symbols, escaped);
}

static bool conditional_macro_skip_lines(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped) {
    bool separated = false;
    for (;;) {
        *escaped = false;
        if (!conditional_macro_spacing(lexer, &separated, escaped, false)) return false;
        if (symbols->skip_empty && symbols->skip_empty(lexer, symbols->empty_context)) continue;
        if (*escaped || !scan_preproc_newline(lexer, false)) return true;
    }
}

// code-gauge-allow functionCognitiveComplexity -- Follow recorded directive spans and count nested groups in one pass to keep the enclosing arm intact.
// code-gauge-allow functionNcss -- Nested code and directive gaps advance the same lexer cursor up to the first same-depth continuation.
static bool conditional_macro_continuation(TSLexer *lexer, const ConditionalMacroSymbols *symbols) {
    static const PreprocDirectiveSymbols boundary = {
        .preproc_if = 2, .ifdef = 2, .ifndef = 2, .preproc_else = 1, .elif = 1, .elifdef = 1, .elifndef = 1, .endif = 3,
    };
    unsigned depth = 0;
    do {
        char directive[sizeof("elifndef")] = {0};
        MacroName name = {.word = directive, .capacity = sizeof(directive) - 1, .ascii = true};
        if (!conditional_macro_directive(lexer, &name)) return false;
        TSSymbol kind = name.ascii ? empty_directives_keyword_symbol(directive, &boundary) : 0;
        if (kind == boundary.preproc_if) depth++;
        else if (kind && !depth) return false;
        else if (kind == boundary.endif) depth--;
        TSLexerPosition pos;
        lexer->get_position(lexer, &pos);
        uint32_t end;
        if (!empty_directives_directive_end_after(symbols->directives, pos.bytes, &end)) return true;
        while (pos.bytes < end && !pragma_eof(lexer)) {
            lexer->advance(lexer, false);
            lexer->get_position(lexer, &pos);
        }
        if (depth) {
            while (!pragma_eof(lexer) && (lexer->lookahead != '#' ||
                   !empty_directives_at_start(symbols->directives, lexer))) lexer->advance(lexer, false);
        } else if (!conditional_macro_skip_lines(lexer, symbols, &(bool){false})) return false;
    } while (lexer->lookahead == '#');
    return !pragma_eof(lexer);
}

static bool conditional_macro_directive(TSLexer *lexer, MacroName *name) {
    if (lexer->lookahead != '#') return false;
    lexer->advance(lexer, false);
    bool separated = false;
    bool escaped = false;
    return conditional_macro_spacing(lexer, &separated, &escaped, true) && !escaped &&
        conditional_macro_word(lexer, name, false);
}

static bool conditional_macro_next_line(TSLexer *lexer, const ConditionalMacroSymbols *symbols, bool *escaped) {
    bool separated = false;
    *escaped = false;
    if (!conditional_macro_spacing(lexer, &separated, escaped, false) || *escaped ||
        !scan_preproc_newline(lexer, false)) return false;
    return conditional_macro_skip_lines(lexer, symbols, escaped) && !pragma_eof(lexer);
}

static bool conditional_macro_spacing(TSLexer *lexer, bool *separated, bool *escaped, bool directive) {
    while (lexer->lookahead != '\n' && lexer->lookahead != '\r') {
        int32_t c = lexer->lookahead;
        if (conditional_macro_space(c, directive)) {
            *separated = true;
            lexer->advance(lexer, false);
            continue;
        }
        if (c == '/') {
            *separated = true;
            if (!function_macro_argument_slash(lexer, false)) return false;
            continue;
        }
        if (c != '\\') return true;
        lexer->advance(lexer, false);
        if (scan_preproc_newline(lexer, false)) continue;
        *escaped = true;
        return true;
    }
    return true;
}

static bool conditional_macro_space(int32_t c, bool directive) {
    return directive ? c == ' ' || c == '\t' || c == '\v' || c == '\f' : pragma_space(c);
}

static bool conditional_macro_word(TSLexer *lexer, MacroName *name, bool escaped) {
    bool has_name = escaped;
    if (escaped) {
        name->ascii = false;
        if (!scan_macro_name_ucn(lexer)) return false;
    }
    for (;;) {
        MacroNameCharacter character = scan_macro_name_character(lexer, has_name, name);
        if (character == MACRO_NAME_END) return has_name;
        if (character == MACRO_NAME_SPLICE) continue;
        if (character != MACRO_NAME_CHARACTER) return false;
        has_name = true;
    }
}

#endif
