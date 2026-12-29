#ifndef TREE_SITTER_C_FUNCTION_SUFFIX_H_
#define TREE_SITTER_C_FUNCTION_SUFFIX_H_

#include "specifierAnnotation.h"

typedef enum { SUFFIX_NONE, SUFFIX_GROUP, SUFFIX_NAME, SUFFIX_ARGUMENTS } SuffixState;

// Annotation runs after a parameter list, as in `f(void) __THROW __nonnull((1)) __wur;`.
typedef struct {
    AnnotationRun starts;  // The names after each group, since any group can be the parameters.
    SuffixState state;     // After a group, after a name, or inside the arguments of a call.
    uint32_t depth;
    bool typed;
    bool first, plain, bare;  // Whether the last name follows a group, and lacks a macro spelling, and whether the run has a name without arguments.
} FunctionSuffix;

static void function_suffix_bare_name(FunctionSuffix *suffix);
static bool function_suffix_arguments(FunctionSuffix *suffix, int32_t c);

static void function_suffix_name(FunctionSuffix *suffix, uint32_t position, const char *word, unsigned categories, bool parameters) {
    if (suffix->state == SUFFIX_NAME) function_suffix_bare_name(suffix);
    if (suffix->state != SUFFIX_GROUP && suffix->state != SUFFIX_NAME) return;
    if (!strcmp(word, "_Pragma")) categories = WORD_KEYWORD;
    suffix->first = suffix->state == SUFFIX_GROUP;
    // A macro can supply the entire function body before the next declaration starts.
    if (parameters && suffix->first && categories) annotation_run_confirm(&suffix->starts);
    suffix->plain = !marker_spelling(word) && !wrapped_annotation(word);
    suffix->state = categories ? SUFFIX_NONE : SUFFIX_NAME;
    if (categories || suffix->first) annotation_run_add(&suffix->starts, position, !categories);
}

// The last name has no arguments. One such name can have any spelling, but `T (x) y z;` has a type and a declarator.
static void function_suffix_bare_name(FunctionSuffix *suffix) {
    if (suffix->bare && suffix->plain) {
        AnnotationRun *starts = &suffix->starts;
        uint32_t count = starts->count;
        annotation_run_drop(starts);
        if (!suffix->first) suffix->state = SUFFIX_NONE;
        else if (count > starts->count) starts->items[starts->count++] = starts->items[count - 1];
    }
    suffix->bare = true;
}

static void function_suffix_punctuation(FunctionSuffix *suffix, int32_t c) {
    if (function_suffix_arguments(suffix, c)) return;
    if (suffix->state == SUFFIX_NAME) function_suffix_bare_name(suffix);
    // In ATTR(x) TYPE f(...) the bare name can be the return type. In void ATTR(x) marker f(...) it cannot.
    bool header = suffix->state == SUFFIX_GROUP && !suffix->typed && suffix->bare && suffix->plain;
    bool body = c == '{' && !header;
    if (suffix->state != SUFFIX_ARGUMENTS && (c == ';' || c == ',' || c == '=' || body)) annotation_run_confirm(&suffix->starts);
    annotation_run_drop(&suffix->starts);
    suffix->state = c == ')' ? SUFFIX_GROUP : SUFFIX_NONE;
    suffix->bare = false;
}

// Whether `c` belongs to the arguments of an annotation.
static bool function_suffix_arguments(FunctionSuffix *suffix, int32_t c) {
    if (suffix->state == SUFFIX_NAME && c == '(') {
        suffix->state = SUFFIX_ARGUMENTS;
        suffix->depth = 1;
        return true;
    }
    if (suffix->state != SUFFIX_ARGUMENTS || c == ';' || c == '{') return false;
    if (c == '(') suffix->depth++;
    else if (c == ')' && !--suffix->depth) suffix->state = SUFFIX_GROUP;
    return true;
}

#endif
