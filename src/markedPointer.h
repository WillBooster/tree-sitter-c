#ifndef TREE_SITTER_C_MARKED_POINTER_H_
#define TREE_SITTER_C_MARKED_POINTER_H_

#include "directiveFacts.h"
#include "functionMacro.h"

// How far the declaration before the next name has come. Annotations follow the type, so a name before it is none.
typedef enum {
    MARKER_NO_TYPE,
    MARKER_AFTER_GROUP,  // After `)` or `}` on the same line, which can end the type, as in `typeof(x) __user *p`.
    MARKER_IN_LIST,      // After `(` or `,`, where a declarator can start, as in `T (CALLBACK *f)(int)`.
    MARKER_LIST_ANNOTATED,  // After an annotation there, which can also precede a type, as in `f(CONST BYTE *p)`.
    MARKER_TAG,          // After `struct`, `union` or `enum`.
    MARKER_NAMED_TYPE,   // After a name that can also be a macro before the type, as `noinline` in `noinline FILE *f`.
    MARKER_TYPED,
} MarkerState;

typedef enum { MARKER_WORD_ANNOTATION, MARKER_WORD_MIXED_CASE, MARKER_WORD_UPPER, MARKER_WORD_TYPE, MARKER_WORD_PLAIN } MarkerWord;

// Positions of the names that mark a pointer, as `CALLBACK` in `T (CALLBACK *f)(int)` and `__user` in `char __user *p`.
// The entries after `confirmed` belong to a run of names that no `*` ends yet.
typedef struct {
    uint32_t *items;
    uint32_t count, capacity, confirmed;
    MarkerState state;
} MarkedPointers;

static void marked_pointer_keyword(MarkedPointers *markers, unsigned categories);
static MarkerWord marker_word(const char *word);
static bool marker_word_has(const char *word, char first, char last);
static MarkerState marker_state_after(MarkerState before, MarkerWord kind);
static void marked_pointer_punctuation(MarkedPointers *markers, int32_t c);

// `word` is empty for a name that is not ASCII.
static void marked_pointer_name(MarkedPointers *markers, uint32_t position, const char *word, unsigned categories) {
    if (categories) {
        marked_pointer_keyword(markers, categories);
        return;
    }
    MarkerState before = markers->state;
    MarkerWord kind = marker_word(word);
    // `__DRIscreen` in `HIDDEN __DRIscreen *f(void)` is the type.
    if (kind == MARKER_WORD_MIXED_CASE) kind = before == MARKER_NAMED_TYPE ? MARKER_WORD_TYPE : MARKER_WORD_ANNOTATION;
    bool marker = kind == MARKER_WORD_ANNOTATION ? before != MARKER_NO_TYPE && before != MARKER_TAG
        : kind == MARKER_WORD_UPPER && (before == MARKER_IN_LIST || before == MARKER_TYPED);
    markers->state = marker_state_after(before, kind);
    if (!marker) {
        markers->count = markers->confirmed;
    } else if (directive_grow_items((void **)&markers->items, markers->count, &markers->capacity, sizeof(*markers->items))) {
        markers->items[markers->count++] = position;
    }
}

static MarkerState marker_state_after(MarkerState before, MarkerWord kind) {
    if (before == MARKER_TYPED || kind == MARKER_WORD_TYPE || (kind == MARKER_WORD_PLAIN && before == MARKER_TAG)) return MARKER_TYPED;
    if (kind != MARKER_WORD_ANNOTATION || before == MARKER_TAG) return MARKER_NAMED_TYPE;
    return before == MARKER_IN_LIST ? MARKER_LIST_ANNOTATED : before;
}

// Qualifiers and other modifiers can stand on either side of the type.
static void marked_pointer_keyword(MarkedPointers *markers, unsigned categories) {
    if (categories & WORD_TAGGED_TYPE) markers->state = MARKER_TAG;
    else if (categories & (WORD_TYPE | WORD_SCALAR_TYPE)) markers->state = MARKER_TYPED;
    else if ((categories & WORD_TYPE_QUALIFIER) && (markers->state == MARKER_IN_LIST || markers->state == MARKER_LIST_ANNOTATED)) {
        markers->state = MARKER_NO_TYPE;
    }
}

static MarkerWord marker_word(const char *word) {
    // Calling conventions and memory models of Windows, which never name a type.
    static const char *const annotations[] = {
        "APIENTRY", "CALLBACK", "CDECL", "CONST", "FAR", "HUGE", "NEAR", "PASCAL", "UNALIGNED", "WINAPI",
    };
    if (function_macro_word_in(word, annotations, sizeof annotations / sizeof *annotations)) return MARKER_WORD_ANNOTATION;
    size_t length = strlen(word);
    bool reserved = word[0] == '_' && word[1] == '_';
    bool lower = marker_word_has(word, 'a', 'z');
    bool digit = marker_word_has(reserved || !length ? word : word + length - 1, '0', '9');
    // Spelled as a type, as `__u32`, `__m128i`, `size_t` and `uint8`, but not `DEPRECATED_IN_3`.
    if (length > 2 && lower && (digit || !strcmp(word + length - 2, "_t"))) return MARKER_WORD_TYPE;
    if (reserved) return lower && marker_word_has(word, 'A', 'Z') ? MARKER_WORD_MIXED_CASE : MARKER_WORD_ANNOTATION;
    // SAL annotations, such as `_Out_`, end in an underscore and precede the type.
    return !length || lower || word[length - 1] == '_' ? MARKER_WORD_PLAIN : MARKER_WORD_UPPER;
}

static bool marker_word_has(const char *word, char first, char last) {
    while (*word && (*word < first || *word > last)) word++;
    return *word;
}

static void marked_pointer_character(MarkedPointers *markers, int32_t c, bool newline, bool code, bool identifier) {
    if (newline && markers->state == MARKER_AFTER_GROUP) markers->state = MARKER_NO_TYPE;
    if (!code) markers->count = markers->confirmed;  // A marker is adjacent to its star, without a directive between.
    else if (!identifier) marked_pointer_punctuation(markers, c);
}

static void marked_pointer_punctuation(MarkedPointers *markers, int32_t c) {
    if (c == '*') markers->confirmed = markers->count;
    else markers->count = markers->confirmed;
    markers->state = c == '*' ? MARKER_TYPED : c == ')' || c == '}' ? MARKER_AFTER_GROUP : c == '(' || c == ',' ? MARKER_IN_LIST : MARKER_NO_TYPE;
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
