// code-gauge-allow-file fileNcss -- The inherited scanner dispatch and its token lookaheads share one lexer state.
#include "conditionalMacro.h"
#include "gnuRawString.h"
#include "emptyDirectives.h"
#include "tableRows.h"
#include "wordMacros.h"

typedef struct {
    EmptyDirectives directives;
    DirectiveSpans table_rows, annotation_markers, signature_groups, signature_declarators, braced_signatures;
    WordLists word_lists;
    MacroLines macro_lines;
    Annotations annotations;
    bool collected_rows, indexed_rows, collected_words, indexed_words;
    MacroProofMemo proof_memo;
    MacroProofMemo declaration_tails[2];
} CScanner;

enum TokenType {
    PRAGMA_OPERATOR,
    PREPROC_ARG,
    PREPROC_NEWLINE,
    PREPROC_LPAREN,
    PREPROC_DIRECTIVE_ARG,
    PREPROC_FUNCTION_NAME,
    FUNCTION_ATTRIBUTE_START,
    POST_TYPE_FUNCTION_ATTRIBUTE_START,
    POST_TYPE_FUNCTION_ATTRIBUTE_SUFFIX,
    CONDITIONAL_MARKER_IFDEF,
    CONDITIONAL_MARKER_IFNDEF,
    LEADING_CONDITIONAL_MARKER_IFDEF,
    LEADING_CONDITIONAL_MARKER_IFNDEF,
    GNU_RAW_STRING_BODY,
    RAW_MACRO_TYPE_TAIL,
    BRACED_FUNCTION_ATTRIBUTE_START,
    BRACED_MACRO_TYPE_START,
    DIRECTIVE_CONTEXT,
    PREPROC_EMPTY,
    PREPROC_INCLUDE,
    PREPROC_DEFINE,
    PREPROC_IF,
    PREPROC_IFDEF,
    PREPROC_IFNDEF,
    PREPROC_ELSE,
    PREPROC_ELIF,
    PREPROC_ELIFDEF,
    PREPROC_ELIFNDEF,
    PREPROC_ENDIF,
    PREPROC_PRAGMA,
    PREPROC_DIRECTIVE,
    UNTERMINATED_RAW_ARG,
    RAW_ARGUMENT_BOUNDARY,
    GUARDED_ELSE_IF,
    GUARDED_ELSE_IFDEF,
    GUARDED_ELSE_IFNDEF,
    GNU_SUFFIX_START,
    STRUCTURAL_GNU_SUFFIX_START,
    MARKED_POINTER_START,
    FUNCTION_SUFFIX_START,
    FUNCTION_ANNOTATION_START,
    CONDITIONAL_STRING_START,
    OPERAND_GROUP_START,
    BLOCK_MARKER_START,
    OLD_STYLE_DECLARATIONS_START,
    TYPED_OLD_STYLE_DECLARATIONS_START,
    OLD_STYLE_BODY_SEMICOLON,
    LITERAL_ATTRIBUTE_ARG,
    TERMINATED_PREPROC_ARG,
    PREPROC_UNDEF,
    LINE_MARKER_BLOCK_START,
    HEADER_MARKER_LINE,
    TABLE_ROW_NAME,
    TABLE_ROWS_CONTEXT,
    CONDITIONAL_BODY_START,
    CONDITIONAL_SIGNATURES_START,
    BRACED_SIGNATURES_START,
    CONDITIONAL_BODY_OPEN,
    MACRO_WORDS_OPEN,
    SHARED_PARAMETERS_START,
    WORD_MACRO_CONTEXT,
    WORD_TYPE_NAME,
    VALUE_GROUP_OPEN,
    GROUPED_CALL_NAME,
    PARAMETER_WRAPPER_NAME,
    WRAPPED_NAME,
    SHARED_IF_START,
    SEPARATE_ELSE_START,
    ALTERNATIVE_ELSE_START,
    MACRO_LINE_ENDING,
    MACRO_LINE_BODY_START,
    GUARDED_ARM_END,
    TRAILING_ANNOTATION_START,
    SPECIFIER_ANNOTATION_START,
    MEMBER_MACRO_START,
    STATEMENT_ARGUMENTS_OPEN,
    LONE_OPERATOR,
    TYPE_NAME_CAST_OPEN,
    TYPE_NAME_OPERAND_OPEN,
    SIZEOF_CLOSE,
    MACRO_OBJECT_START,
    INITIALIZER_MACRO_END,
    TOKEN_COUNT
};

static const PreprocDirectiveSymbols directive_symbols = {
    .include = PREPROC_INCLUDE,
    .define = PREPROC_DEFINE,
    .preproc_if = PREPROC_IF,
    .ifdef = PREPROC_IFDEF,
    .ifndef = PREPROC_IFNDEF,
    .preproc_else = PREPROC_ELSE,
    .elif = PREPROC_ELIF,
    .elifdef = PREPROC_ELIFDEF,
    .elifndef = PREPROC_ELIFNDEF,
    .endif = PREPROC_ENDIF,
    .pragma = PREPROC_PRAGMA,
    .undefine = PREPROC_UNDEF,
    .directive = PREPROC_DIRECTIVE,
};

#if defined(__GNUC__) || defined(__clang__)
#define SCANNER_NOINLINE __attribute__((noinline))
#else
#define SCANNER_NOINLINE
#endif

static inline bool can_start_spaced_c_token(uint32_t c, const CScanner *scanner, const bool *valid_symbols);
static SCANNER_NOINLINE bool scan_c_token_spaced_fast(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols);
static SCANNER_NOINLINE bool scan_c_token_slow(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols);
static EmptyDirectives *scanner_directives(CScanner *scanner);
static bool in_error_recovery(const bool *valid_symbols);
static bool scan_old_style_declarations_start(TSLexer *lexer, EmptyDirectives *state, const bool *valid_symbols);
static bool scan_old_style_body_semicolon(TSLexer *lexer, EmptyDirectives *state);
static inline bool any_preproc_body_valid(const bool *valid_symbols);
static inline bool any_attribute_valid(const bool *valid_symbols);
static inline bool suffix_lookahead_valid(const bool *valid_symbols);
static bool only_extras_valid(const EmptyDirectives *state, const bool *valid_symbols);
static bool scan_extras(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols);
static bool scan_empty_directive_extra(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, bool error_recovery);
static bool scan_error_recovery_tokens(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols);
static bool scan_active_tokens(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols);
static bool scan_type_name_open(TSLexer *lexer, const bool *valid_symbols);
static bool scan_cast_name(TSLexer *lexer, bool *platform);
static bool scan_type_name_operator(TSLexer *lexer, bool operand, bool platform);
static bool scan_line_marker_block(TSLexer *lexer);
static bool scan_conditional_body_open(CScanner *scanner, TSLexer *lexer);
static bool ends_conditional_arm(const char *word);
static bool scan_macro_line_end(const MacroLines *lines, TSLexer *lexer, const bool *valid_symbols);
static bool indexed_name_valid(const bool *valid_symbols);
static TSSymbol indexed_name_symbol(const CScanner *scanner, TSLexer *lexer, const bool *valid_symbols);
static bool scan_conditional_signatures_start(const CScanner *scanner, TSLexer *lexer, const bool *valid_symbols);
static bool scan_parenthesis_start(const WordLists *lists, TSLexer *lexer, const bool *valid_symbols);
static bool scan_block_marker_line(TSLexer *lexer);
static bool scan_block_call_line(TSLexer *lexer);
static bool scan_active_after_spacing(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols, bool consumed_backslash, const TSLexerCheckpoint *line_end);
static bool scan_macro_start(const MacroLines *lines, TSLexer *lexer, const bool *valid_symbols);
static bool scan_sizeof_close(TSLexer *lexer);
static bool scan_argument_or_directive(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols);
static inline bool operator_character(int32_t c);
static bool scan_lone_operator(TSLexer *lexer);
static bool scan_annotation_start(const Annotations *annotations, TSLexer *lexer, const bool *valid_symbols);
static bool active_token_can_start(CScanner *scanner, int32_t peeked, const bool *valid_symbols);
static inline bool signature_declarators_valid(const CScanner *scanner, const bool *valid_symbols);
static bool scan_non_declaration_tokens(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols);
static bool scan_hash_directive(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, bool error_recovery);
static bool scan_alternative_else_start(EmptyDirectives *state, TSLexer *lexer, const char *word, const TSLexerCheckpoint *start);
static bool scan_conditional_lookahead(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, const char *word, const TSLexerCheckpoint *group_start);
static bool scan_group_prefix(EmptyDirectives *state, TSLexer *lexer, const TSLexerCheckpoint *group_start, TSSymbol symbol);
static bool scan_conditional_marker(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, bool ifdef, const TSLexerCheckpoint *group_start);
static bool matches_conditional_group(EmptyDirectives *state, TSLexer *lexer, TSSymbol symbol, bool pragma, bool otherwise);
static bool scan_guarded_else_opener(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, const char *word);
static bool conditional_content_follows(EmptyDirectives *state, TSLexer *lexer, bool function_body);
static bool skip_conditional_trivia(TSLexer *lexer, const PragmaTrivia *trivia);
static bool skip_directive_line(EmptyDirectives *state, TSLexer *lexer);
static bool guarded_else_keyword(TSLexer *lexer);
static bool skip_conditional_directive(EmptyDirectives *state, TSLexer *lexer, unsigned *depth, bool allow_alternative);
static bool scan_declaration_tokens(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols, bool consumed_backslash, const TSLexerCheckpoint *header_line);
static bool scan_preproc_tokens(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols);
static bool is_c_space(int32_t c);
static bool starts_macro_scan(int32_t c, bool consumed_backslash);
static inline bool starts_annotation(int32_t c, const bool *valid_symbols);

