#ifndef TREE_SITTER_C_TABLE_ROWS_H_
#define TREE_SITTER_C_TABLE_ROWS_H_

#include "directiveRaw.h"

typedef enum { ROW_START, ROW_NAME, ROW_OPEN, ROW_OPERAND, ROW_IDENTIFIER, ROW_CLOSE, ROW_DONE, ROW_OTHER } RowPhase;

typedef struct {
    RowPhase phase;
    DirectiveSpan name, previous;
} TableRowReader;

// code-gauge-allow functionCognitiveComplexity -- Whitespace and identifier boundaries must advance the same row recognizer across input chunks.
static RowPhase table_row_phase(RowPhase phase, int32_t c) {
    bool space = c == ' ' || c == '\t';
    switch (phase) {
        case ROW_START:
            if (space) return phase;
            return c >= 'A' && c <= 'Z' ? ROW_NAME : ROW_OTHER;
        case ROW_NAME:
            if ((c >= 'A' && c <= 'Z') || c == '_' || (c >= '0' && c <= '9')) return phase;
            // fall through
        case ROW_OPEN:
            if (space) return ROW_OPEN;
            return c == '(' ? ROW_OPERAND : ROW_OTHER;
        case ROW_OPERAND:
            if (space) return phase;
            return preproc_word(c, false) ? ROW_IDENTIFIER : ROW_OTHER;
        case ROW_IDENTIFIER:
            if (preproc_word(c, true)) return phase;
            // fall through
        case ROW_CLOSE:
            if (space) return ROW_CLOSE;
            return c == ')' ? ROW_DONE : ROW_OTHER;
        default:
            return space ? phase : ROW_OTHER;
    }
}

static void collect_row_character(DirectiveSpans *rows, TableRowReader *reader, int32_t c, uint32_t byte) {
    RowPhase phase = reader->phase;
    if (c == '\n' || c == '\r') {
        if (phase == ROW_DONE) {
            if (reader->previous.end) directive_spans_push(rows, reader->previous.start, reader->previous.end);
            reader->previous = reader->name;
        } else if (phase != ROW_START) reader->previous = (DirectiveSpan){0};
        reader->phase = ROW_START;
        return;
    }
    if (phase == ROW_OTHER) return;
    reader->phase = table_row_phase(phase, c);
    if (phase == ROW_START && reader->phase == ROW_NAME) reader->name.start = byte;
    if (phase == ROW_NAME && reader->phase != ROW_NAME) reader->name.end = byte;
}

static void collect_table_rows(DirectiveSpans *rows, TSLexer *lexer) {
    TableRowReader reader = {0};
    while (!pragma_eof(lexer)) {
        TSLexerPosition position;
        lexer->get_position(lexer, &position);
        if (lexer->is_at_included_range_start(lexer)) reader = (TableRowReader){.phase = position.column ? ROW_OTHER : ROW_START};
        collect_row_character(rows, &reader, lexer->lookahead, position.bytes);
        lexer->advance(lexer, false);
    }
    collect_row_character(rows, &reader, '\n', 0);
}

#endif
