#ifndef TREE_SITTER_C_BLOCK_MARKER_H_
#define TREE_SITTER_C_BLOCK_MARKER_H_

#include "markedPointer.h"

typedef enum {
    BLOCK_MARKER_NONE,
    BLOCK_MARKER_LINE,  // After such a macro that starts its line.
    BLOCK_MARKER_NAME,  // After an ordinary name on the next line.
} BlockMarkerState;

// Positions of the macros that open or close a run of declarations on a line of their own, as `G_BEGIN_DECLS`.
typedef struct {
    AnnotationRun names;
    BlockMarkerState state;
} BlockMarkers;

static bool block_marker_name(const char *word);
static bool macro_case_name(const char *word);

static void block_marker_token(BlockMarkers *markers, int32_t c, bool newline, bool identifier) {
    if (markers->state == BLOCK_MARKER_LINE && newline && identifier) return;
    // A name before `(` is a function whose return type stands on the line above it, as in `CPU_START_BLOCK\nfind(void) {}`.
    if (markers->state == BLOCK_MARKER_NAME ? c != '(' : newline) annotation_run_confirm(&markers->names);
    annotation_run_drop(&markers->names);
    markers->state = BLOCK_MARKER_NONE;
}

static void block_marker_word(BlockMarkers *markers, uint32_t position, const char *word, unsigned categories) {
    bool marker = block_marker_name(word);
    if (markers->state == BLOCK_MARKER_LINE) {
        markers->state = BLOCK_MARKER_NAME;
        if (!marker && !categories && !macro_case_name(word)) return;
        annotation_run_confirm(&markers->names);
    }
    markers->state = marker ? BLOCK_MARKER_LINE : BLOCK_MARKER_NONE;
    if (marker) annotation_run_add(&markers->names, position, true);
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