void *tree_sitter_c_external_scanner_create(void) {
    return calloc(1, sizeof(CScanner));
}

void tree_sitter_c_external_scanner_destroy(void *payload) {
    CScanner *scanner = payload;
    EmptyDirectives *state = scanner_directives(scanner);
    if (!state) return;
    free(scanner->word_lists.items);
    free(scanner->macro_lines.items);
    free(scanner->macro_lines.calls.items);
    free(scanner->macro_lines.objects.items);
    free(scanner->annotations.pointers.run.items);
    free(scanner->annotations.trailing.run.items);
    free(scanner->annotations.suffix.starts.items);
    free(scanner->annotations.strings.groups.items);
    free(scanner->annotations.operands.items);
    free(scanner->annotations.blocks.names.items);
    free(scanner->annotations.specifiers.run.items);
    free(scanner->signature_groups.items);
    free(scanner->braced_signatures.items);
    free(scanner->signature_declarators.items);
    free(scanner->table_rows.items);
    free(scanner->annotation_markers.items);
    empty_directives_release(state);
    macro_proof_destroy(&scanner->proof_memo);
    macro_proof_destroy(&scanner->declaration_tails[0]);
    macro_proof_destroy(&scanner->declaration_tails[1]);
    free(scanner);
}

enum { SERIALIZED_READY = 1, SERIALIZED_ANCHORED = 2, SERIALIZED_INDEXED = 4, SERIALIZED_WORDS = 8 };

unsigned tree_sitter_c_external_scanner_serialize(void *payload, char *buffer) {
    const EmptyDirectives *state = scanner_directives(payload);
    buffer[0] = state ? (state->ready ? SERIALIZED_READY : 0) | (state->anchored ? SERIALIZED_ANCHORED : 0) | (((CScanner *)payload)->indexed_rows ? SERIALIZED_INDEXED : 0) | (((CScanner *)payload)->indexed_words ? SERIALIZED_WORDS : 0) : 0;
    return 1;
}

void tree_sitter_c_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    CScanner *scanner = payload;
    EmptyDirectives *state = scanner_directives(scanner);
    if (!state) return;
    scanner->indexed_words = length && (buffer[0] & SERIALIZED_WORDS);
    scanner->indexed_rows = length && (buffer[0] & SERIALIZED_INDEXED);
    state->ready = length && (buffer[0] & SERIALIZED_READY);
    state->anchored = length && (buffer[0] & SERIALIZED_ANCHORED);
}

static bool initialize_word_lists(CScanner *scanner, TSLexer *lexer) {
    TSLexerCheckpoint start;
    lexer->get_checkpoint(lexer, &start);
    if (!scanner->collected_words) collect_word_lists(&scanner->word_lists, &scanner->macro_lines, &scanner->annotations, lexer);
    scanner->indexed_words = scanner->collected_words = true;
    lexer->mark_end_at(lexer, &start);
    lexer->result_symbol = WORD_MACRO_CONTEXT;
    return true;
}

static bool initialize_table_rows(CScanner *scanner, TSLexer *lexer) {
    TSLexerCheckpoint start;
    lexer->get_checkpoint(lexer, &start);
    if (!scanner->collected_rows) {
        SignatureGroups index = {
            .groups = &scanner->signature_groups,
            .declarators = &scanner->signature_declarators,
            .braced = &scanner->braced_signatures,
        };
        collect_table_rows(&scanner->table_rows, &scanner->annotation_markers, index, &scanner->directives, lexer);
    }
    scanner->collected_rows = scanner->indexed_rows = true;
    lexer->mark_end_at(lexer, &start);
    lexer->result_symbol = TABLE_ROWS_CONTEXT;
    return true;
}

// code-gauge-allow functionCognitiveComplexity -- Full-parse initialization, old-style lookahead and fast scanning share the same lexer cursor.
bool tree_sitter_c_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    CScanner *scanner = payload;
    EmptyDirectives *state = scanner_directives(scanner);
    if (!in_error_recovery(valid_symbols)) {
        if (valid_symbols[SHARED_IF_START]) {
            lexer->result_symbol = SHARED_IF_START;
            return true;
        }
        if ((valid_symbols[MACRO_LINE_ENDING] || valid_symbols[MACRO_LINE_BODY_START]) && scan_macro_line_end(&scanner->macro_lines, lexer, valid_symbols)) return true;
        if (valid_symbols[WORD_MACRO_CONTEXT] && state && state->ready && !scanner->indexed_words) return initialize_word_lists(scanner, lexer);
        if (valid_symbols[TABLE_ROWS_CONTEXT] && state && state->ready && !scanner->indexed_rows)
            return initialize_table_rows(scanner, lexer);
        if (valid_symbols[OLD_STYLE_BODY_SEMICOLON]) return scan_old_style_body_semicolon(lexer, state);
        if (valid_symbols[OLD_STYLE_DECLARATIONS_START] || valid_symbols[TYPED_OLD_STYLE_DECLARATIONS_START])
            return scan_old_style_declarations_start(lexer, state, valid_symbols);
    }
    int32_t look = lexer->lookahead;
    if (look > 0 && look < 0x80 && look != '\\' && state && state->ready && !state->starts && !state->failed &&
        !any_preproc_body_valid(valid_symbols) && !valid_symbols[HEADER_MARKER_LINE] && !valid_symbols[INITIALIZER_MACRO_END]) {
        if (look == ' ' || (uint32_t)(look - '\t') < 5) {
            return scan_c_token_spaced_fast(scanner, lexer, valid_symbols);
        }
        if (!can_start_spaced_c_token((uint32_t)look, scanner, valid_symbols)) return false;
    }
    return scan_c_token_slow(scanner, lexer, valid_symbols);
}

// code-gauge-allow functionCognitiveComplexity -- Pragma and declaration lookahead share the token cursor.
static bool scan_old_style_declarations_start(TSLexer *lexer, EmptyDirectives *state, const bool *valid_symbols) {
    bool consumed_backslash = false;
    skip_leading_spaces_and_splices(lexer, is_c_space, NULL, &consumed_backslash);
    if (consumed_backslash || lexer->lookahead == '/') return false;
    lexer->mark_end(lexer);
    lexer->result_symbol = valid_symbols[OLD_STYLE_DECLARATIONS_START] ? OLD_STYLE_DECLARATIONS_START : TYPED_OLD_STYLE_DECLARATIONS_START;
    char word[16] = {0};
    MacroName first = {.word = word, .capacity = sizeof(word) - 1, .ascii = true, .lookahead_only = true, .preserve_end = true};
    if (!scan_macro_name(lexer, &first)) return false;
    if (first.ascii && !strcmp(word, "_Pragma") && valid_symbols[PRAGMA_OPERATOR] &&
        empty_directives_pragma_possible(state) &&
        scan_pragma_suffix_end_with(lexer, true, &(PragmaTrivia){empty_directives_skip, state})) {
        lexer->result_symbol = PRAGMA_OPERATOR;
        return true;
    }
    if (first.ascii && (!strcmp(word, "register") ||
        (macro_keyword_categories(word) & WORD_TAGGED_TYPE))) return true;
    if (first.ascii && (!strcmp(word, "extern") || !strcmp(word, "typedef"))) return false;
    if (!scan_pragma_spacing(lexer)) return true;
    char modifier[32] = {0};
    MacroName second = {.word = modifier, .capacity = sizeof(modifier) - 1, .ascii = true, .lookahead_only = true, .preserve_end = true};
    if (!scan_macro_name(lexer, &second) || !scan_pragma_spacing(lexer) || lexer->lookahead != '(') return true;
    if (second.ascii && (!strcmp(modifier, "__attribute__") || !strcmp(modifier, "__attribute") || !strcmp(modifier, "register") ||
        (macro_keyword_categories(modifier) & (WORD_TYPE_QUALIFIER | WORD_TYPE)))) return true;
    lexer->advance(lexer, false);
    return !scan_pragma_spacing(lexer) || lexer->lookahead != '(';
}

