// code-gauge-allow-file fileNcss -- Preprocessor tokens and pragma operators share names, spacing, and literal readers.
#ifndef TREE_SITTER_C_PRAGMA_H_
#define TREE_SITTER_C_PRAGMA_H_

#include "tree_sitter/parser.h"
#ifndef TREE_SITTER_C_IDENTIFIER_HEADER
#define TREE_SITTER_C_IDENTIFIER_HEADER "identifier.h"
#endif
#include TREE_SITTER_C_IDENTIFIER_HEADER
#include "gnuRawString.h"
#include <string.h>

static const char pragma_word[] = "_Pragma";

typedef struct {
    bool (*skip_empty)(TSLexer *, void *);
    void *empty_context;
} PragmaTrivia;

typedef struct {
    char *word;
    unsigned capacity;
    unsigned length;
    bool ascii;
    bool lookahead_only;
    bool preserve_end;
} MacroName;

typedef enum {
    PREPROC_ARGUMENT_TOKENS,
    PREPROC_ARGUMENT_TEXT,
    PREPROC_ARGUMENT_PRAGMA,
} PreprocArgumentMode;

typedef enum {
    MACRO_NAME_END,
    MACRO_NAME_CHARACTER,
    MACRO_NAME_SPLICE,
    MACRO_NAME_INVALID,
} MacroNameCharacter;

static bool scan_macro_name(TSLexer *lexer, MacroName *name);
static bool scan_macro_name_from(TSLexer *lexer, MacroName *name, bool consumed_backslash);
static bool scan_macro_name_tail(TSLexer *lexer, MacroName *name, bool has_name);
static bool scan_macro_name_ascii(TSLexer *lexer, MacroName *name);
static void scan_macro_name_start(TSLexer *lexer, const MacroName *name);
static MacroNameCharacter scan_macro_name_character(TSLexer *lexer, bool continuation, MacroName *name);
static bool scan_macro_name_ucn(TSLexer *lexer);
static void skip_leading_spaces_and_splices(TSLexer *lexer, bool (*is_space)(int32_t), bool *newline, bool *consumed_backslash);
static bool skip_leading_space_run(TSLexer *lexer, bool (*is_space)(int32_t), bool *newline);
static uint32_t skip_ascii_space_units(TSLexer *lexer, bool *newline);
static int32_t peek_after_ascii_spaces(const TSLexer *lexer);

static bool scan_pragma_argument(TSLexer *lexer);
static bool scan_pragma_spacing(TSLexer *lexer);
static bool scan_pragma_comment(TSLexer *lexer);
static bool scan_preproc_line_comment(TSLexer *lexer);
static bool scan_preproc_block_comment(TSLexer *lexer);
static bool scan_pragma_spacing_with(TSLexer *lexer, const PragmaTrivia *trivia);
static bool scan_pragma_empty(TSLexer *lexer, const PragmaTrivia *trivia);
static bool scan_pragma_suffix_end_with(TSLexer *lexer, bool mark_end, const PragmaTrivia *trivia);
static bool scan_pragma_suffix(TSLexer *lexer);
static bool scan_pragma_suffix_end(TSLexer *lexer, bool mark_end);
static inline bool pragma_space(int32_t c);
static bool scan_pragma_word(TSLexer *lexer);
static bool scan_preproc_newline(TSLexer *lexer, bool skip);
static bool scan_preproc_splices(TSLexer *lexer);
static bool scan_preproc_ucn(TSLexer *lexer, bool *in_number);
static bool preproc_word(int32_t c, bool continuation);
static bool preproc_identifier_character(int32_t c, bool continuation);
static bool scan_preproc_quote(TSLexer *lexer, int32_t quote, bool escaped, bool directive_text);
static bool scan_preproc_raw_quote(TSLexer *lexer);

