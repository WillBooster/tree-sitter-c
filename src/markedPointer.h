#ifndef TREE_SITTER_C_MARKED_POINTER_H_
#define TREE_SITTER_C_MARKED_POINTER_H_

#include "directiveFacts.h"
#include "functionMacro.h"

// The previous token, as far as it decides whether the next name can mark a pointer.
typedef enum {
    MARKER_NONE,
    MARKER_OPEN,   // After `(`, where a declarator can start, as in `T (CALLBACK *f)(int)`.
    MARKER_TAG,    // After `struct`, `union` or `enum`.
    MARKER_TYPED,  // After a type that is certain: a type keyword, a tag name or a `*`.
} MarkerState;

// Positions of the names that mark a pointer, as `CALLBACK` in `T (CALLBACK *f)(int)` and `__user` in `char __user *p`.
// The entries after `confirmed` belong to a run of names that no `*` ends yet.
typedef struct {
    uint32_t *items;
    uint32_t count, capacity, confirmed;
    MarkerState state;
} MarkedPointers;

static bool marker_calling_convention(unsigned categories);
static bool marker_annotation(const char *word);
static bool marker_spelling(const char *word);
static void marked_pointer_punctuation(MarkedPointers *markers, int32_t c);

// `word` is empty for a name that is not ASCII. Either name can be the type in `A B *p`, so there only a known annotation
// is a marker. Qualifiers and other modifiers can stand on either side of the type.
static void marked_pointer_name(MarkedPointers *markers, uint32_t position, const char *word, unsigned categories) {
    MarkerState before = markers->state;
    if (categories & WORD_TAGGED_TYPE) markers->state = MARKER_TAG;
    else if (categories & (WORD_TYPE | WORD_SCALAR_TYPE)) markers->state = MARKER_TYPED;
    else if (categories && before == MARKER_OPEN && !marker_calling_convention(categories)) markers->state = MARKER_NONE;  // `BYTE` in `f(const BYTE *p)` is the type.
    if (categories & (WORD_TAGGED_TYPE | WORD_TYPE | WORD_SCALAR_TYPE)) markers->count = markers->confirmed;  // A marker follows the type.
    if (categories) return;
    bool marker = before != MARKER_TAG && (marker_annotation(word) || (before != MARKER_NONE && marker_spelling(word)));
    if (before == MARKER_TAG) markers->state = MARKER_TYPED;
    else if (!marker || before == MARKER_OPEN) markers->state = MARKER_NONE;
    if (!marker) {
        markers->count = markers->confirmed;
    } else if (directive_grow_items((void **)&markers->items, markers->count, &markers->capacity, sizeof(*markers->items))) {
        markers->items[markers->count++] = position;
    }
}

// `__stdcall` and the like, which a type never follows. `__attribute__` and `alignas` share the category, but take arguments.
static bool marker_calling_convention(unsigned categories) {
    return (categories & (WORD_DECLARATION_MODIFIER | WORD_TYPE_QUALIFIER)) == WORD_DECLARATION_MODIFIER;
}

// Words that never name a type.
static bool marker_annotation(const char *word) {
    static const char *const annotations[] = {
        "APIENTRY", "CALLBACK", "CDECL", "CONST", "FAR", "HUGE", "NEAR", "PASCAL", "UNALIGNED", "WINAPI", "__RPC_FAR",
        "__always_inline", "__always_unused", "__arena", "__bitwise", "__capability", "__cold", "__constant",
        "__cpuidle", "__deprecated", "__exit", "__far", "__force", "__global", "__huge", "__init", "__initconst",
        "__initdata", "__iomem", "__kernel", "__local", "__malloc", "__maybe_unused", "__meminit", "__must_check",
        "__near", "__net_init", "__packed", "__percpu", "__private", "__pure", "__rcu", "__read_mostly", "__ref",
        "__ro_after_init", "__sched", "__unused", "__used", "__user", "__visible", "__weak",
    };
    return function_macro_word_in(word, annotations, sizeof annotations / sizeof *annotations);
}

// Whether `word` is spelled as a macro. SAL annotations, such as `_Out_`, precede the type and end in an underscore.
static bool marker_spelling(const char *word) {
    if (word[0] == '_' && word[1] == '_') return true;
    char last = 0;
    for (; *word; word++) {
        if (*word >= 'a' && *word <= 'z') return false;
        last = *word;
    }
    return last && last != '_';
}

static void marked_pointer_character(MarkedPointers *markers, int32_t c, bool code, bool identifier) {
    if (!code) markers->count = markers->confirmed;  // A marker is adjacent to its star, without a directive between.
    else if (!identifier) marked_pointer_punctuation(markers, c);
}

static void marked_pointer_punctuation(MarkedPointers *markers, int32_t c) {
    if (c == '*') markers->confirmed = markers->count;
    else markers->count = markers->confirmed;
    markers->state = c == '*' ? MARKER_TYPED : c == '(' ? MARKER_OPEN : MARKER_NONE;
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