static bool scan_old_style_body_semicolon(TSLexer *lexer, EmptyDirectives *state) {
    bool consumed_backslash = false;
    skip_leading_spaces_and_splices(lexer, is_c_space, NULL, &consumed_backslash);
    if (consumed_backslash) return false;
    if (lexer->lookahead != ';') return false;
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    lexer->result_symbol = OLD_STYLE_BODY_SEMICOLON;
    while (scan_pragma_spacing(lexer)) {
        if (lexer->lookahead == '{') return true;
        if (lexer->lookahead == '_') {
            if (!scan_pragma_word(lexer) || !scan_pragma_suffix_end_with(lexer, false, &(PragmaTrivia){empty_directives_skip, state})) return false;
            continue;
        }
        if (lexer->lookahead != '#') return false;
        lexer->advance(lexer, false);
        if (!skip_directive_line(state, lexer)) return false;
    }
    return false;
}

static bool parenthesis_start_valid(const bool *valid_symbols) {
    return valid_symbols[SHARED_PARAMETERS_START] || valid_symbols[MACRO_WORDS_OPEN] ||
        valid_symbols[VALUE_GROUP_OPEN] || valid_symbols[STATEMENT_ARGUMENTS_OPEN] ||
        valid_symbols[TYPE_NAME_CAST_OPEN] || valid_symbols[TYPE_NAME_OPERAND_OPEN];
}

static inline bool can_start_spaced_c_token(uint32_t c, const CScanner *scanner, const bool *valid_symbols) {
    const EmptyDirectives *state = &scanner->directives;
    if (c == ')') return valid_symbols[SIZEOF_CLOSE];
    if (c == '(') return parenthesis_start_valid(valid_symbols);
    if (c == '{') return valid_symbols[LINE_MARKER_BLOCK_START] || valid_symbols[CONDITIONAL_BODY_OPEN];
    if (c == '#') return valid_symbols[LONE_OPERATOR] || state->directive_starts.count > 0;
    if (c == '[') return valid_symbols[BRACED_MACRO_TYPE_START];
    if (valid_symbols[LONE_OPERATOR] && operator_character((int32_t)c)) return true;
    if (!((preproc_identifier_start_ascii[c / 64] >> (c % 64)) & 1)) return false;
    return indexed_name_valid(valid_symbols) || (valid_symbols[TABLE_ROW_NAME] && c >= 'A' && c <= 'Z') || any_attribute_valid(valid_symbols) || valid_symbols[BRACED_MACRO_TYPE_START] ||
        (c == '_' && valid_symbols[PRAGMA_OPERATOR] && state->pragmas) || starts_annotation((int32_t)c, valid_symbols) ||
        signature_declarators_valid(scanner, valid_symbols);
}

static SCANNER_NOINLINE bool scan_c_token_spaced_fast(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    int32_t peeked = peek_after_ascii_spaces(lexer);
    if (peeked > 0 && !can_start_spaced_c_token((uint32_t)peeked, scanner, valid_symbols)) return false;
    return scan_c_token_slow(scanner, lexer, valid_symbols);
}

static SCANNER_NOINLINE bool scan_c_token_slow(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    EmptyDirectives *state = scanner_directives(scanner);
    if (!valid_symbols[RAW_ARGUMENT_BOUNDARY] && only_extras_valid(state, valid_symbols)) return scan_extras(scanner, lexer, valid_symbols);
    if (state && !state->ready && valid_symbols[DIRECTIVE_CONTEXT]) return empty_directives_initialize(state, lexer, DIRECTIVE_CONTEXT);
    bool error_recovery = in_error_recovery(valid_symbols);
    if (scan_empty_directive_extra(state, lexer, valid_symbols, error_recovery)) return true;
    return error_recovery
        ? scan_error_recovery_tokens(state, lexer, valid_symbols)
        : scan_active_tokens(scanner, lexer, valid_symbols);
}

static bool scan_error_recovery_tokens(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols) {
    if (scan_recorded_directive_argument(state, lexer, UNTERMINATED_RAW_ARG, RAW_ARGUMENT_BOUNDARY, PREPROC_DIRECTIVE_ARG)) return true;
    if (scan_raw_boundary_end(state, lexer)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = PREPROC_NEWLINE;
        return true;
    }
    bool consumed_backslash = false;
    skip_leading_spaces_and_splices(lexer, is_c_space, NULL, &consumed_backslash);
    if (!consumed_backslash && lexer->lookahead == '#') return scan_hash_directive(state, lexer, valid_symbols, true);
    lexer->result_symbol = PRAGMA_OPERATOR;
    return !consumed_backslash && valid_symbols[PRAGMA_OPERATOR] && empty_directives_pragma_possible(state) &&
        scan_pragma_with(lexer, &(PragmaTrivia){empty_directives_skip, state});
}

static bool header_marker_line_end(TSLexer *lexer, bool enabled, TSLexerCheckpoint *end) {
    if (!enabled) return false;
    while (directive_horizontal(lexer->lookahead)) lexer->advance(lexer, true);
    if (!directive_newline(lexer->lookahead)) return false;
    lexer->get_checkpoint(lexer, end);
    return true;
}

static bool scan_active_tokens(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    EmptyDirectives *state = scanner_directives(scanner);
    if (!valid_symbols[PREPROC_NEWLINE] && empty_directives_at_line_end(state, lexer)) return false;
    if (any_preproc_body_valid(valid_symbols)) return scan_non_declaration_tokens(state, lexer, valid_symbols);
    TSLexerCheckpoint line_end;
    bool marker = header_marker_line_end(lexer, valid_symbols[HEADER_MARKER_LINE], &line_end);
    if (marker && scan_directive_argument_span(&scanner->annotation_markers, lexer, HEADER_MARKER_LINE, true)) {
        lexer->mark_start(lexer, &line_end);
        lexer->mark_end_at(lexer, &line_end);
        return true;
    }
    int32_t peeked = peek_after_ascii_spaces(lexer);
    if (peeked >= 0 && !valid_symbols[INITIALIZER_MACRO_END] && !active_token_can_start(scanner, peeked, valid_symbols)) return false;
    bool consumed_backslash = false;
    skip_leading_spaces_and_splices(lexer, is_c_space, NULL, &consumed_backslash);
    // A braced argument can still be a statement block while the same name or call admits a macro statement.
    if (valid_symbols[INITIALIZER_MACRO_END] && !valid_symbols[MACRO_LINE_ENDING] && !consumed_backslash &&
        (preproc_identifier_character(lexer->lookahead, true) || lexer->lookahead == '{')) {
        lexer->mark_end(lexer);
        lexer->result_symbol = INITIALIZER_MACRO_END;
        bool raw;
        return !scan_pragma_string_prefix(lexer, &raw) || lexer->lookahead != '"';
    }
    return scan_active_after_spacing(scanner, lexer, valid_symbols, consumed_backslash, marker ? &line_end : NULL);
}

static bool scan_active_after_spacing(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols, bool consumed_backslash, const TSLexerCheckpoint *line_end) {
    if (scan_annotation_start(&scanner->annotations, lexer, valid_symbols)) return true;
    if (scan_macro_start(&scanner->macro_lines, lexer, valid_symbols)) return true;
    const TSLexerCheckpoint *header_line = (uint32_t)(lexer->lookahead - 'A') < 26 ? line_end : NULL;
    if (consumed_backslash) return scan_declaration_tokens(scanner, lexer, valid_symbols, true, header_line);
    if (valid_symbols[LONE_OPERATOR] && operator_character(lexer->lookahead)) return scan_lone_operator(lexer);
    if (lexer->lookahead == ')' && valid_symbols[SIZEOF_CLOSE]) return scan_sizeof_close(lexer);
    if (lexer->lookahead == '(') return scan_parenthesis_start(&scanner->word_lists, lexer, valid_symbols);
    if (scan_conditional_signatures_start(scanner, lexer, valid_symbols)) return true;
    if (lexer->lookahead == '#') return scan_argument_or_directive(scanner_directives(scanner), lexer, valid_symbols);
    if (lexer->lookahead == '{' && valid_symbols[CONDITIONAL_BODY_OPEN]) return scan_conditional_body_open(scanner, lexer);
    if (lexer->lookahead == '{' && valid_symbols[LINE_MARKER_BLOCK_START]) return scan_line_marker_block(lexer);
    return scan_declaration_tokens(scanner, lexer, valid_symbols, false, header_line);
}