static bool scan_pragma_with(TSLexer *lexer, const PragmaTrivia *trivia) {
    while (pragma_space(lexer->lookahead)) {
        lexer->advance(lexer, true);
    }
    if (!scan_pragma_word(lexer)) return false;
    return scan_pragma_suffix_end_with(lexer, true, trivia);
}

static inline bool scan_pragma(TSLexer *lexer) {
    return scan_pragma_with(lexer, NULL);
}

static bool scan_pragma_suffix(TSLexer *lexer) {
    return scan_pragma_suffix_end(lexer, true);
}

static bool scan_pragma_suffix_end(TSLexer *lexer, bool mark_end) {
    return scan_pragma_suffix_end_with(lexer, mark_end, NULL);
}

static bool scan_pragma_suffix_end_with(TSLexer *lexer, bool mark_end, const PragmaTrivia *trivia) {
    if (!scan_pragma_spacing_with(lexer, trivia) || lexer->lookahead != '(') return false;
    lexer->advance(lexer, false);
    if (!scan_pragma_spacing_with(lexer, trivia)) return false;
    if (!scan_pragma_argument(lexer)) return false;
    if (!scan_pragma_spacing_with(lexer, trivia) || lexer->lookahead != ')') return false;
    lexer->advance(lexer, false);
    if (mark_end) lexer->mark_end(lexer);
    return true;
}

static bool scan_pragma_string_prefix(TSLexer *lexer, bool *raw);

static bool scan_pragma_argument(TSLexer *lexer) {
    bool raw = false;
    if (!scan_pragma_string_prefix(lexer, &raw) || lexer->lookahead != '"') return false;
    lexer->advance(lexer, false);
    if (raw) return scan_gnu_raw_string_end(lexer);
    while (lexer->lookahead != '"') {
        if (pragma_eof(lexer) || lexer->lookahead == '\n' || lexer->lookahead == '\r') return false;
        if (lexer->lookahead == '\\') {
            lexer->advance(lexer, false);
            if (pragma_eof(lexer)) return false;
            if (scan_preproc_newline(lexer, false)) continue;
        }
        lexer->advance(lexer, false);
    }
    lexer->advance(lexer, false);
    return true;
}

static bool scan_pragma_string_prefix(TSLexer *lexer, bool *raw) {
    if (lexer->lookahead == 'L' || lexer->lookahead == 'u' || lexer->lookahead == 'U') {
        bool utf8 = lexer->lookahead == 'u';
        lexer->advance(lexer, false);
        if (!scan_preproc_splices(lexer)) return false;
        if (utf8 && lexer->lookahead == '8') lexer->advance(lexer, false);
        if (!scan_preproc_splices(lexer)) return false;
    }
    *raw = lexer->lookahead == 'R';
    if (*raw) lexer->advance(lexer, false);
    return scan_preproc_splices(lexer);
}

static bool scan_pragma_spacing_with(TSLexer *lexer, const PragmaTrivia *trivia) {
    for (;;) {
        if (!scan_pragma_spacing(lexer)) return false;
        if (!scan_pragma_empty(lexer, trivia)) return true;
    }
}

static bool scan_pragma_empty(TSLexer *lexer, const PragmaTrivia *trivia) {
    return trivia && trivia->skip_empty && trivia->skip_empty(lexer, trivia->empty_context);
}

static bool scan_pragma_line_spacing(TSLexer *lexer) {
    for (;;) {
        int32_t c = lexer->lookahead;
        if (c == '/') {
            if (!scan_pragma_comment(lexer)) return false;
        } else if (c == '\\') {
            lexer->advance(lexer, false);
            if (!scan_preproc_newline(lexer, false)) return false;
        } else {
            if (!pragma_space(c) || c == '\r' || c == '\n') return true;
            lexer->advance(lexer, false);
        }
    }
}

static bool scan_pragma_spacing(TSLexer *lexer) {
    do {
        if (!scan_pragma_line_spacing(lexer)) return false;
    } while (scan_preproc_newline(lexer, false));
    return true;
}

