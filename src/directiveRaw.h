#ifndef TREE_SITTER_C_DIRECTIVE_RAW_H_
#define TREE_SITTER_C_DIRECTIVE_RAW_H_

#include "directiveFacts.h"
#include "functionMacro.h"

static bool scan_directive_argument_span(const DirectiveSpans *spans, TSLexer *lexer, TSSymbol symbol, bool trim_start);

static bool scan_recorded_directive_argument(const EmptyDirectives *state, TSLexer *lexer, TSSymbol invalid, TSSymbol boundary, TSSymbol text) {
    return state && (scan_directive_argument_span(&state->unclosed_raw, lexer, invalid, false) ||
                     scan_directive_argument_span(&state->raw_boundaries, lexer, boundary ? boundary : text, false) ||
                     scan_directive_argument_span(&state->pragma_labels, lexer, text, true));
}

static bool scan_directive_argument_span(const DirectiveSpans *spans, TSLexer *lexer, TSSymbol symbol, bool trim_start) {
    if (!symbol || !spans->count) return false;
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = 0, high = spans->count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (spans->items[mid].end <= position.bytes) low = mid + 1;
        else high = mid;
    }
    if (low == spans->count || position.bytes < spans->items[low].start) return false;
    if (trim_start) {
        while (pragma_space(lexer->lookahead)) lexer->advance(lexer, true);
        lexer->get_position(lexer, &position);
    }
    while (position.bytes < spans->items[low].end && !pragma_eof(lexer)) {
        lexer->advance(lexer, false);
        lexer->get_position(lexer, &position);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = symbol;
    return true;
}

static bool scan_mark_choices(const EmptyDirectives *state, TSLexer *lexer, bool marker, TSSymbol boundary, TSSymbol short_text, TSSymbol long_text) {
    if (!state || !state->mark_heads.count) return false;
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = 0, high = state->mark_heads.count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (state->mark_heads.items[mid].end < position.bytes) low = mid + 1;
        else high = mid;
    }
    if (low == state->mark_heads.count || position.bytes < state->mark_heads.items[low].start) return false;
    if (marker && position.bytes < state->mark_heads.items[low].end)
        return scan_directive_argument_span(&state->mark_heads, lexer, boundary, true);
    if (position.bytes != state->mark_heads.items[low].end) return false;
    TSSymbol token = short_text ? short_text : long_text;
    if (!token) return false;
    uint32_t end = short_text ? state->mark_lines.items[low].end : state->mark_comments.items[low].end;
    if (!short_text) {
        uint32_t first = 0, last = state->unclosed_raw.count;
        while (first < last) {
            uint32_t mid = first + (last - first) / 2;
            if (state->unclosed_raw.items[mid].start < position.bytes) first = mid + 1;
            else last = mid;
        }
        if (first < state->unclosed_raw.count && state->unclosed_raw.items[first].start < end) return false;
    }
    while (position.bytes < end && !pragma_eof(lexer)) {
        lexer->advance(lexer, false);
        lexer->get_position(lexer, &position);
    }
    lexer->result_symbol = token;
    lexer->mark_end(lexer);
    return true;
}

static void directive_mark_candidates(EmptyDirectives *state, DirectiveInput line, uint32_t start, uint32_t head) {
    DirectiveBuffer *buffer = line.buffer;
    if (buffer->mark_comment_close <= line.byte) {
        DirectiveInput close = line;
        buffer->mark_comment_close = UINT32_MAX;
        buffer->mark_comment_end = 0;
        while (directive_has(&close, close.index)) {
            if (directive_next(&close) != '*' || directive_peek(&close) != '/') continue;
            buffer->mark_comment_close = close.previous_byte;
            directive_next(&close);
            while (directive_has(&close, close.index) && directive_peek(&close) != '\n') directive_next(&close);
            buffer->mark_comment_end = close.byte;
            break;
        }
    }
    if (!buffer->mark_comment_end) return;
    directive_spans_push(&state->mark_heads, start + 1, head);
    directive_spans_push(&state->mark_lines, head, line.byte);
    directive_spans_push(&state->mark_comments, head, buffer->mark_comment_end);
    buffer->failed |= state->mark_heads.failed || state->mark_lines.failed || state->mark_comments.failed;
}

static bool directive_label_skip_quote(DirectiveInput *input, int32_t quote) {
    if (quote != '"' && quote != '\'') return false;
    unsigned kind = quote == '"';
    DirectiveBuffer *buffer = input->buffer;
    if (input->byte >= buffer->label_quote_failure_start[kind] && input->byte < buffer->label_quote_failure_end[kind])
        return false;
    DirectiveInput scan = *input;
    while (directive_has(&scan, scan.index) && directive_peek(&scan) != '\n') {
        int32_t c = directive_next(&scan);
        if (c == quote) {
            *input = scan;
            return true;
        }
        if (c == '\\' && directive_peek(&scan) != '\n') directive_next(&scan);
    }
    buffer->label_quote_failure_start[kind] = input->byte;
    buffer->label_quote_failure_end[kind] = scan.byte;
    return false;
}

static bool directive_raw(DirectiveInput *input, bool record);