static bool scan_macro_start(const MacroLines *lines, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[MEMBER_MACRO_START] && annotation_run_at(&lines->calls, lexer)) lexer->result_symbol = MEMBER_MACRO_START;
    else if (valid_symbols[MACRO_OBJECT_START] && annotation_run_at(&lines->objects, lexer)) lexer->result_symbol = MACRO_OBJECT_START;
    else return false;
    lexer->mark_end(lexer);
    return true;
}

// Without a distinct close the lexer can shift the signed literal as the operand of a cast.
static bool scan_sizeof_close(TSLexer *lexer) {
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    if (lexer->lookahead != '-' && lexer->lookahead != '+') return false;
    lexer->advance(lexer, false);
    if (lexer->lookahead == '.') lexer->advance(lexer, false);
    lexer->result_symbol = SIZEOF_CLOSE;
    return lexer->lookahead >= '0' && lexer->lookahead <= '9';
}

static bool scan_argument_or_directive(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols) {
    if (!valid_symbols[LONE_OPERATOR] || empty_directives_at_start(state, lexer))
        return scan_hash_directive(state, lexer, valid_symbols, false);
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    lexer->result_symbol = LONE_OPERATOR;
    return lexer->lookahead != '#';
}

static inline bool operator_character(int32_t c) {
    return c > 0 && c < 0x80 && strchr("!%&*+-/<=>^|", c);
}

// An operator that is a whole macro argument, as in `g_assert_cmpint(a, <, b->c)` and `ATOMIC_OP(add, +=)`. What
// follows it decides, because arguments also start with an operator in `Q(/lib)` and `f(&&label)`.
static bool scan_lone_operator(TSLexer *lexer) {
    int32_t first = lexer->lookahead, last = first;
    bool doubled = false;
    lexer->advance(lexer, false);
    if (lexer->lookahead == first && strchr("&<>|", first)) {
        doubled = true;
        lexer->advance(lexer, false);
    }
    if (lexer->lookahead == '=' && !(doubled && strchr("&|", first))) {
        last = '=';
        lexer->advance(lexer, false);
    }
    if (last == '!' || last == '*') return false;  // `T(*)[2]` is a type.
    lexer->mark_end(lexer);
    lexer->result_symbol = LONE_OPERATOR;
    return scan_pragma_spacing(lexer) && (lexer->lookahead == ',' || lexer->lookahead == ')');
}

static bool scan_annotation_start(const Annotations *annotations, TSLexer *lexer, const bool *valid_symbols) {
    TSSymbol symbol = 0;
    if (valid_symbols[MARKED_POINTER_START] && annotation_run_at(&annotations->pointers.run, lexer)) symbol = MARKED_POINTER_START;
    else if (valid_symbols[TRAILING_ANNOTATION_START] && annotation_run_at(&annotations->trailing.run, lexer)) symbol = TRAILING_ANNOTATION_START;
    else if (valid_symbols[FUNCTION_SUFFIX_START] && annotation_run_at(&annotations->suffix.starts, lexer)) symbol = FUNCTION_SUFFIX_START;
    else if (valid_symbols[CONDITIONAL_STRING_START] && annotation_run_at(&annotations->strings.groups, lexer)) symbol = CONDITIONAL_STRING_START;
    else if (valid_symbols[OPERAND_GROUP_START] && operand_group_at(&annotations->operands, lexer)) symbol = OPERAND_GROUP_START;
    else if (valid_symbols[BLOCK_MARKER_START] && annotation_run_at(&annotations->blocks.names, lexer)) symbol = BLOCK_MARKER_START;
    else if (valid_symbols[SPECIFIER_ANNOTATION_START] && annotation_run_at(&annotations->specifiers.run, lexer)) symbol = SPECIFIER_ANNOTATION_START;
    else return false;
    lexer->mark_end(lexer);
    lexer->result_symbol = symbol;
    return true;
}

static bool scan_macro_line_end(const MacroLines *lines, TSLexer *lexer, const bool *valid_symbols) {
    MacroLineKind kind = macro_line_at(lines, lexer);
    if (kind == MACRO_LINE_NONE) return false;
    lexer->mark_end(lexer);
    lexer->result_symbol = kind == MACRO_LINE_BODY ? MACRO_LINE_BODY_START : MACRO_LINE_ENDING;
    return valid_symbols[lexer->result_symbol];
}

static bool scan_conditional_body_open(CScanner *scanner, TSLexer *lexer) {
    lexer->advance(lexer, false);
    TSLexerCheckpoint brace;
    lexer->get_checkpoint(lexer, &brace);
    if (!scan_pragma_spacing(lexer) || lexer->lookahead != '#' || !empty_directives_at_start(scanner_directives(scanner), lexer)) return false;
    char word[10];
    uint32_t end;
    if (!empty_directives_scan_word(lexer, word, sizeof word, &end)) return false;
    lexer->mark_end_at(lexer, &brace);
    lexer->result_symbol = CONDITIONAL_BODY_OPEN;
    return ends_conditional_arm(word);
}

static bool ends_conditional_arm(const char *word) {
    return !strcmp(word, "else") || !strncmp(word, "elif", 4) || !strcmp(word, "endif");
}

static bool scan_conditional_signatures_start(const CScanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    const DirectiveSpans *starts = lexer->lookahead == '#' ? &scanner->signature_groups : &scanner->signature_declarators;
    if (!valid_symbols[CONDITIONAL_SIGNATURES_START] && !valid_symbols[BRACED_SIGNATURES_START]) return false;
    TSLexerCheckpoint start;
    lexer->get_checkpoint(lexer, &start);
    if (!(lexer->lookahead == '#' && valid_symbols[BRACED_SIGNATURES_START] &&
          scan_directive_argument_span(&scanner->braced_signatures, lexer, BRACED_SIGNATURES_START, true)) &&
        !(valid_symbols[CONDITIONAL_SIGNATURES_START] && scan_directive_argument_span(starts, lexer, CONDITIONAL_SIGNATURES_START, true))) return false;
    lexer->mark_end_at(lexer, &start);
    return true;
}

static bool scan_parenthesis_start(const WordLists *lists, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[SHARED_PARAMETERS_START]) {
        TSLexerCheckpoint start;
        lexer->get_checkpoint(lexer, &start);
        if (function_macro_modifier_balanced(lexer, '(', ')', NULL) && scan_pragma_spacing(lexer) &&
            (lexer->lookahead == ';' || lexer->lookahead == '(')) return false;  // The first list in `FUNC(name)(int x)` holds the name.
        lexer->mark_end_at(lexer, &start);
        lexer->result_symbol = SHARED_PARAMETERS_START;
        return true;
    }
    if (!parenthesis_start_valid(valid_symbols)) return false;
    WordListKind kind = word_list_at(lists, lexer, false);
    if (kind == WORD_LIST_NONE) return (valid_symbols[TYPE_NAME_CAST_OPEN] || valid_symbols[TYPE_NAME_OPERAND_OPEN]) && scan_type_name_open(lexer, valid_symbols);
    if (kind == WORD_LIST_HEADER && valid_symbols[MACRO_WORDS_OPEN]) lexer->result_symbol = MACRO_WORDS_OPEN;
    else if (kind == WORD_LIST_VALUE && valid_symbols[VALUE_GROUP_OPEN]) lexer->result_symbol = VALUE_GROUP_OPEN;
    else if (kind == WORD_LIST_STATEMENTS && valid_symbols[STATEMENT_ARGUMENTS_OPEN]) lexer->result_symbol = STATEMENT_ARGUMENTS_OPEN;
    else return false;
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    return true;
}