static bool scan_pragma_comment(TSLexer *lexer) {
    lexer->advance(lexer, false);
    if (!scan_preproc_splices(lexer)) return false;
    if (lexer->lookahead == '/') return scan_preproc_line_comment(lexer);
    if (lexer->lookahead == '*') return scan_preproc_block_comment(lexer);
    return false;
}

static bool scan_preproc_line_comment(TSLexer *lexer) {
    lexer->advance(lexer, false);
    while (!pragma_eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
        int32_t c = lexer->lookahead;
        lexer->advance(lexer, false);
        if (c == '\\') scan_preproc_newline(lexer, false);
    }
    return true;
}

static bool scan_preproc_block_comment(TSLexer *lexer) {
    lexer->advance(lexer, false);
    bool star = false;
    while (!pragma_eof(lexer)) {
        int32_t c = lexer->lookahead;
        lexer->advance(lexer, false);
        if (c == '\\' && scan_preproc_newline(lexer, false)) continue;
        if (star && c == '/') return true;
        star = c == '*';
    }
    return false;
}

static PreprocArgumentMode preproc_argument_mode(bool tokens, bool directive, bool lparen) {
    if (tokens && directive && !lparen) return PREPROC_ARGUMENT_PRAGMA;
    return !tokens && directive ? PREPROC_ARGUMENT_TEXT : PREPROC_ARGUMENT_TOKENS;
}

static bool preproc_digit_separator_follower(int32_t c) {
    return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_';
}

typedef enum {
    ATTRIBUTE_KEYWORD, ATTRIBUTE_OPEN, ATTRIBUTE_OPERANDS, ATTRIBUTE_CLOSE, ATTRIBUTE_COMPLETE, ATTRIBUTE_INVALID,
} AttributePhase;

typedef struct {
    AttributePhase phase;
    unsigned keyword_length;
    unsigned depth;
    bool keyword_ended;
} LiteralAttribute;

static void literal_attribute_keyword(LiteralAttribute *attribute, int32_t c) {
    static const char keyword[] = "__attribute__";
    unsigned length = attribute->keyword_length;
    if (c == '(' && (length == sizeof("__attribute") - 1 || length == sizeof(keyword) - 1)) {
        attribute->phase = ATTRIBUTE_OPEN;
    } else if (!attribute->keyword_ended && length < sizeof(keyword) - 1 && c == keyword[length]) {
        attribute->keyword_length++;
    } else {
        attribute->phase = ATTRIBUTE_INVALID;
    }
}

static void literal_attribute_char(LiteralAttribute *attribute, int32_t c) {
    if (attribute->phase == ATTRIBUTE_INVALID) return;
    if (pragma_space(c)) {
        if (attribute->phase == ATTRIBUTE_KEYWORD && attribute->keyword_length) attribute->keyword_ended = true;
        return;
    }
    switch (attribute->phase) {
        case ATTRIBUTE_COMPLETE:
            *attribute = (LiteralAttribute){0};
            /* fall through */
        case ATTRIBUTE_KEYWORD:
            literal_attribute_keyword(attribute, c);
            break;
        case ATTRIBUTE_OPEN:
            attribute->phase = c == '(' ? ATTRIBUTE_OPERANDS : ATTRIBUTE_INVALID;
            attribute->depth = 1;
            break;
        case ATTRIBUTE_OPERANDS:
            if (c == '(') attribute->depth++;
            if (c == ')' && --attribute->depth == 0) attribute->phase = ATTRIBUTE_CLOSE;
            break;
        case ATTRIBUTE_CLOSE:
            attribute->phase = c == ')' ? ATTRIBUTE_COMPLETE : ATTRIBUTE_INVALID;
            break;
        case ATTRIBUTE_INVALID:
            break;
    }
}

typedef struct {
    bool identifier;
    bool number;
    int32_t last;
    GnuRawStringPrefix raw_prefix;
} MacroArgumentWord;

