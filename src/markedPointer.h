#ifndef TREE_SITTER_C_MARKED_POINTER_H_
#define TREE_SITTER_C_MARKED_POINTER_H_

#include "pragma.h"

typedef struct {
    char text[16];
    unsigned length;
    bool lowercase;
} MarkerWord;

static bool scan_marker_word(TSLexer *lexer, const PragmaTrivia *trivia, MarkerWord *word);
static bool scan_marker_name(TSLexer *lexer, MarkerWord *word);
static bool marker_spelling(const MarkerWord *word);
static bool marker_call_modifier(const MarkerWord *word);

static const char *const marker_call_modifiers[] = {
    "__cdecl", "__clrcall", "__stdcall", "__fastcall", "__thiscall", "__vectorcall",
};

// Whether a marker and `*` follow. A marker is macro-cased (MACRO_CASE_IDENTIFIER in grammar.js) or starts with `__`,
// other than the calling conventions and `__based` that start an ordinary pointer; one calling convention may follow
// it, as pointerDeclaratorHead allows.
static bool marked_pointer_follows(TSLexer *lexer, const PragmaTrivia *trivia) {
    MarkerWord word;
    if (!scan_marker_word(lexer, trivia, &word) || !marker_spelling(&word)) return false;
    if (!scan_marker_word(lexer, trivia, &word)) return false;
    if (word.length && (!marker_call_modifier(&word) || !scan_marker_word(lexer, trivia, &word) || word.length)) {
        return false;
    }
    return lexer->lookahead == '*';
}

// Reads the next word after spacing, comments, splices and pragma operators; an empty word stops at another token.
static bool scan_marker_word(TSLexer *lexer, const PragmaTrivia *trivia, MarkerWord *word) {
    for (;;) {
        if (!scan_pragma_spacing_with(lexer, trivia) || !scan_marker_name(lexer, word)) return false;
        if (strcmp(word->text, pragma_word) != 0) return true;
        if (!scan_pragma_suffix_end_with(lexer, false, trivia)) return false;
    }
}

static bool scan_marker_name(TSLexer *lexer, MarkerWord *word) {
    *word = (MarkerWord){0};
    for (;;) {
        if (!scan_preproc_splices(lexer)) return false;
        int32_t c = lexer->lookahead;
        bool lower = (uint32_t)(c - 'a') < 26;
        bool digit = (uint32_t)(c - '0') < 10;
        if (c != '_' && !lower && (uint32_t)(c - 'A') >= 26 && !(digit && word->length)) return true;
        if (word->length < sizeof word->text - 1) word->text[word->length] = (char)c;
        word->length++;
        word->lowercase |= lower;
        lexer->advance(lexer, false);
    }
}

static bool marker_spelling(const MarkerWord *word) {
    if (word->length >= 2 && word->text[0] == '_' && word->text[1] == '_') {
        return !marker_call_modifier(word) && strcmp(word->text, "__based") != 0;
    }
    return word->length && !word->lowercase && strcmp(word->text, "NULL") != 0;
}

static bool marker_call_modifier(const MarkerWord *word) {
    for (size_t i = 0; i < sizeof marker_call_modifiers / sizeof *marker_call_modifiers; i++) {
        if (strcmp(word->text, marker_call_modifiers[i]) == 0) return true;
    }
    return false;
}

#endif