// Without a visible typedef, the _t convention helps distinguish casts like `(time_t)-1` from subtraction.
// Platform aliases lack that convention. Only use them for the dereference casts seen in the pinned files,
// since a broader guess would also reinterpret arithmetic, calls and sizeof operands.
static bool scan_type_name_open(TSLexer *lexer, const bool *valid_symbols) {
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    while (is_c_space(lexer->lookahead)) lexer->advance(lexer, false);
    if (!preproc_word(lexer->lookahead, false)) return false;
    bool operand = valid_symbols[TYPE_NAME_OPERAND_OPEN];
    bool platform;
    if (!scan_cast_name(lexer, &platform) || (platform && operand)) return false;
    while (is_c_space(lexer->lookahead)) lexer->advance(lexer, false);
    if (lexer->lookahead != ')') return false;
    do {
        lexer->advance(lexer, false);
    } while (is_c_space(lexer->lookahead));
    lexer->result_symbol = operand ? TYPE_NAME_OPERAND_OPEN : TYPE_NAME_CAST_OPEN;
    return scan_type_name_operator(lexer, operand, platform);
}

static bool scan_cast_name(TSLexer *lexer, bool *platform) {
    static const char *const aliases[] = {
        "DWORD", "LONG", "PBYTE", "UCHAR", "gconstpointer", "gpointer",
        "s64", "u32", "u64", "uInt", "u_char", "u_long", "u_short",
    };
    char word[sizeof("gconstpointer") + 1] = {0};
    size_t length = 0;
    int32_t before = 0, last = 0;
    for (; preproc_word(lexer->lookahead, true); lexer->advance(lexer, false)) {
        before = last;
        last = lexer->lookahead;
        if (length < sizeof word - 1) word[length++] = last < 128 ? (char)last : '?';
    }
    *platform = !(before == '_' && last == 't');
    return !*platform || function_macro_word_in(word, aliases, sizeof aliases / sizeof *aliases);
}

static bool scan_type_name_operator(TSLexer *lexer, bool operand, bool platform) {
    int32_t operator = lexer->lookahead;
    if (platform && operator != '*') return false;
    if (operator == '(' && !operand) return true;
    if (operator != '-' && operator != '+' && operator != '*' && operator != '&') return false;
    lexer->advance(lexer, false);
    // `->` and `-=` cannot start an operand. `&&`, `++` and `--` can, but follow a value more often.
    return lexer->lookahead != '>' && lexer->lookahead != '=' && (lexer->lookahead != operator || operator == '*');
}

static bool scan_line_marker_block(TSLexer *lexer) {
    lexer->mark_end(lexer);
    lexer->advance(lexer, false);
    if (!scan_block_marker_line(lexer) || !scan_block_call_line(lexer) || !scan_block_marker_line(lexer)) return false;
    while (is_c_space(lexer->lookahead)) lexer->advance(lexer, false);
    lexer->result_symbol = LINE_MARKER_BLOCK_START;
    return lexer->lookahead == '}';
}

static bool scan_block_marker_line(TSLexer *lexer) {
    while (is_c_space(lexer->lookahead)) lexer->advance(lexer, false);
    if (lexer->lookahead < 'A' || lexer->lookahead > 'Z') return false;
    do {
        lexer->advance(lexer, false);
    } while ((lexer->lookahead >= 'A' && lexer->lookahead <= 'Z') ||
        (lexer->lookahead >= '0' && lexer->lookahead <= '9') || lexer->lookahead == '_');
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
    return lexer->lookahead == '\r' || lexer->lookahead == '\n';
}

static bool scan_block_call_line(TSLexer *lexer) {
    while (is_c_space(lexer->lookahead)) lexer->advance(lexer, false);
    if (!preproc_word(lexer->lookahead, false)) return false;
    while (preproc_word(lexer->lookahead, true)) lexer->advance(lexer, false);
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, false);
    if (lexer->lookahead != '(') return false;
    int32_t last = 0;
    while (lexer->lookahead != '\r' && lexer->lookahead != '\n' && !pragma_eof(lexer)) {
        if (!is_c_space(lexer->lookahead)) last = lexer->lookahead;
        lexer->advance(lexer, false);
    }
    return last == ';';
}

static bool active_token_can_start(CScanner *scanner, int32_t peeked, const bool *valid_symbols) {
    EmptyDirectives *state = scanner_directives(scanner);
    bool ident = starts_macro_scan(peeked, false) &&
        (any_attribute_valid(valid_symbols) || signature_declarators_valid(scanner, valid_symbols) || valid_symbols[BRACED_MACRO_TYPE_START] ||
         (peeked == '_' && valid_symbols[PRAGMA_OPERATOR] && empty_directives_pragma_possible(state)));
    return ident || (peeked == ')' && valid_symbols[SIZEOF_CLOSE]) || (valid_symbols[LONE_OPERATOR] && operator_character(peeked)) || starts_annotation(peeked, valid_symbols) || ((indexed_name_valid(valid_symbols)) && starts_macro_scan(peeked, false)) || (peeked == '(' && parenthesis_start_valid(valid_symbols)) || (valid_symbols[TABLE_ROW_NAME] && peeked >= 'A' && peeked <= 'Z') || (peeked == '{' && (valid_symbols[LINE_MARKER_BLOCK_START] || valid_symbols[CONDITIONAL_BODY_OPEN])) || (peeked == '#' && (valid_symbols[LONE_OPERATOR] || empty_directives_has_directives(state))) ||
        (peeked == '[' && valid_symbols[BRACED_MACRO_TYPE_START]);
}

static inline bool any_preproc_body_valid(const bool *valid_symbols) {
    _Static_assert(PREPROC_FUNCTION_NAME - PREPROC_ARG == 4 && RAW_MACRO_TYPE_TAIL - GNU_RAW_STRING_BODY == 1,
        "preproc body tokens are contiguous");
    uint64_t head = 0;
    uint16_t raw = 0;
    memcpy(&head, valid_symbols + PREPROC_ARG, 5);
    memcpy(&raw, valid_symbols + GNU_RAW_STRING_BODY, 2);
    return (head | raw) != 0 || valid_symbols[RAW_ARGUMENT_BOUNDARY] || valid_symbols[TERMINATED_PREPROC_ARG] || valid_symbols[LITERAL_ATTRIBUTE_ARG];
}

static inline bool any_attribute_valid(const bool *valid_symbols) {
    return valid_symbols[FUNCTION_ATTRIBUTE_START] || valid_symbols[POST_TYPE_FUNCTION_ATTRIBUTE_SUFFIX] || valid_symbols[POST_TYPE_FUNCTION_ATTRIBUTE_START] || valid_symbols[BRACED_FUNCTION_ATTRIBUTE_START] || suffix_lookahead_valid(valid_symbols);
}

static inline bool suffix_lookahead_valid(const bool *valid_symbols) {
    return valid_symbols[GNU_SUFFIX_START] || valid_symbols[STRUCTURAL_GNU_SUFFIX_START] || valid_symbols[FUNCTION_ANNOTATION_START];
}

static inline bool signature_declarators_valid(const CScanner *scanner, const bool *valid_symbols) {
    return valid_symbols[CONDITIONAL_SIGNATURES_START] && scanner->signature_declarators.count;
}

static bool in_error_recovery(const bool *valid_symbols) {
    return valid_symbols[GNU_RAW_STRING_BODY] && valid_symbols[RAW_MACRO_TYPE_TAIL];
}

static bool only_extras_valid(const EmptyDirectives *state, const bool *valid_symbols) {
    static const uint8_t extras[24] = {
        [PRAGMA_OPERATOR] = 0xff,
        [CONDITIONAL_MARKER_IFDEF] = 0xff, [CONDITIONAL_MARKER_IFNDEF] = 0xff,
        [LEADING_CONDITIONAL_MARKER_IFDEF] = 0xff, [LEADING_CONDITIONAL_MARKER_IFNDEF] = 0xff,
        [DIRECTIVE_CONTEXT] = 0xff, [PREPROC_EMPTY] = 0xff,
        [PREPROC_INCLUDE] = 0xff, [PREPROC_DEFINE] = 0xff, [PREPROC_IF] = 0xff,
    };
    _Static_assert(DIRECTIVE_CONTEXT == 17 && TOKEN_COUNT == 82, "update the extras mask and scanner dispatch when changing external tokens");
    return !valid_symbols[SIZEOF_CLOSE] && !indexed_name_valid(valid_symbols) && !valid_symbols[MACRO_LINE_ENDING] && !valid_symbols[MACRO_LINE_BODY_START] && !valid_symbols[GUARDED_ARM_END] && !valid_symbols[SEPARATE_ELSE_START] && !valid_symbols[ALTERNATIVE_ELSE_START] && !parenthesis_start_valid(valid_symbols) && !valid_symbols[CONDITIONAL_SIGNATURES_START] && !valid_symbols[BRACED_SIGNATURES_START] && !valid_symbols[CONDITIONAL_BODY_START] && !suffix_lookahead_valid(valid_symbols) && !valid_symbols[MARKED_POINTER_START] && !valid_symbols[TRAILING_ANNOTATION_START] && !valid_symbols[CONDITIONAL_STRING_START] && !valid_symbols[OPERAND_GROUP_START] && !valid_symbols[LONE_OPERATOR] && !valid_symbols[BLOCK_MARKER_START] && !valid_symbols[MEMBER_MACRO_START] && !valid_symbols[MACRO_OBJECT_START] && !valid_symbols[INITIALIZER_MACRO_END] && !valid_symbols[TERMINATED_PREPROC_ARG] && !valid_symbols[LITERAL_ATTRIBUTE_ARG] && !valid_symbols[SPECIFIER_ANNOTATION_START] &&
        !valid_symbols[PREPROC_UNDEF] && !valid_symbols[LINE_MARKER_BLOCK_START] && !valid_symbols[CONDITIONAL_BODY_OPEN] && !valid_symbols[TABLE_ROW_NAME] && state && state->ready && empty_directives_only_valid(valid_symbols, extras, sizeof extras);
}

