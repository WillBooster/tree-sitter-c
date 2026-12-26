#ifndef TREE_SITTER_C_BLOCK_MARKER_H_
#define TREE_SITTER_C_BLOCK_MARKER_H_

#include "markedPointer.h"

// Positions of the macros that open or close a run of declarations on a line of their own, as `G_BEGIN_DECLS`.
typedef struct {
    AnnotationRun names;
    bool alone;  // The previous token is such a name and starts its line.
} BlockMarkers;

static bool block_marker_name(const char *word);

static void block_marker_token(BlockMarkers *markers, bool newline) {
    if (markers->alone && newline) annotation_run_confirm(&markers->names);
    annotation_run_drop(&markers->names);
    markers->alone = false;
}

static void block_marker_word(BlockMarkers *markers, uint32_t position, const char *word) {
    markers->alone = block_marker_name(word);
    if (markers->alone) annotation_run_add(&markers->names, position, true);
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