static bool directive_label_word(DirectiveInput *input, int32_t c) {
    if (!preproc_word(c, false)) return false;
    GnuRawStringPrefix prefix = {0};
    gnu_raw_string_prefix_character(&prefix, c);
    while (preproc_word(directive_peek(input), true))
        gnu_raw_string_prefix_character(&prefix, directive_next(input));
    if (gnu_raw_string_prefix(&prefix) && directive_peek(input) == '"') directive_raw(input, false);
    return true;
}

static bool directive_label_keyword(DirectiveInput *input, int32_t c) {
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1] = {0};
    unsigned length = 0;
    do {
        if (length < sizeof(word) - 1) word[length++] = c < 128 ? (char)c : '?';
        if (!preproc_word(directive_peek(input), true)) break;
        c = directive_next(input);
    } while (true);
    return function_macro_keyword(word);
}

static bool directive_label_declarator(DirectiveInput input) {
    while (pragma_space(directive_peek(&input))) directive_next(&input);
    int32_t first = directive_peek(&input);
    if (!preproc_word(first, false)) return false;
    directive_next(&input);
    while (preproc_word(directive_peek(&input), true)) directive_next(&input);
    while (directive_horizontal(directive_peek(&input))) directive_next(&input);
    int32_t next = directive_peek(&input);
    return next == ';' || next == '[' || next == '(' || next == '=';
}

static bool directive_label_tail(DirectiveInput input) {
    bool label = false;
    while (directive_has(&input, input.index)) {
        int32_t c = directive_next(&input);
        if (c == '\n') break;
        if (pragma_space(c)) continue;
        if (!preproc_word(c, false)) return false;
        if (directive_label_keyword(&input, c)) return false;
        label = true;
    }
    return label && !directive_label_declarator(input);
}

static bool directive_label_statement_close(DirectiveInput *input, bool single, bool *line_start, bool code) {
    bool continued = single;
    while (directive_has(input, input->index)) {
        int32_t c = directive_next(input);
        if (c == '\n') {
            *line_start = true;
            if (single) return false;
            continued = true;
        }
        if (c != '*' || directive_peek(input) != '/') continue;
        directive_next(input);
        return single ? !code : continued && directive_label_tail(*input);
    }
    return false;
}

static void directive_label_skip_directive(DirectiveInput *input);

static bool directive_label_skip_source(DirectiveInput *input, bool *line_start, int32_t c) {
    if (c == '\n') { *line_start = true; return true; }
    if (pragma_space(c)) return true;
    if (*line_start && c == '#') {
        directive_label_skip_directive(input);
        return true;
    }
    return false;
}

static bool directive_label_step(DirectiveInput *input, bool *line_start, bool *code) {
    int32_t c = directive_next(input), next = directive_peek(input);
    if (c == '\n') *code = false;
    if (directive_label_skip_source(input, line_start, c)) return false;
    if (c == '/' && (next == '*' || next == '/')) {
        directive_next(input);
        bool closing = directive_label_statement_close(input, next == '/', line_start, *code);
        if (*line_start) *code = false;
        return closing;
    }
    *line_start = false;
    if (directive_label_word(input, c) || directive_label_skip_quote(input, c)) return false;
    if (c > 0 && c < 128 && strchr("(){};=", c)) *code = true;
    return c == '*' && next == '/';
}

static bool directive_label_find_close(DirectiveInput input) {
    DirectiveBuffer *buffer = input.buffer;
    if (buffer->label_comment_limit > input.byte) return buffer->label_comment_closed;
    bool line_start = true, code = false;
    while (directive_has(&input, input.index)) {
        if (!directive_label_step(&input, &line_start, &code)) continue;
        buffer->label_comment_limit = input.byte;
        return buffer->label_comment_closed = true;
    }
    buffer->label_comment_limit = input.byte;
    return buffer->label_comment_closed = false;
}

static bool directive_label_has_open_comment(DirectiveInput input) {
    static const char *const delimiters[] = {"/*", "*/"};
    bool open = false;
    while (directive_has(&input, input.index) && directive_peek(&input) != '\n') {
        int32_t c = directive_next(&input);
        int32_t next = directive_peek(&input);
        if (!open && directive_label_skip_quote(&input, c)) continue;
        if (!open && c == '/' && next == '/') return false;
        if (c != delimiters[open][0] || next != delimiters[open][1]) continue;
        directive_next(&input);
        open = !open;
    }
    return open;
}

static uint32_t directive_raw_node(RawDelimiterIndex *index, const char *word, unsigned length, bool insert);
static void directive_index_closings(DirectiveInput scan);

static bool directive_raw_close(DirectiveInput *candidate, const char *delimiter, unsigned length);

static void directive_raw_recover(DirectiveInput *input, uint32_t quote_byte, bool record);