// Fails without consuming a character unless a directive or pragma can start here, since
// the lexer rereads from the start what a failed scan consumed.
static bool scan_extras(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    EmptyDirectives *state = scanner_directives(scanner);
    if (valid_symbols[PREPROC_EMPTY] && empty_directives_consume(lexer, state, true)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = PREPROC_EMPTY;
        return true;
    }
    bool allow_directive = empty_directives_has_directives(state);
    bool allow_pragma = valid_symbols[PRAGMA_OPERATOR] && state->pragmas;
    PeekExtrasKind kind = peek_extras_kind(lexer, allow_directive, allow_pragma);
    if (kind == PEEK_EXTRAS_NONE) return false;
    bool at_line_end = kind != PEEK_EXTRAS_DIRECTIVE && empty_directives_at_line_end(state, lexer);
    if (kind == PEEK_EXTRAS_PRAGMA && at_line_end) return false;
    bool consumed_backslash = false;
    skip_leading_spaces_and_splices(lexer, is_c_space, NULL, &consumed_backslash);
    if (!consumed_backslash && lexer->lookahead == '#') {
        return allow_directive && scan_hash_directive(state, lexer, valid_symbols, false);
    }
    if (!allow_pragma || at_line_end) return false;
    return scan_declaration_tokens(scanner, lexer, valid_symbols, consumed_backslash, NULL);
}

static bool scan_empty_directive_extra(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, bool error_recovery) {
    bool directive_body = !error_recovery && (valid_symbols[PREPROC_NEWLINE] || valid_symbols[PREPROC_LPAREN] ||
        valid_symbols[PREPROC_ARG] || valid_symbols[PREPROC_DIRECTIVE_ARG] || valid_symbols[GNU_RAW_STRING_BODY]);
    bool macro_name = !error_recovery && valid_symbols[PREPROC_FUNCTION_NAME];
    if (valid_symbols[PREPROC_EMPTY] && !macro_name && (!directive_body || lexer->lookahead == '#') &&
        empty_directives_consume(lexer, state, true)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = PREPROC_EMPTY;
        return true;
    }
    return false;
}

static bool scan_non_declaration_tokens(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[GNU_RAW_STRING_BODY]) {
        lexer->result_symbol = GNU_RAW_STRING_BODY;
        return scan_gnu_raw_string_token(lexer);
    }
    if (valid_symbols[RAW_MACRO_TYPE_TAIL]) {
        lexer->result_symbol = RAW_MACRO_TYPE_TAIL;
        return scan_raw_macro_type_tail(lexer, &(PragmaTrivia){empty_directives_skip, state});
    }
    if (valid_symbols[PREPROC_FUNCTION_NAME]) {
        lexer->result_symbol = PREPROC_FUNCTION_NAME;
        return scan_function_macro_name(lexer, valid_symbols[PRAGMA_OPERATOR], PRAGMA_OPERATOR);
    }
    return scan_preproc_tokens(state, lexer, valid_symbols);
}

// code-gauge-allow functionCognitiveComplexity -- Identifier, comments, and splices determine which directive token preserves its name.
static bool undef_has_single_name(TSLexer *lexer) {
    bool name = false, ended = false;
    for (;;) {
        int32_t c = lexer->lookahead;
        if (pragma_eof(lexer) || c == '\n' || c == '\r') return name;
        if (directive_horizontal(c)) {
            ended = name;
            lexer->advance(lexer, false);
        } else if (c == '/') {
            ended = name;
            if (!scan_pragma_comment(lexer)) return false;
        } else if (c == '\\') {
            lexer->advance(lexer, false);
            if (scan_preproc_newline(lexer, false)) continue;
            if (ended || !empty_directives_ucn_follows(lexer, name)) return false;
            name = true;
        } else {
            if (ended || !preproc_identifier_character(c, name)) return false;
            lexer->advance(lexer, false);
            name = true;
        }
    }
}

static bool scan_hash_directive(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, bool error_recovery) {
    TSLexerCheckpoint start;
    bool prefix = valid_symbols[CONDITIONAL_BODY_START] || valid_symbols[SEPARATE_ELSE_START] || valid_symbols[ALTERNATIVE_ELSE_START] || valid_symbols[GUARDED_ARM_END];
    if (prefix) lexer->get_checkpoint(lexer, &start);
    char word[10] = {0};
    uint32_t keyword_end = 0;
    bool at_start = empty_directives_at_start(state, lexer);
    if ((!at_start && !error_recovery) || !empty_directives_scan_word(lexer, word, sizeof word, &keyword_end)) return false;
    if (!at_start || !empty_directives_has_keyword_end(state, keyword_end)) {
        if (!error_recovery) return false;
        lexer->result_symbol = GNU_RAW_STRING_BODY;
        return true;
    }
    const TSLexerCheckpoint *group_start = prefix ? &start : NULL;
    if (!error_recovery && scan_conditional_lookahead(state, lexer, valid_symbols, word, group_start)) return true;
    if (strcmp(word, "undef") == 0 && valid_symbols[PREPROC_UNDEF] && !undef_has_single_name(lexer)) {
        lexer->result_symbol = directive_symbols.directive;
        return valid_symbols[lexer->result_symbol];
    }
    return empty_directives_select_symbol(word, &directive_symbols, valid_symbols, &lexer->result_symbol);
}

static bool scan_alternative_else_start(EmptyDirectives *state, TSLexer *lexer, const char *word, const TSLexerCheckpoint *start) {
    TSSymbol directive = empty_directives_keyword_symbol(word, &directive_symbols);
    return directive >= PREPROC_ELSE && directive <= PREPROC_ELIFNDEF &&
        scan_group_prefix(state, lexer, start, ALTERNATIVE_ELSE_START);
}

static bool scan_conditional_lookahead(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, const char *word, const TSLexerCheckpoint *group_start) {
    if (valid_symbols[GUARDED_ARM_END] && ends_conditional_arm(word)) {
        lexer->mark_end_at(lexer, group_start);
        lexer->result_symbol = GUARDED_ARM_END;
        return true;
    }
    if (word[0] == 'e') return valid_symbols[ALTERNATIVE_ELSE_START] && scan_alternative_else_start(state, lexer, word, group_start);
    if (!valid_symbols[CONDITIONAL_BODY_START] && !valid_symbols[SEPARATE_ELSE_START]) group_start = NULL;
    bool ifdef = strcmp(word, "ifdef") == 0;
    bool ifndef = strcmp(word, "ifndef") == 0;
    bool marker = ifdef ? valid_symbols[LEADING_CONDITIONAL_MARKER_IFDEF] || valid_symbols[CONDITIONAL_MARKER_IFDEF]
        : ifndef && (valid_symbols[LEADING_CONDITIONAL_MARKER_IFNDEF] || valid_symbols[CONDITIONAL_MARKER_IFNDEF]);
    if (marker) return scan_conditional_marker(state, lexer, valid_symbols, ifdef, group_start);
    if (!group_start) return scan_guarded_else_opener(state, lexer, valid_symbols, word);
    if (!ifdef && !ifndef && strcmp(word, "if") != 0) return false;
    return scan_group_prefix(state, lexer, group_start, valid_symbols[SEPARATE_ELSE_START] ? SEPARATE_ELSE_START : CONDITIONAL_BODY_START);
}

