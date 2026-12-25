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

typedef struct {
    uint32_t *items;
    uint32_t count, capacity, confirmed;  // The entries after `confirmed` belong to a run of names that nothing ends yet.
} NamePositions;

typedef enum { SUFFIX_NONE, SUFFIX_GROUP, SUFFIX_NAME, SUFFIX_ARGUMENTS } SuffixState;

// Runs of annotations after a group that end a declaration, as in `f(void) __THROW __nonnull((1)) __wur;`.
typedef struct {
    NamePositions starts;  // The names after each group, since any group can be the parameters.
    SuffixState state;     // After a group, after a name, or inside the arguments of a call.
    uint32_t depth;
    bool first, plain, bare;  // Whether the last name follows a group, and lacks a macro spelling, and whether the run has a name without arguments.
} FunctionSuffix;

typedef enum { TYPE_MARKER_NONE, TYPE_MARKER_TYPE, TYPE_MARKER_RUN, TYPE_MARKER_ARGUMENTS, TYPE_MARKER_NAME } TypeMarkerState;

// Macros between a return type and a function name, as in `DWORD WINAPI f(void)` and `VOID _Acquires_lock_(x) f(void)`.
typedef struct {
    NamePositions starts;
    TypeMarkerState state;
    uint32_t depth;
} TypeMarkers;

typedef struct {
    // The names that mark a pointer, as `CALLBACK` in `T (CALLBACK *f)(int)` and `__user` in `char __user *p`.
    NamePositions pointers;
    MarkerState state;
    FunctionSuffix suffix;
    TypeMarkers type_markers;
} MarkedNames;

static void name_position_add(NamePositions *names, uint32_t position, bool valid);
static void name_run_end(NamePositions *names, bool confirms);
static bool marker_calling_convention(unsigned categories);
static bool marker_annotation(const char *word);
static bool marker_convention_macro(const char *word);
static bool marker_sal(const char *word);
static void type_marker_name(TypeMarkers *markers, uint32_t position, const char *word, unsigned categories);
static void type_marker_punctuation(TypeMarkers *markers, int32_t c);
static bool marker_spelling(const char *word);
static void marked_pointer_punctuation(MarkedNames *markers, int32_t c);
static void function_suffix_name(FunctionSuffix *suffix, uint32_t position, const char *word, unsigned categories);
static void function_suffix_bare_name(FunctionSuffix *suffix);
static void function_suffix_punctuation(FunctionSuffix *suffix, int32_t c);

// `word` is empty for a name that is not ASCII. Either name can be the type in `A B *p`, so there only a known annotation
// is a marker. Qualifiers and other modifiers can stand on either side of the type.
static void marked_pointer_name(MarkedNames *markers, uint32_t position, const char *word, unsigned categories) {
    MarkerState before = markers->state;
    function_suffix_name(&markers->suffix, position, word, categories);
    type_marker_name(&markers->type_markers, position, word, categories);
    if (categories & WORD_TAGGED_TYPE) markers->state = MARKER_TAG;
    else if (categories & (WORD_TYPE | WORD_SCALAR_TYPE)) markers->state = MARKER_TYPED;
    else if (categories && before == MARKER_OPEN && !marker_calling_convention(categories)) markers->state = MARKER_NONE;  // `BYTE` in `f(const BYTE *p)` is the type.
    if (categories & (WORD_TAGGED_TYPE | WORD_TYPE | WORD_SCALAR_TYPE)) name_run_end(&markers->pointers, false);  // A marker follows the type.
    if (categories) return;
    bool marker = before != MARKER_TAG && (marker_annotation(word) || (before != MARKER_NONE && marker_spelling(word)));
    if (before == MARKER_TAG) markers->state = MARKER_TYPED;
    else if (!marker || before == MARKER_OPEN) markers->state = MARKER_NONE;
    name_position_add(&markers->pointers, position, marker);
}

static void function_suffix_name(FunctionSuffix *suffix, uint32_t position, const char *word, unsigned categories) {
    if (suffix->state == SUFFIX_NAME) function_suffix_bare_name(suffix);
    if (suffix->state != SUFFIX_GROUP && suffix->state != SUFFIX_NAME) return;
    suffix->first = suffix->state == SUFFIX_GROUP;
    suffix->plain = !marker_spelling(word);
    suffix->state = categories ? SUFFIX_NONE : SUFFIX_NAME;
    if (categories || suffix->first) name_position_add(&suffix->starts, position, !categories);
}

// The last name has no arguments. One such name can have any spelling, but `T (x) y z;` has a type and a declarator.
static void function_suffix_bare_name(FunctionSuffix *suffix) {
    if (suffix->bare && suffix->plain) {
        NamePositions *starts = &suffix->starts;
        uint32_t count = starts->count;
        name_run_end(starts, false);
        if (!suffix->first) suffix->state = SUFFIX_NONE;
        else if (count > starts->count) starts->items[starts->count++] = starts->items[count - 1];
    }
    suffix->bare = true;
}