static bool directive_raw(DirectiveInput *input, bool record) {
    DirectiveInput candidate = *input;
    directive_next(&candidate);
    uint32_t quote_byte = candidate.previous_byte;
    char delimiter[16];
    unsigned length = 0;
    int32_t c;
    while ((c = directive_next(&candidate)) != '(') {
        if (length == 16 || c < 0x21 || c > 0x7e || c == ')' || c == '\\') return false;
        delimiter[length++] = (char)c;
    }
    DirectiveInput body = candidate;
    RawDelimiterIndex *index = &input->buffer->raw_closings;
    uint32_t node = index->count ? directive_raw_node(index, delimiter, length, false) : 0;
    if (!index->count || (node && index->nodes[node].last_quote >= body.byte)) {
        if (directive_raw_close(&candidate, delimiter, length)) {
            *input = candidate;
            return true;
        }
        if (!index->count) directive_index_closings(body);
    }
    *input = body;
    directive_raw_recover(input, quote_byte, record);
    return true;
}

static bool directive_comment(DirectiveInput *input, bool *line);

static void directive_raw_body_comment(DirectiveInput *input) {
    DirectiveInput cursor = *input;
    bool unfinished = false;
    while (directive_peek(&cursor) == '\n') {
        DirectiveInput boundary = cursor;
        directive_next(&cursor);
        while (directive_horizontal(directive_peek(&cursor))) directive_next(&cursor);
        if (directive_peek(&cursor) == '#') {
            if (unfinished) *input = boundary;
            return;
        }
        while (directive_has(&cursor, cursor.index) && directive_peek(&cursor) != '\n') {
            int32_t c = directive_next(&cursor);
            if (unfinished || directive_label_skip_quote(&cursor, c) || c != '/' || directive_peek(&cursor) != '*') continue;
            DirectiveInput comment = cursor;
            bool single = false;
            if (cursor.byte <= cursor.buffer->last_comment_close && directive_comment(&comment, &single)) cursor = comment;
            else unfinished = true;
        }
    }
}

static void directive_raw_recover(DirectiveInput *input, uint32_t quote_byte, bool record) {
    while (directive_has(input, input->index) && !directive_newline(directive_character(input, input->index)))
        directive_physical_next(input);
    if (!record) return;
    directive_raw_body_comment(input);
    if (input->buffer->raw_directive_start) {
        directive_spans_push(input->buffer->unclosed_raw, *input->buffer->raw_directive_start + 1, quote_byte);
        directive_spans_push(input->buffer->raw_boundaries, quote_byte, input->byte);
        input->buffer->failed |= input->buffer->raw_boundaries->failed;
        input->buffer->failed |= input->buffer->unclosed_raw->failed;
    }
}

static bool directive_raw_close(DirectiveInput *candidate, const char *delimiter, unsigned length) {
    while (directive_has(candidate, candidate->index)) {
        if (directive_physical_next(candidate) != ')') continue;
        DirectiveInput closing = *candidate;
        unsigned matched = 0;
        while (matched < length && directive_has(&closing, closing.index) &&
            directive_physical_next(&closing) == delimiter[matched]) matched++;
        if (matched == length && directive_has(&closing, closing.index) && directive_physical_next(&closing) == '"') {
            *candidate = closing;
            return true;
        }
    }
    return false;
}

// code-gauge-allow functionCognitiveComplexity -- Index every possible terminator spelling, including quotes allowed inside the delimiter.
static void directive_index_closings(DirectiveInput scan) {
    RawDelimiterIndex *index = &scan.buffer->raw_closings;
    if (!directive_raw_node(index, NULL, 0, true)) {
        scan.buffer->failed = true;
        return;
    }
    while (directive_has(&scan, scan.index)) {
        int32_t unit = directive_physical_next(&scan);
        if (unit == '*' && directive_peek(&scan) == '/') scan.buffer->last_comment_close = scan.byte;
        if (unit != ')') continue;
        uint32_t closing_start = scan.previous_byte;
        DirectiveInput candidate = scan;
        char word[16];
        unsigned length = 0;
        while (directive_has(&candidate, candidate.index)) {
            int32_t c = directive_physical_next(&candidate);
            if (c == '"') {
                uint32_t node = directive_raw_node(index, word, length, true);
                if (!node) { scan.buffer->failed = true; return; }
                index->nodes[node].last_quote = closing_start;
            }
            if (length == sizeof word || c < 0x21 || c > 0x7e || c == '(' || c == ')' || c == '\\') break;
            word[length++] = (char)c;
        }
    }
}

static uint32_t directive_raw_node(RawDelimiterIndex *index, const char *word, unsigned length, bool insert) {
    if (!index->count) {
        if (!insert || !directive_grow_items((void **)&index->nodes, 0, &index->capacity, sizeof(*index->nodes))) return 0;
        index->count = 2;
        index->nodes[1] = (RawDelimiterNode){0};
    }
    uint32_t parent = 1;
    for (unsigned i = 0; i < length; i++) {
        uint32_t child = index->nodes[parent].first;
        while (child && index->nodes[child].ch != word[i]) child = index->nodes[child].next;
        if (!child) {
            if (!insert || !directive_grow_items((void **)&index->nodes, index->count, &index->capacity, sizeof(*index->nodes))) return 0;
            child = index->count++;
            index->nodes[child] = (RawDelimiterNode){.ch = word[i], .next = index->nodes[parent].first};
            index->nodes[parent].first = child;
        }
        parent = child;
    }
    return parent;
}

#endif