static bool scan_group_prefix(EmptyDirectives *state, TSLexer *lexer, const TSLexerCheckpoint *group_start, TSSymbol symbol) {
    TSLexerCheckpoint keyword;
    lexer->get_mark_end_checkpoint(lexer, &keyword);
    bool found = skip_directive_line(state, lexer) && matches_conditional_group(state, lexer, symbol, false, false);
    lexer->mark_end_at(lexer, found ? group_start : &keyword);
    lexer->result_symbol = symbol;
    return found;
}

// code-gauge-allow functionCognitiveComplexity -- The first word must decide between a marker, guarded else and function body before lookahead consumes it.
static bool scan_conditional_marker(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, bool ifdef, const TSLexerCheckpoint *group_start) {
    TSLexerCheckpoint end;
    lexer->get_mark_end_checkpoint(lexer, &end);
    const ConditionalMacroSymbols symbols = {
        .ifdef = CONDITIONAL_MARKER_IFDEF, .ifndef = CONDITIONAL_MARKER_IFNDEF,
        .leading_ifdef = LEADING_CONDITIONAL_MARKER_IFDEF, .leading_ifndef = LEADING_CONDITIONAL_MARKER_IFNDEF,
        .skip_empty = empty_directives_skip, .empty_context = state,
    };
    bool escaped = false;
    if (!conditional_macro_condition(lexer, &symbols, &escaped)) goto fallback;
    TSSymbol alternative = ifdef ? GUARDED_ELSE_IFDEF : GUARDED_ELSE_IFNDEF;
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    MacroName marker = {.word = word, .capacity = sizeof(word) - 1, .ascii = true};
    bool named = conditional_macro_word(lexer, &marker, escaped);
    bool pragma = marker.ascii && !strcmp(word, pragma_word);
    bool otherwise = marker.ascii && !strcmp(word, "else");
    if (named && !pragma && !otherwise) {
        if (scan_conditional_macro_after_marker(lexer, marker.ascii ? word : NULL, ifdef, &symbols, valid_symbols, escaped)) return true;
        goto fallback;
    }
    TSSymbol symbol = valid_symbols[SEPARATE_ELSE_START] ? SEPARATE_ELSE_START : group_start ? CONDITIONAL_BODY_START : alternative;
    if (!valid_symbols[symbol] || !matches_conditional_group(state, lexer, symbol, pragma, otherwise)) goto fallback;
    lexer->mark_end_at(lexer, group_start ? group_start : &end);
    lexer->result_symbol = symbol;
    return true;
fallback:
    lexer->mark_end_at(lexer, &end);
    return false;
}

static bool matches_conditional_group(EmptyDirectives *state, TSLexer *lexer, TSSymbol symbol, bool pragma, bool otherwise) {
    if (otherwise) return symbol != CONDITIONAL_BODY_START;
    const PragmaTrivia trivia = {empty_directives_skip, state};
    if (pragma && !scan_pragma_suffix_end_with(lexer, false, &trivia)) return false;
    // Scanning through nested groups at every arm would revisit each inner directive at every depth.
    if (symbol == SEPARATE_ELSE_START || symbol == ALTERNATIVE_ELSE_START) return skip_conditional_trivia(lexer, &trivia) && guarded_else_keyword(lexer);
    return conditional_content_follows(state, lexer, symbol == CONDITIONAL_BODY_START);
}

static bool scan_guarded_else_opener(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, const char *word) {
    TSSymbol symbol = strcmp(word, "if") == 0 ? GUARDED_ELSE_IF
        : strcmp(word, "ifdef") == 0 ? GUARDED_ELSE_IFDEF
        : strcmp(word, "ifndef") == 0 ? GUARDED_ELSE_IFNDEF
        : 0;
    if (!symbol || !valid_symbols[symbol]) return false;
    TSLexerCheckpoint end;
    lexer->get_mark_end_checkpoint(lexer, &end);
    bool found = skip_directive_line(state, lexer) && conditional_content_follows(state, lexer, false);
    lexer->mark_end_at(lexer, &end);
    lexer->result_symbol = symbol;
    return found;
}

static bool conditional_content_follows(EmptyDirectives *state, TSLexer *lexer, bool function_body) {
    const PragmaTrivia trivia = {empty_directives_skip, state};
    unsigned depth = 0;
    for (;;) {
        if (!skip_conditional_trivia(lexer, &trivia)) return false;
        if (lexer->lookahead != '#') break;
        if (!skip_conditional_directive(state, lexer, &depth, function_body) || !skip_directive_line(state, lexer)) return false;
    }
    return function_body ? lexer->lookahead == '{' : depth == 0 && guarded_else_keyword(lexer);
}

static bool skip_conditional_trivia(TSLexer *lexer, const PragmaTrivia *trivia) {
    while (scan_pragma_spacing_with(lexer, trivia)) {
        if (lexer->lookahead != '_') return true;
        if (!scan_pragma_with(lexer, trivia)) return false;
    }
    return false;
}

static bool guarded_else_keyword(TSLexer *lexer) {
    for (const char *keyword = "else"; *keyword; keyword++) {
        if (lexer->lookahead != *keyword) return false;
        lexer->advance(lexer, false);
    }
    return scan_preproc_splices(lexer) && !preproc_word(lexer->lookahead, true);
}

static bool skip_conditional_directive(EmptyDirectives *state, TSLexer *lexer, unsigned *depth, bool allow_alternative) {
    char word[10] = {0};
    uint32_t keyword_end = 0;
    if (!empty_directives_at_start(state, lexer) || !empty_directives_scan_word(lexer, word, sizeof word, &keyword_end) ||
        !empty_directives_has_keyword_end(state, keyword_end)) return false;
    if (strcmp(word, "if") == 0 || strcmp(word, "ifdef") == 0 || strcmp(word, "ifndef") == 0) {
        (*depth)++;
        return true;
    }
    bool ends = strcmp(word, "endif") == 0;
    if (!ends && strcmp(word, "else") != 0 && strncmp(word, "elif", 4) != 0) return true;
    if (*depth == 0) return allow_alternative && !ends;
    if (ends) (*depth)--;
    return true;
}

// Advances past the newline that ends the current directive, as the directive facts record it, so that comments,
// literals, and raw strings in the directive need no lexing here.
static bool skip_directive_line(EmptyDirectives *state, TSLexer *lexer) {
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t end = 0;
    if (!empty_directives_directive_end_after(state, position.bytes, &end)) return false;
    while (position.bytes < end) {
        if (pragma_eof(lexer)) return false;
        lexer->advance(lexer, false);
        lexer->get_position(lexer, &position);
    }
    return position.bytes == end;
}

// code-gauge-allow functionCognitiveComplexity -- This dispatch checks which declaration guards are valid.
static bool scan_declaration_tokens(CScanner *scanner, TSLexer *lexer, const bool *valid_symbols, bool consumed_backslash, const TSLexerCheckpoint *header_line) {
    EmptyDirectives *state = scanner_directives(scanner);
    int32_t c = lexer->lookahead;
    TSSymbol name_symbol = indexed_name_symbol(scanner, lexer, valid_symbols);
    if (name_symbol && valid_symbols[name_symbol]) {
        MacroName name = {0};
        lexer->result_symbol = name_symbol;
        return scan_macro_name_from(lexer, &name, false);
    }
    if (valid_symbols[TABLE_ROW_NAME] && c >= 'A' && c <= 'Z' && scan_directive_argument_span(&scanner->table_rows, lexer, TABLE_ROW_NAME, true)) return true;
    bool can_start_braced = valid_symbols[BRACED_MACRO_TYPE_START] &&
        ((!consumed_backslash && c == '[') || starts_macro_scan(c, consumed_backslash));
    if (!can_start_braced && !starts_macro_scan(c, consumed_backslash)) return false;
    static const TSSymbol attribute_tokens[] = {
        FUNCTION_ATTRIBUTE_START, POST_TYPE_FUNCTION_ATTRIBUTE_SUFFIX, POST_TYPE_FUNCTION_ATTRIBUTE_START,
        BRACED_FUNCTION_ATTRIBUTE_START,
    };
    const MacroAttributeSymbols symbols = {
        .trivia = {empty_directives_skip, state},
        .proof_memo = scanner ? &scanner->proof_memo : NULL,
        .tail_memo = scanner ? &scanner->declaration_tails[valid_symbols[BRACED_FUNCTION_ATTRIBUTE_START]] : NULL,
        .pragma = PRAGMA_OPERATOR,
        .allow_pragma = valid_symbols[PRAGMA_OPERATOR],
        .braced_start = BRACED_FUNCTION_ATTRIBUTE_START,
        .allow_braced_start = valid_symbols[BRACED_FUNCTION_ATTRIBUTE_START],
        .structural_gnu_suffix = valid_symbols[STRUCTURAL_GNU_SUFFIX_START],
        .annotation_start = valid_symbols[FUNCTION_ANNOTATION_START] ? FUNCTION_ANNOTATION_START : 0,
        .header_line = header_line,
        .header_line_symbol = HEADER_MARKER_LINE,
    };
    if (can_start_braced) {
        lexer->result_symbol = BRACED_MACRO_TYPE_START;
        return scan_braced_macro_type_start_from(lexer, consumed_backslash, &symbols, NULL, 0);
    }
    for (unsigned i = 0; i < sizeof(attribute_tokens) / sizeof(attribute_tokens[0]); i++) {
        TSSymbol token = attribute_tokens[i];
        if (!valid_symbols[token]) continue;
        lexer->result_symbol = token;
        return scan_function_attribute_guard_from(lexer,
            token == FUNCTION_ATTRIBUTE_START || token == POST_TYPE_FUNCTION_ATTRIBUTE_START,
            token != FUNCTION_ATTRIBUTE_START, consumed_backslash, &symbols);
    }
    if (suffix_lookahead_valid(valid_symbols)) {
        lexer->result_symbol = symbols.structural_gnu_suffix ? STRUCTURAL_GNU_SUFFIX_START :
            valid_symbols[GNU_SUFFIX_START] ? GNU_SUFFIX_START : 0;
        return function_macro_suffix_start(lexer, consumed_backslash, &symbols);
    }
    if (consumed_backslash) return false;
    return scan_preproc_tokens(state, lexer, valid_symbols);
}