static void function_suffix_punctuation(FunctionSuffix *suffix, int32_t c) {
    if (suffix->state == SUFFIX_NAME && c == '(') {
        suffix->state = SUFFIX_ARGUMENTS;
        suffix->depth = 1;
    } else if (suffix->state == SUFFIX_ARGUMENTS && c != ';' && c != '{') {
        if (c == '(') suffix->depth++;
        else if (c == ')' && !--suffix->depth) suffix->state = SUFFIX_GROUP;
    } else {
        if (suffix->state == SUFFIX_NAME) function_suffix_bare_name(suffix);
        name_run_end(&suffix->starts, suffix->state != SUFFIX_ARGUMENTS && (c == ';' || c == ','));
        suffix->state = c == ')' ? SUFFIX_GROUP : SUFFIX_NONE;
        suffix->bare = false;
    }
}

static void type_marker_name(TypeMarkers *markers, uint32_t position, const char *word, unsigned categories) {
    if (markers->state == TYPE_MARKER_ARGUMENTS) return;
    bool convention = marker_convention_macro(word);
    if (convention || marker_sal(word)) {
        if (markers->state == TYPE_MARKER_RUN) return;
        bool valid = markers->state == TYPE_MARKER_TYPE;
        name_position_add(&markers->starts, position, valid);
        if (convention) name_run_end(&markers->starts, true);
        markers->state = valid ? TYPE_MARKER_RUN : TYPE_MARKER_NONE;
    } else {
        if (markers->state != TYPE_MARKER_RUN) name_run_end(&markers->starts, false);
        markers->state = markers->state == TYPE_MARKER_RUN && !categories ? TYPE_MARKER_NAME : TYPE_MARKER_TYPE;
    }
}

static void type_marker_punctuation(TypeMarkers *markers, int32_t c) {
    if (markers->state == TYPE_MARKER_RUN && c == '(') {
        markers->state = TYPE_MARKER_ARGUMENTS;
        markers->depth = 1;
    } else if (markers->state == TYPE_MARKER_ARGUMENTS && c != ';' && c != '{') {
        if (c == '(') markers->depth++;
        else if (c == ')' && !--markers->depth) markers->state = TYPE_MARKER_RUN;
    } else {
        name_run_end(&markers->starts, markers->state == TYPE_MARKER_NAME && c == '(');
        markers->state = TYPE_MARKER_NONE;
    }
}

static void name_position_add(NamePositions *names, uint32_t position, bool valid) {
    if (!valid) name_run_end(names, false);
    else if (directive_grow_items((void **)&names->items, names->count, &names->capacity, sizeof(*names->items))) names->items[names->count++] = position;
}

static void name_run_end(NamePositions *names, bool confirms) {
    if (confirms) names->confirmed = names->count;
    else names->count = names->confirmed;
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

// SAL annotations, such as `_Success_`.
static bool marker_sal(const char *word) {
    return word[0] == '_' && word[1] >= 'A' && word[1] <= 'Z' && word[strlen(word) - 1] == '_';
}

static bool marker_convention_macro(const char *word) {
    static const char *const conventions[] = {
        "APIENTRY", "CALLBACK", "GLAPIENTRY", "JNICALL", "NTAPI", "SDLCALL", "STDAPICALLTYPE", "STDMETHODCALLTYPE",
        "WINAPI", "WINAPIV", "WSAAPI", "XMLCALL", "ZEXPORT", "ZEXPORTVA",
    };
    return function_macro_word_in(word, conventions, sizeof conventions / sizeof *conventions);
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

static void marked_pointer_character(MarkedNames *markers, int32_t c, bool code, bool identifier) {
    if (!code) name_run_end(&markers->pointers, false);  // A marker is adjacent to its star, without a directive between.
    else if (!identifier) marked_pointer_punctuation(markers, c);
}

static void marked_pointer_punctuation(MarkedNames *markers, int32_t c) {
    name_run_end(&markers->pointers, c == '*');
    function_suffix_punctuation(&markers->suffix, c);
    type_marker_punctuation(&markers->type_markers, c);
    markers->state = c == '*' ? MARKER_TYPED : c == '(' ? MARKER_OPEN : MARKER_NONE;
}

static bool name_position_at(const NamePositions *names, TSLexer *lexer) {
    if (!names->confirmed) return false;
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = 0, high = names->confirmed;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (names->items[mid] == position.bytes) return true;
        if (names->items[mid] < position.bytes) low = mid + 1;
        else high = mid;
    }
    return false;
}

#endif
