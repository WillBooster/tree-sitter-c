#ifndef TREE_SITTER_C_MARKED_POINTER_H_
#define TREE_SITTER_C_MARKED_POINTER_H_

#include "directiveFacts.h"
#include "functionMacro.h"

// What precedes a name; MARKER_AFTER_MACRO covers a macro-cased name and a closed group such as `_In_reads_(n)`.
typedef enum { MARKER_AFTER_OTHER, MARKER_AFTER_PREFIX, MARKER_AFTER_MACRO, MARKER_AFTER_STAR } MarkerContext;

// Positions of the names that mark a pointer, as `CALLBACK` in `T (CALLBACK *f)(int)` and `__user` in `char __user *p`.
// The entries after `confirmed` belong to a run of names that no `*` ends yet.
typedef struct {
    uint32_t *items;
    uint32_t count, capacity, confirmed;
    MarkerContext context;
} MarkedPointers;

static MarkerContext marker_context_after(const char *word, unsigned keyword);
static bool marker_spelling(const char *word, MarkerContext before);

static bool marker_call_modifier(const char *word) {
    static const char *const modifiers[] = {
        "__cdecl", "__clrcall", "__fastcall", "__stdcall", "__thiscall", "__vectorcall",
    };
    return function_macro_word_in(word, modifiers, sizeof modifiers / sizeof *modifiers);
}

// Whether `word` is spelled as a type, as `__u32`, `__le16` and `__kernel_time_t`.
static bool marker_type_spelling(const char *word) {
    size_t length = strlen(word);
    return length > 2 && ((word[length - 1] >= '0' && word[length - 1] <= '9') || !strcmp(word + length - 2, "_t"));
}

// Whether `word` is macro-cased, as MACRO_CASE_IDENTIFIER in grammar.js.
static bool marker_macro_case(const char *word) {
    for (const char *c = word; *c; c++) {
        if (*c >= 'a' && *c <= 'z') return false;
    }
    return *word;
}

// In two adjacent macro-cased names the second one is the type, as in `API HANDLE *p`, unless it is one of these.
static bool marker_after_macro(const char *word) {
    static const char *const markers[] = {"CONST", "FAR", "HUGE", "NEAR", "UNALIGNED"};
    return function_macro_word_in(word, markers, sizeof markers / sizeof *markers);
}

// `word` is empty for a name that is not ASCII.
static void marked_pointer_name(MarkedPointers *markers, uint32_t position, const char *word) {
    // One calling convention may stand between the markers and `*`, as pointerDeclaratorHead allows.
    if (marker_call_modifier(word)) return;
    unsigned keyword = macro_keyword_categories(word);
    MarkerContext before = markers->context, after = marker_context_after(word, keyword);
    // No type follows a star and its qualifiers, as in `T *const __user *p`.
    if (after == MARKER_AFTER_PREFIX && before == MARKER_AFTER_STAR) return;
    markers->context = after;
    if (keyword || before == MARKER_AFTER_PREFIX || after == MARKER_AFTER_PREFIX || !marker_spelling(word, before)) {
        markers->count = markers->confirmed;
        return;
    }
    if (directive_grow_items((void **)&markers->items, markers->count, &markers->capacity, sizeof(*markers->items))) {
        markers->items[markers->count++] = position;
    }
}

static MarkerContext marker_context_after(const char *word, unsigned keyword) {
    // A type can follow these, so the next name is that type, as `SSL` in `const SSL *ssl`.
    if ((keyword & (WORD_TYPE_PREFIX_MODIFIER | WORD_TAGGED_TYPE)) || !strcmp(word, "typedef")) return MARKER_AFTER_PREFIX;
    if (keyword || !*word) return MARKER_AFTER_OTHER;
    // SAL annotations and similar macros, such as `_Out_`, end in an underscore.
    if (word[strlen(word) - 1] == '_') return MARKER_AFTER_PREFIX;
    return marker_macro_case(word) ? MARKER_AFTER_MACRO : MARKER_AFTER_OTHER;
}

static bool marker_spelling(const char *word, MarkerContext before) {
    if (word[0] == '_' && word[1] == '_') return !marker_type_spelling(word);
    return marker_macro_case(word) && (before != MARKER_AFTER_MACRO || marker_after_macro(word));
}

static void marked_pointer_punctuation(MarkedPointers *markers, int32_t c) {
    markers->context = c == ')' ? MARKER_AFTER_MACRO : c == '*' ? MARKER_AFTER_STAR : MARKER_AFTER_OTHER;
    if (c == '*') markers->confirmed = markers->count;
    else markers->count = markers->confirmed;
}

static bool marked_pointer_at(const MarkedPointers *markers, TSLexer *lexer) {
    if (!markers->confirmed) return false;
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = 0, high = markers->confirmed;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (markers->items[mid] == position.bytes) return true;
        if (markers->items[mid] < position.bytes) low = mid + 1;
        else high = mid;
    }
    return false;
}

#endif