typedef struct {
    LiteralAttribute attribute;
    MacroArgumentWord word;
    bool has_content, after_comment, ends_semicolon;
} PreprocArgument;

static void start_preproc_argument(TSLexer *lexer, bool consumed_backslash, PreprocArgument *arg);
static void advance_macro_argument_word(MacroArgumentWord *word, int32_t c);
static bool scan_argument_slash(TSLexer *lexer, PreprocArgument *arg);
static bool scan_argument_block_comment(TSLexer *lexer, bool *split_delimiter);
static void scan_argument_escape(TSLexer *lexer, PreprocArgument *arg);
static bool scan_argument_quote(TSLexer *lexer, PreprocArgument *arg, PreprocArgumentMode mode);

// code-gauge-allow functionCognitiveComplexity -- One token cursor preserves the raw-string prefix before quotes and the replacement range across comments and splices.
static bool scan_preproc_arg(TSLexer *lexer, bool consumed_backslash, PreprocArgumentMode mode, PreprocArgument *arg) {
    start_preproc_argument(lexer, consumed_backslash, arg);
    while (!pragma_eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
        int32_t c = lexer->lookahead;
        if (c != '\\' && c != '"') advance_macro_argument_word(&arg->word, c);
        if (c == '/') {
            if (!scan_argument_slash(lexer, arg)) break;
        } else if (c == '\\') {
            scan_argument_escape(lexer, arg);
        } else if (c == '"' || (mode != PREPROC_ARGUMENT_TEXT && c == '\'')) {
            if (!scan_argument_quote(lexer, arg, mode)) return true;
        } else {
            literal_attribute_char(&arg->attribute, c);
            if (!pragma_space(c)) {
                arg->has_content = true;
                arg->after_comment = false;
                arg->ends_semicolon = c == ';';
            }
            lexer->advance(lexer, false);
        }
        if (!arg->after_comment && arg->has_content) lexer->mark_end(lexer);
    }
    return arg->has_content;
}

static void start_preproc_argument(TSLexer *lexer, bool consumed_backslash, PreprocArgument *arg) {
    if (consumed_backslash) {
        arg->has_content = true;
        arg->word.identifier = scan_preproc_ucn(lexer, &arg->word.number);
        gnu_raw_string_prefix_invalidate(&arg->word.raw_prefix);
        lexer->mark_end(lexer);
    } else {
        while (pragma_space(lexer->lookahead) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
            lexer->advance(lexer, true);
        }
    }
}