static bool indexed_name_valid(const bool *valid_symbols) {
    return valid_symbols[WORD_TYPE_NAME] || valid_symbols[GROUPED_CALL_NAME] || valid_symbols[PARAMETER_WRAPPER_NAME] || valid_symbols[WRAPPED_NAME];
}

static TSSymbol indexed_name_symbol(const CScanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    if (!indexed_name_valid(valid_symbols)) return 0;
    switch (word_list_at(&scanner->word_lists, lexer, true)) {
        case WORD_LIST_WRAPPED_NAME: return WRAPPED_NAME;
        case WORD_LIST_PARAMETERS: return PARAMETER_WRAPPER_NAME;
        case WORD_LIST_TYPE: return WORD_TYPE_NAME;
        case WORD_LIST_EXPRESSION: return GROUPED_CALL_NAME;
        default: return 0;
    }
}

static bool scan_argument_bounds(const EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols, TSSymbol argument, bool valid) {
    // Recovery ends a malformed macro at its boundary. A parse branch that would continue the macro onto the next line
    // instead receives the newline as an unexpected token, which leaves it to the branch with the missing quote.
    if ((valid_symbols[PREPROC_NEWLINE] || valid) && scan_raw_boundary_end(state, lexer)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = PREPROC_NEWLINE;
        return true;
    }
    TSSymbol invalid = valid_symbols[UNTERMINATED_RAW_ARG] ? UNTERMINATED_RAW_ARG : 0;
    TSSymbol boundary = valid_symbols[RAW_ARGUMENT_BOUNDARY] ? RAW_ARGUMENT_BOUNDARY : 0;
    return scan_recorded_directive_argument(state, lexer, invalid, boundary, valid ? argument : 0);
}

static bool scan_preproc_argument(TSLexer *lexer, bool consumed_backslash, PreprocArgumentMode mode,
                                  TSSymbol fallback, const bool *valid_symbols) {
    PreprocArgument arg = {.attribute.phase = consumed_backslash || !valid_symbols[LITERAL_ATTRIBUTE_ARG]
        ? ATTRIBUTE_INVALID : ATTRIBUTE_KEYWORD};
    if (!scan_preproc_arg(lexer, consumed_backslash, mode, &arg)) return false;
    if (arg.attribute.phase == ATTRIBUTE_COMPLETE) lexer->result_symbol = LITERAL_ATTRIBUTE_ARG;
    else if (arg.ends_semicolon && valid_symbols[TERMINATED_PREPROC_ARG]) lexer->result_symbol = TERMINATED_PREPROC_ARG;
    else if (valid_symbols[fallback]) lexer->result_symbol = fallback;
    else return false;
    return true;
}

// code-gauge-allow functionCognitiveComplexity -- External-token validity selects one preprocessor lexing mode and preserves its token range.
// code-gauge-allow functionNcss -- External-token validity selects one preprocessor lexing mode and preserves its token range.
static bool scan_preproc_tokens(EmptyDirectives *state, TSLexer *lexer, const bool *valid_symbols) {
    bool directive_text = !valid_symbols[PREPROC_ARG] && valid_symbols[PREPROC_DIRECTIVE_ARG];
    PreprocArgumentMode argument_mode = preproc_argument_mode(
        valid_symbols[PREPROC_ARG], valid_symbols[PREPROC_DIRECTIVE_ARG], valid_symbols[PREPROC_LPAREN]);
    TSSymbol argument_symbol = directive_text ? PREPROC_DIRECTIVE_ARG : PREPROC_ARG;
    bool argument_valid = valid_symbols[PREPROC_ARG] || directive_text;
    bool terminated_valid = valid_symbols[TERMINATED_PREPROC_ARG];
    bool attribute_valid = valid_symbols[LITERAL_ATTRIBUTE_ARG];
    bool any_argument_valid = argument_valid || terminated_valid || attribute_valid;
    if (scan_argument_bounds(state, lexer, valid_symbols, argument_symbol, argument_valid)) return true;
    while (valid_symbols[PREPROC_LPAREN] && lexer->lookahead == '\\') {
        lexer->advance(lexer, true);
        if (!scan_preproc_newline(lexer, true)) return false;
    }
    if (valid_symbols[PREPROC_LPAREN] && lexer->lookahead == '(') {
        lexer->advance(lexer, false);
        lexer->mark_end(lexer);
        lexer->result_symbol = PREPROC_LPAREN;
        return true;
    }
    if (valid_symbols[PREPROC_NEWLINE]) {
        for (;;) {
            while (pragma_space(lexer->lookahead) && lexer->lookahead != '\n' && lexer->lookahead != '\r') {
                lexer->advance(lexer, true);
            }
            if (lexer->lookahead != '\\') break;
            lexer->advance(lexer, false);
            lexer->mark_end(lexer);
            if (!scan_preproc_newline(lexer, true)) {
                return any_argument_valid && scan_preproc_argument(
                    lexer, true, argument_mode, argument_symbol, valid_symbols);
            }
        }
        if (pragma_eof(lexer) || scan_preproc_newline(lexer, false)) {
            lexer->mark_end(lexer);
            lexer->result_symbol = PREPROC_NEWLINE;
            return true;
        }
    }
    if (any_argument_valid) {
        return scan_preproc_argument(lexer, false, argument_mode, argument_symbol, valid_symbols);
    }
    lexer->result_symbol = PRAGMA_OPERATOR;
    return valid_symbols[PRAGMA_OPERATOR] && empty_directives_pragma_possible(state) &&
        scan_pragma_with(lexer, &(PragmaTrivia){empty_directives_skip, state});
}

static bool is_c_space(int32_t c) {
    return c == ' ' || (uint32_t)(c - '\t') <= '\r' - '\t';
}

static bool starts_macro_scan(int32_t c, bool consumed_backslash) {
    if (consumed_backslash) return true;
    if (c < 0) return false;
    if (c < 0x80) return c == '\\' || ((preproc_identifier_start_ascii[c / 64] >> (c % 64)) & 1);
    return preproc_identifier_character(c, false);
}

static EmptyDirectives *scanner_directives(CScanner *scanner) {
    return scanner ? &scanner->directives : NULL;
}

static inline bool starts_annotation(int32_t c, const bool *valid_symbols) {
    bool any_name = valid_symbols[TRAILING_ANNOTATION_START] || valid_symbols[FUNCTION_SUFFIX_START] || valid_symbols[MEMBER_MACRO_START] || valid_symbols[BLOCK_MARKER_START] || valid_symbols[SPECIFIER_ANNOTATION_START] || valid_symbols[MACRO_OBJECT_START];
    if ((uint32_t)(c - 'a') < 26) return any_name;
    // A negative peek stops at a line splice or a non-ASCII unit.
    return (valid_symbols[MARKED_POINTER_START] || any_name) && (c < 0 || c == '_' || c == '/' || c == '\\' || (uint32_t)(c - 'A') < 26);
}
