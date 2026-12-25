#ifndef TREE_SITTER_C_MARKED_POINTER_H_
#define TREE_SITTER_C_MARKED_POINTER_H_

#include "directiveFacts.h"
#include "functionMacro.h"

// What precedes a name; MARKER_AFTER_MACRO covers a macro-cased name and a closed group such as `_In_reads_(n)`.
typedef enum { MARKER_AFTER_OTHER, MARKER_AFTER_PREFIX, MARKER_AFTER_MACRO } MarkerContext;

// Positions of the names that mark a pointer, as `CALLBACK` in `T (CALLBACK *f)(int)` and `__user` in `char __user *p`.
// The entries after `confirmed` belong to a run of names that no `*` ends yet.
typedef struct {
    uint32_t *items;
    uint32_t count, capacity, confirmed;
    MarkerContext context;
} MarkedPointers;

static bool marker_call_modifier(const char *word) {
    static const char *const modifiers[] = {
        "__cdecl", "__clrcall", "__fastcall", "__stdcall", "__thiscall", "__vectorcall",
    };
    return function_macro_word_in(word, modifiers, sizeof modifiers / sizeof *modifiers);
}

// Keywords that a type can follow, so the next name is that type, as `SSL` in `const SSL *ssl`.
static bool marker_type_prefix(const char *word) {
    static const char *const prefixes[] = {
        "_Atomic",      "_Noreturn",     "_Thread_local", "__based",      "__complex__",  "__const",    "__const__",
        "__extension__", "__forceinline", "__inline",      "__inline__",   "__ptr32",      "__ptr64",    "__restrict",
        "__restrict__", "__sptr",        "__thread",      "__unaligned",  "__uptr",       "__volatile", "__volatile__",
        "auto",         "const",         "constexpr",     "enum",         "extern",       "inline",     "register",
        "restrict",     "static",        "struct",        "thread_local", "typedef",      "union",      "volatile",
    };
    return function_macro_word_in(word, prefixes, sizeof prefixes / sizeof *prefixes);
}

// Whether `word` is macro-cased, as MACRO_CASE_IDENTIFIER in grammar.js.
static bool marker_macro_case(const char *word) {
    if (!strcmp(word, "NULL")) return false;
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
    MarkerContext context = markers->context;
    // SAL annotations and similar macros, such as `_Out_`, end in an underscore.
    bool prefix = marker_type_prefix(word) || (*word && word[strlen(word) - 1] == '_');
    bool macro_case = marker_macro_case(word);
    markers->context = prefix ? MARKER_AFTER_PREFIX : macro_case ? MARKER_AFTER_MACRO : MARKER_AFTER_OTHER;
    bool marker = word[0] == '_' && word[1] == '_' ? !prefix
                                                   : macro_case && (context != MARKER_AFTER_MACRO || marker_after_macro(word));
    if (!marker || context == MARKER_AFTER_PREFIX) {
        markers->count = markers->confirmed;
        return;
    }
    if (directive_grow_items((void **)&markers->items, markers->count, &markers->capacity, sizeof(*markers->items))) {
        markers->items[markers->count++] = position;
    }
}

static void marked_pointer_punctuation(MarkedPointers *markers, int32_t c) {
    markers->context = c == ')' ? MARKER_AFTER_MACRO : MARKER_AFTER_OTHER;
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