// code-gauge-allow functionCognitiveComplexity -- Identifier, pp-number, and GNU raw-string prefix transitions share token-character state.
static void advance_macro_argument_word(MacroArgumentWord *word, int32_t c) {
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

static bool scan_argument_slash(TSLexer *lexer, PreprocArgument *arg) {
    lexer->advance(lexer, false);
    bool split_delimiter = lexer->lookahead == '\\';
    bool delimiter = scan_preproc_splices(lexer);
    if (delimiter && lexer->lookahead == '/') {
        if (arg->has_content && !arg->after_comment) {
            scan_preproc_line_comment(lexer);
            lexer->mark_end(lexer);
        }
        return false;
    }
    if (delimiter && lexer->lookahead == '*') {
        if (!arg->has_content || !scan_argument_block_comment(lexer, &split_delimiter)) return false;
        literal_attribute_char(&arg->attribute, ' ');
        arg->after_comment = !split_delimiter;
        return true;
    }
    literal_attribute_char(&arg->attribute, '/');
    if (!delimiter) arg->word.identifier = scan_preproc_ucn(lexer, &arg->word.number);
    arg->ends_semicolon = false;
    arg->has_content = true;
    arg->after_comment = false;
    return true;
}

static bool scan_argument_block_comment(TSLexer *lexer, bool *split_delimiter) {
    lexer->advance(lexer, false);
    bool star = false;
    while (!pragma_eof(lexer)) {
        if (lexer->lookahead == '\\') {
            if (!scan_preproc_splices(lexer)) star = false;
            else if (star && lexer->lookahead == '/') *split_delimiter = true;
        } else {
            int32_t c = lexer->lookahead;
            lexer->advance(lexer, false);
            if (star && c == '/') return true;
            star = c == '*';
        }
    }
    return false;
}

static void scan_argument_escape(TSLexer *lexer, PreprocArgument *arg) {
    lexer->advance(lexer, false);
    if (scan_preproc_newline(lexer, false)) return;
    literal_attribute_char(&arg->attribute, '?');
    gnu_raw_string_prefix_invalidate(&arg->word.raw_prefix);
    arg->ends_semicolon = false;
    if (scan_preproc_ucn(lexer, &arg->word.number)) {
        if (!arg->word.number) arg->word.identifier = true;
        arg->word.last = 0;
    } else {
        arg->word.number = false;
        arg->word.identifier = false;
    }
    arg->has_content = true;
    arg->after_comment = false;
}

static bool scan_argument_quote(TSLexer *lexer, PreprocArgument *arg, PreprocArgumentMode mode) {
    literal_attribute_char(&arg->attribute, '?');
    int32_t quote = lexer->lookahead;
    arg->ends_semicolon = false;
    bool raw = mode != PREPROC_ARGUMENT_TEXT && quote == '"' && gnu_raw_string_prefix(&arg->word.raw_prefix);
    lexer->advance(lexer, false);
    bool escaped = false;
    if (quote == '\'' && arg->word.number) {
        bool spliced = scan_preproc_splices(lexer);
        escaped = !spliced;
        if (spliced && preproc_digit_separator_follower(lexer->lookahead)) {
            arg->has_content = true;
            arg->after_comment = false;
            arg->word.last = 0;
            return true;
        }
    }
    arg->word.number = false;
    arg->word.identifier = false;
    bool quoted = raw ? scan_preproc_raw_quote(lexer) : scan_preproc_quote(lexer, quote, escaped, mode != PREPROC_ARGUMENT_TOKENS);
    if (!quoted) {
        arg->attribute.phase = ATTRIBUTE_INVALID;
        return false;
    }
    arg->word.raw_prefix = (GnuRawStringPrefix){0};
    arg->has_content = true;
    arg->after_comment = false;
    return true;
}

static bool scan_preproc_raw_quote(TSLexer *lexer) {
    if (scan_gnu_raw_string_end(lexer)) return true;
    while (!pragma_eof(lexer) && lexer->lookahead != '\n' && lexer->lookahead != '\r') lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    return false;
}

typedef struct {
    bool literal, slash, block, line, star, split_comment, after_comment, directive_text;
} PreprocQuoteState;

static bool scan_preproc_quote_step(TSLexer *lexer, PreprocQuoteState *state, int32_t c);

// code-gauge-allow functionCognitiveComplexity -- Unterminated quote recovery tracks line splices alongside comment fallback boundaries.
static bool scan_preproc_quote(TSLexer *lexer, int32_t quote, bool escaped, bool directive_text) {
    lexer->mark_end(lexer);
    TSLexerCheckpoint line_end;
    PreprocQuoteState state = {.literal = true, .directive_text = directive_text};
    while (!pragma_eof(lexer) && (state.block || (lexer->lookahead != '\n' && lexer->lookahead != '\r'))) {
        int32_t c = lexer->lookahead;
        if (state.literal && (c == '\n' || c == '\r')) {
            lexer->get_checkpoint(lexer, &line_end);
            state.literal = false;
        }
        lexer->advance(lexer, false);
        if (state.literal && c == quote && !escaped) {
            lexer->mark_end(lexer);
            return true;
        }
        if (c == '\\' && scan_preproc_newline(lexer, false)) {
            if (state.slash || state.star) state.split_comment = true;
            if (!state.block && !state.slash && !state.after_comment) lexer->mark_end(lexer);
            continue;
        }
        escaped = c == '\\' && !escaped;
        if (!scan_preproc_quote_step(lexer, &state, c)) return false;
    }
    if (state.block && !state.literal) lexer->mark_end_at(lexer, &line_end);
    else if (state.slash) lexer->mark_end(lexer);
    return false;
}

// code-gauge-allow functionCognitiveComplexity -- Comment transitions in unterminated quotes share split-splice and mark-end state.
// code-gauge-allow functionNcss -- Comment transitions in unterminated quotes share split-splice and mark-end state.
static bool scan_preproc_quote_step(TSLexer *lexer, PreprocQuoteState *state, int32_t c) {
    if (state->line) {
        if (!state->after_comment) lexer->mark_end(lexer);
    } else if (state->block) {
        if (state->star && c == '/') {
            if (!state->literal) return false;
            state->block = false;
            state->after_comment = !state->split_comment;
            if (state->split_comment) lexer->mark_end(lexer);
            state->split_comment = false;
            state->star = false;
        } else {
            state->star = c == '*';
        }
    } else if (state->slash && c == '/') {
        state->line = state->directive_text;
        state->slash = false;
        if (!state->after_comment) lexer->mark_end(lexer);
    } else if (state->slash && c == '*') {
        state->block = true;
        state->slash = false;
    } else {
        if (state->slash || (c != '/' && !pragma_space(c))) state->after_comment = false;
        state->slash = c == '/';
        if (!state->slash) state->split_comment = false;
        if (!state->slash && !state->after_comment) lexer->mark_end(lexer);
    }
    return true;
}

static bool scan_preproc_ucn(TSLexer *lexer, bool *in_number) {
    while (!scan_preproc_splices(lexer)) *in_number = false;
    int32_t prefix = lexer->lookahead;
    if (prefix != 'u' && prefix != 'U') return false;
    lexer->advance(lexer, false);
    for (unsigned remaining = prefix == 'U' ? 8 : 4; remaining; remaining--) {
        if (!scan_preproc_splices(lexer)) return false;
        int32_t c = lexer->lookahead;
        if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F'))) return false;
        lexer->advance(lexer, false);
    }
    return true;
}

static bool preproc_word(int32_t c, bool continuation) {
    if (c == '\\') return false;
    if (continuation && c >= 0x80 && !pragma_space(c)) return true;
    return preproc_identifier_character(c, continuation);
}

static bool preproc_identifier_character(int32_t c, bool continuation) {
    if (c >= 0 && c < 0x80) {
        const uint64_t *ascii = continuation ? preproc_identifier_continue_ascii : preproc_identifier_start_ascii;
        return (ascii[c / 64] >> (c % 64)) & 1;
    }
    return continuation
        ? set_contains(preproc_identifier_continue, sizeof(preproc_identifier_continue) / sizeof(TSCharacterRange), c)
        : set_contains(preproc_identifier_start, sizeof(preproc_identifier_start) / sizeof(TSCharacterRange), c);
}

static bool scan_pragma_word(TSLexer *lexer) {
    const char *word = pragma_word;
    for (; *word; word++) {
        if (!scan_preproc_splices(lexer) || lexer->lookahead != *word) return false;
        lexer->advance(lexer, false);
    }
    return true;
}

static bool scan_preproc_newline(TSLexer *lexer, bool skip) {
    bool carriage_return = lexer->lookahead == '\r';
    if (carriage_return) lexer->advance(lexer, skip);
    if (lexer->lookahead == '\n') {
        lexer->advance(lexer, skip);
        if (!carriage_return && lexer->lookahead == '\r') lexer->advance(lexer, skip);
        return true;
    }
    return carriage_return;
}

static bool scan_preproc_splices(TSLexer *lexer) {
    while (lexer->lookahead == '\\') {
        lexer->advance(lexer, false);
        if (!scan_preproc_newline(lexer, false)) return false;
    }
    return true;
}

static inline bool pragma_space(int32_t c) {
    return c < 0x85
        ? c == ' ' || (uint32_t)(c - '\t') <= '\r' - '\t'
        : c == 0x85 || c == 0xA0 || c == 0x1680 || (uint32_t)(c - 0x2000) <= 0x200A - 0x2000 ||
          c == 0x2028 || c == 0x2029 || c == 0x202F || c == 0x205F || c == 0x3000;
}

static bool scan_function_macro_name(TSLexer *lexer, bool allow_pragma, TSSymbol pragma_symbol) {
    char word[sizeof(pragma_word)] = {0};
    MacroName name = {.word = word, .capacity = sizeof(word) - 1, .ascii = true};
    if (!scan_macro_name(lexer, &name)) return false;
    bool adjacent = lexer->lookahead == '(';
    if (allow_pragma && name.ascii && strcmp(word, pragma_word) == 0 && scan_pragma_suffix(lexer)) {
        lexer->result_symbol = pragma_symbol;
        return true;
    }
    return adjacent;
}

static void skip_leading_spaces_and_splices(TSLexer *lexer, bool (*is_space)(int32_t), bool *newline, bool *consumed_backslash) {
    *consumed_backslash = false;
    if (lexer->lookahead == ' ') {
        lexer->advance(lexer, true);
        if (!is_space(lexer->lookahead) && lexer->lookahead != '\\') return;
    } else if (!is_space(lexer->lookahead) && lexer->lookahead != '\\') {
        return;
    }
    bool marked = false;
    for (;;) {
        marked |= skip_leading_space_run(lexer, is_space, newline);
        if (lexer->lookahead != '\\') break;
        TSLexerCheckpoint slash;
        lexer->get_checkpoint(lexer, &slash);
        lexer->advance(lexer, false);
        if (!scan_preproc_newline(lexer, false)) {
            lexer->mark_start(lexer, &slash);
            lexer->mark_end_at(lexer, &slash);
            *consumed_backslash = true;
            return;
        }
        marked = true;
    }
    if (!marked) return;
    TSLexerCheckpoint after;
    lexer->get_checkpoint(lexer, &after);
    lexer->mark_start(lexer, &after);
}

static bool skip_leading_space_run(TSLexer *lexer, bool (*is_space)(int32_t), bool *newline) {
    bool used_units = false;
    for (;;) {
        if (skip_ascii_space_units(lexer, newline)) {
            used_units = true;
            continue;
        }
        if (!is_space(lexer->lookahead)) return used_units;
        if (newline) *newline |= lexer->lookahead == '\n' || lexer->lookahead == '\r';
        lexer->advance(lexer, true);
    }
}

static uint32_t skip_ascii_space_units(TSLexer *lexer, bool *newline) {
    uint32_t count, size;
    const char *units = lexer->peek_units(lexer, &count, &size);
    if (!count) return 0;
    uint32_t i = 0, line_feeds = 0, tail = 0;
    while (i < count) {
        uint16_t c = (uint8_t)units[i * size];
        if (size == 2) memcpy(&c, units + i * size, sizeof c);
        if (c == '\n') {
            line_feeds++;
            tail = 0;
        } else if (c == ' ' || c == '\t' || c == '\f' || c == '\v') {
            tail++;
        } else {
            break;
        }
        i++;
    }
    if (!i) return 0;
    if (newline && line_feeds) *newline = true;
    lexer->advance_units(lexer, i, line_feeds, tail);
    return i;
}

static int32_t peek_after_ascii_spaces(const TSLexer *lexer) {
    int32_t look = lexer->lookahead;
    if (look > 0 && look < 0x80 && look != ' ' && (uint32_t)(look - '\t') >= 5 && look != '\\') return look;
    uint32_t count, size;
    const char *units = lexer->peek_units(lexer, &count, &size);
    if (!count) return -1;
    uint32_t i = (look == ' ' || (uint32_t)(look - '\t') < 5) ? 1 : 0;
    for (; i < count; i++) {
        uint16_t c = (uint8_t)units[i * size];
        if (size == 2) memcpy(&c, units + 2 * (size_t)i, sizeof c);
        if (c != ' ' && (uint32_t)(c - '\t') >= 5) return c < 0x80 && c != '\\' ? (int32_t)c : -1;
    }
    return -1;
}

static bool scan_macro_name(TSLexer *lexer, MacroName *name) {
    return scan_macro_name_from(lexer, name, false);
}

static bool scan_macro_name_from(TSLexer *lexer, MacroName *name, bool consumed_backslash) {
    if (consumed_backslash) {
        name->ascii = false;
        if (!scan_macro_name_ucn(lexer)) return false;
        if (!name->lookahead_only) lexer->mark_end(lexer);
        return scan_macro_name_tail(lexer, name, true);
    }
    scan_macro_name_start(lexer, name);
    if ((uint32_t)lexer->lookahead >= 0x80u || lexer->lookahead == '\\') {
        return scan_macro_name_tail(lexer, name, false);
    }
    if (!scan_macro_name_ascii(lexer, name)) return false;
    if ((uint32_t)lexer->lookahead < 0x80u && lexer->lookahead != '\\') return true;
    return scan_macro_name_tail(lexer, name, true);
}

static bool scan_macro_name_tail(TSLexer *lexer, MacroName *name, bool has_name) {
    for (;;) {
        if (!has_name) scan_macro_name_start(lexer, name);
        MacroNameCharacter character = scan_macro_name_character(lexer, has_name, name);
        if (character == MACRO_NAME_INVALID) return false;
        if (character == MACRO_NAME_END) return has_name;
        if (character == MACRO_NAME_SPLICE) continue;
        has_name = true;
        if (!name->lookahead_only) lexer->mark_end(lexer);
    }
}

static bool scan_macro_name_ascii(TSLexer *lexer, MacroName *name) {
    int32_t c = lexer->lookahead;
    if (!((preproc_identifier_start_ascii[c / 64] >> (c % 64)) & 1)) return false;
    do {
        if (name->ascii) {
            if (name->length < name->capacity) name->word[name->length++] = (char)c;
            else name->ascii = false;
        }
        lexer->advance(lexer, false);
        c = lexer->lookahead;
    } while ((uint32_t)c < 0x80u && c != '\\' && ((preproc_identifier_continue_ascii[c / 64] >> (c % 64)) & 1));
    if (!name->lookahead_only) lexer->mark_end(lexer);
    return true;
}

static void scan_macro_name_start(TSLexer *lexer, const MacroName *name) {
    while (pragma_space(lexer->lookahead)) lexer->advance(lexer, !name->preserve_end);
    if (name->lookahead_only && !name->preserve_end) lexer->mark_end(lexer);
}

static MacroNameCharacter scan_macro_name_character(TSLexer *lexer, bool continuation, MacroName *name) {
    int32_t c = lexer->lookahead;
    if (c == '\\') {
        lexer->advance(lexer, false);
        if (scan_preproc_newline(lexer, !continuation && !name->preserve_end)) return MACRO_NAME_SPLICE;
        name->ascii = false;
        return scan_macro_name_ucn(lexer) ? MACRO_NAME_CHARACTER : MACRO_NAME_INVALID;
    }
    if (!preproc_identifier_character(c, continuation)) return MACRO_NAME_END;
    if (name->ascii) {
        if (c < 128 && name->length < name->capacity) name->word[name->length++] = (char)c;
        else name->ascii = false;
    }
    lexer->advance(lexer, false);
    return MACRO_NAME_CHARACTER;
}

static bool scan_macro_name_ucn(TSLexer *lexer) {
    bool number = false;
    return scan_preproc_ucn(lexer, &number);
}

#endif
