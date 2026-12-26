#ifndef TREE_SITTER_C_BLOCK_MARKER_H_
#define TREE_SITTER_C_BLOCK_MARKER_H_

#include "markedPointer.h"

typedef enum {
    BLOCK_MARKER_NONE,
    BLOCK_MARKER_WORD,        // After such a macro that starts its line.
    BLOCK_MARKER_LINE,        // After the end of its line.
    BLOCK_MARKER_MACRO,       // After another macro that starts a line below it. It can annotate a function or be a type.
    BLOCK_MARKER_ANNOTATION,  // After an annotation below it, such as `NTAPI`.
    BLOCK_MARKER_NAME,        // After the first other name.
} BlockMarkerState;

// Positions of the macros that open or close a run of declarations on a line of their own, as `G_BEGIN_DECLS`.
typedef struct {
    AnnotationRun names;
    BlockMarkerState state;
} BlockMarkers;

static bool block_marker_name(const char *word);
static BlockMarkerState block_marker_follower(const char *word, unsigned categories, bool line_start);
static void block_marker_end(BlockMarkers *markers, bool marker);
static bool macro_case_name(const char *word);
static bool specifier_annotation(const char *word);

// No line without code separates a return type from its function.
static void block_marker_newline(BlockMarkers *markers) {
    if (markers->state == BLOCK_MARKER_WORD) markers->state = BLOCK_MARKER_LINE;
    else if (markers->state == BLOCK_MARKER_LINE) block_marker_end(markers, true);
}

// The macro is a type if a declarator follows, as in `CPU_START_BLOCK\nNTAPI\nfind(void) {}`.
// Its arguments can start on the next line, as in `UNIT_START_TEST\n    (push_twice) {}`.
static void block_marker_token(BlockMarkers *markers, int32_t c, bool newline, bool identifier) {
    switch (markers->state) {
        case BLOCK_MARKER_NONE: return;
        case BLOCK_MARKER_WORD: block_marker_end(markers, newline); return;
        case BLOCK_MARKER_NAME: block_marker_end(markers, !c || c >= 128 || !strchr("(;=[,", (int)c)); return;
        case BLOCK_MARKER_MACRO:
            if (!newline) {
                block_marker_end(markers, true);
                return;
            }
            break;
        case BLOCK_MARKER_LINE:
        case BLOCK_MARKER_ANNOTATION: break;
    }
    if (!identifier) block_marker_end(markers, c != '*' && c != '(');
}

static void block_marker_end(BlockMarkers *markers, bool marker) {
    if (marker) annotation_run_confirm(&markers->names);
    annotation_run_drop(&markers->names);
    markers->state = BLOCK_MARKER_NONE;
}

static void block_marker_word(BlockMarkers *markers, uint32_t position, const char *word, unsigned categories, bool line_start) {
    bool marker = line_start && block_marker_name(word);
    if (markers->state) {
        markers->state = marker ? BLOCK_MARKER_NONE : block_marker_follower(word, categories, line_start);
        if (markers->state) return;
        annotation_run_confirm(&markers->names);
    }
    if (!marker) return;
    markers->state = BLOCK_MARKER_WORD;
    annotation_run_add(&markers->names, position, true);
}

// The state after a word below the macro, or none if the word shows that a declaration starts there.
static BlockMarkerState block_marker_follower(const char *word, unsigned categories, bool line_start) {
    if (marker_calling_convention(categories) || specifier_annotation(word)) return BLOCK_MARKER_ANNOTATION;
    if (categories) return BLOCK_MARKER_NONE;
    if (!macro_case_name(word)) return BLOCK_MARKER_NAME;
    return line_start ? BLOCK_MARKER_MACRO : BLOCK_MARKER_NONE;
}

static bool block_marker_name(const char *word) {
    static const char *const parts[] = {"BEGIN", "END", "POP", "PUSH", "START"};
    bool marker = false;
    while (*word) {
        char part[8] = {0};
        unsigned length = 0;
        for (; *word && *word != '_'; word++) {
            if (!macro_case_character(*word)) return false;
            if (length < sizeof(part) - 1) part[length++] = *word;
        }
        marker |= function_macro_word_in(part, parts, sizeof(parts) / sizeof(parts[0]));
        while (*word == '_') word++;
    }
    return marker;
}

#endif
