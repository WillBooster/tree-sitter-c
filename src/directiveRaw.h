// code-gauge-allow-file fileNcss -- Raw-token and pragma alternatives use the same source ranges and scanner transitions.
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

// Error recovery reaches the end of a malformed directive without the closing quote. Ending the directive there lets the
// parser insert that quote as a missing token instead of absorbing the following line into the directive.
static bool scan_raw_boundary_end(const EmptyDirectives *state, TSLexer *lexer) {
    if (!state || !state->raw_boundaries.count) return false;
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = 0, high = state->raw_boundaries.count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (state->raw_boundaries.items[mid].end < position.bytes) low = mid + 1;
        else high = mid;
    }
    if (low == state->raw_boundaries.count || state->raw_boundaries.items[low].end != position.bytes) return false;
    return pragma_eof(lexer) || scan_preproc_newline(lexer, false);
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

static bool directive_has_raw_between(const DirectiveSpans *spans, uint32_t start, uint32_t end) {
    uint32_t low = 0, high = spans->count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (spans->items[mid].start < start) low = mid + 1;
        else high = mid;
    }
    return low < spans->count && spans->items[low].start < end;
}

static bool directive_raw_crosses_comment(const DirectiveSpans *crossings, uint32_t head, uint32_t close) {
    uint32_t low = 0, high = crossings->count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (crossings->items[mid].end <= close) low = mid + 1;
        else high = mid;
    }
    return low < crossings->count && head < crossings->items[low].start && crossings->items[low].start < close;
}

static uint32_t directive_mark_at(const DirectiveSpans *heads, uint32_t position) {
    uint32_t low = 0, high = heads->count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (heads->items[mid].end < position) low = mid + 1;
        else high = mid;
    }
    return low;
}

// code-gauge-allow functionNcss -- Both candidate spans are chosen before the scanner advances the shared lexer.
// code-gauge-allow functionCognitiveComplexity -- The two grammar branches choose directive spans using both the matched outer raw token and any following malformed macro.
static bool scan_mark_choices(const EmptyDirectives *state, TSLexer *lexer, bool marker, TSSymbol boundary, TSSymbol short_text, TSSymbol long_text) {
    if (!state || !state->mark_heads.count) return false;
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = directive_mark_at(&state->mark_heads, position.bytes);
    if (low == state->mark_heads.count || position.bytes < state->mark_heads.items[low].start) return false;
    if (marker && position.bytes < state->mark_heads.items[low].end)
        return scan_directive_argument_span(&state->mark_heads, lexer, boundary, true);
    if (position.bytes != state->mark_heads.items[low].end) return false;
    TSSymbol token = short_text ? short_text : long_text;
    if (!token) return false;
    uint32_t close = state->mark_comments.items[low].end;
    bool crossing = directive_raw_crosses_comment(&state->mark_crossings, position.bytes, close);
    bool line = (short_text != 0) != crossing;
    uint32_t group = directive_mark_at(&state->mark_comments, close);
    if (group == low && state->mark_comments.items[group].start == UINT32_MAX && !crossing) line = false;
    uint32_t owner = state->mark_lines.items[group].start;
    if (!crossing && owner && ((owner == UINT32_MAX && !state->mark_comments.items[group].start) || state->mark_comments.items[group].start == UINT32_MAX))
        line = position.bytes < owner;
    DirectiveSpan shadow = state->mark_shadowed.items[group];
    if (shadow.end && directive_has_raw_between(&state->unclosed_raw, shadow.start, shadow.end)) line = true;
    if (!line && !crossing && !state->mark_comments.items[group].start &&
        directive_has_raw_between(&state->unclosed_raw, position.bytes, close)) return false;
    uint32_t end = line ? state->mark_lines.items[low].end : close;
    while (position.bytes < end && !pragma_eof(lexer)) {
        lexer->advance(lexer, false);
        lexer->get_position(lexer, &position);
    }
    lexer->result_symbol = token;
    lexer->mark_end(lexer);
    return line || scan_preproc_arg(lexer, false, PREPROC_ARGUMENT_TEXT_CONTINUATION);
}

static void directive_mark_exit(EmptyDirectives *state, DirectiveBuffer *buffer) {
    buffer->mark_ends_scope = true;
    state->mark_lines.items[buffer->mark_group - 1].start = UINT32_MAX;
}

// code-gauge-allow functionCognitiveComplexity -- Matched braces and exits from earlier scope owners determine which pragma can claim a terminator.
static void directive_mark_source(EmptyDirectives *state, const DirectiveInput *input, bool label, int32_t c) {
    DirectiveBuffer *buffer = input->buffer;
    if (!buffer->mark_group || input->previous_byte > buffer->mark_comment_close) return;
    DirectiveSpan *candidate = &state->mark_comments.items[buffer->mark_group - 1];
    if (buffer->conditional_depth < buffer->mark_initial_depth) {
        buffer->mark_initial_depth = buffer->conditional_depth;
        directive_mark_exit(state, buffer);
    }
    if (buffer->raw_directive_start) return;
    if (c == '*' && !label && input->previous_byte == buffer->mark_comment_close)
        candidate->start = buffer->mark_ends_scope && state->mark_lines.items[buffer->mark_group - 1].start == UINT32_MAX ? input->previous_byte : UINT32_MAX;
    if (c == '{') {
        if (!buffer->mark_braces++) candidate->start = input->previous_byte;
    } else if (c == '}') {
        if (!buffer->mark_braces) {
            directive_mark_exit(state, buffer);
        }
        else if (!--buffer->mark_braces) candidate->start = 0;
    }
}

// code-gauge-allow functionNcss -- The first candidate caches the shared close and later candidates update the owning span.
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
            buffer->mark_comment_end = close.byte;
            break;
        }
    }
    if (!buffer->mark_comment_end) return;
    directive_spans_push(&state->mark_heads, start + 1, head);
    directive_spans_push(&state->mark_lines, 0, line.byte);
    directive_spans_push(&state->mark_comments, 0, buffer->mark_comment_end);
    directive_spans_push(&state->mark_shadowed, 0, 0);
    buffer->failed |= state->mark_shadowed.failed || state->mark_heads.failed || state->mark_lines.failed || state->mark_comments.failed;
    if (buffer->failed) return;
    uint32_t count = state->mark_comments.count;
    if (count == 1 || state->mark_comments.items[count - 2].end != buffer->mark_comment_end) {
        buffer->mark_group = count;
        buffer->mark_braces = 0;
        buffer->mark_initial_depth = buffer->conditional_depth;
        buffer->mark_ends_scope = false;
    } else if (buffer->mark_ends_scope && state->mark_lines.items[buffer->mark_group - 1].start == UINT32_MAX) {
        state->mark_lines.items[buffer->mark_group - 1].start = head;
        buffer->mark_braces = 0;
        buffer->mark_initial_depth = buffer->conditional_depth;
    }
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

static bool directive_raw_close(DirectiveInput *candidate, const char *delimiter, unsigned length, uint32_t limit);

static void directive_raw_recover(DirectiveInput *input, uint32_t quote_byte);

static uint32_t directive_next_raw_match(RawDelimiterIndex *index, uint32_t node, uint32_t body) {
    if (!node) return 0;
    uint32_t *match = &index->nodes[node].next_match;
    while (*match && index->matches[*match - 1].start < body) *match = index->matches[*match - 1].next;
    return *match;
}

static void directive_resume_raw(RawDelimiterIndex *index, uint32_t node, uint32_t body, uint32_t mark) {
    uint32_t match = directive_next_raw_match(index, node, body);
    if (match && !index->matches[match - 1].resume) {
        index->matches[match - 1].resume = mark;
        index->pending++;
    }
}

static uint32_t directive_reached_raw_end(RawDelimiterIndex *index, uint32_t start, uint32_t byte) {
    while (index->resume_cursor < index->match_count) {
        struct RawClosing *match = &index->matches[index->resume_cursor];
        if (match->end > byte) break;
        index->resume_cursor++;
        if (!match->resume) continue;
        index->pending--;
        if (match->end > start) return match->resume;
    }
    return false;
}

static void directive_mark_raw_close(DirectiveInput *candidate, DirectiveInput body, uint32_t quote, uint32_t match_end, uint32_t node) {
    DirectiveBuffer *buffer = body.buffer;
    if (quote >= buffer->mark_comment_end || buffer->mark_comment_end >= match_end) return;
    directive_resume_raw(&buffer->raw_closings, node, body.byte, buffer->mark_group);
    directive_spans_push(buffer->mark_crossings, quote, buffer->mark_comment_end + 1);
    buffer->failed |= buffer->mark_crossings->failed;
    while (body.byte < buffer->mark_comment_end) directive_next(&body);
    *candidate = body;
}

static bool directive_raw_end(DirectiveInput *input, DirectiveInput body, uint32_t quote_byte, const char *delimiter, unsigned length) {
    DirectiveInput candidate = body;
    RawDelimiterIndex *index = &input->buffer->raw_closings;
    uint32_t limit = quote_byte < input->buffer->mark_comment_end ? input->buffer->mark_comment_end : UINT32_MAX;
    uint32_t node = directive_raw_node(index, delimiter, length, false);
    if (index->count && (!node || index->nodes[node].last_quote < body.byte)) return false;
    bool complete = directive_raw_close(&candidate, delimiter, length, limit);
    if (complete && candidate.byte <= limit) {
        *input = candidate;
        return true;
    }
    if (!index->count) {
        directive_index_closings(body);
        node = directive_raw_node(index, delimiter, length, false);
    }
    if (complete || (node && limit != UINT32_MAX && index->nodes[node].last_quote >= limit)) {
        directive_mark_raw_close(input, body, quote_byte, complete ? candidate.byte : limit + 1, node);
        return true;
    }
    return false;
}

typedef struct {
    char text[16];
    unsigned length;
    uint32_t quote;
} DirectiveRawDelimiter;

static bool directive_raw_open(DirectiveInput *input, DirectiveRawDelimiter *delimiter) {
    directive_next(input);
    delimiter->quote = input->previous_byte;
    int32_t c;
    while ((c = directive_next(input)) != '(') {
        if (delimiter->length == sizeof(delimiter->text) || c < 0x21 || c > 0x7e || c == ')' || c == '\\') return false;
        delimiter->text[delimiter->length++] = (char)c;
    }
    return true;
}

static bool directive_outer_raw_end(DirectiveInput *body, const DirectiveRawDelimiter *delimiter) {
    RawDelimiterIndex *index = &body->buffer->raw_closings;
    if (!index->pending || (body->buffer->raw_directive_start && delimiter->quote < body->buffer->mark_comment_end)) return false;
    directive_reached_raw_end(index, body->byte, body->byte);
    if (!index->pending) return false;
    uint32_t node = directive_raw_node(index, delimiter->text, delimiter->length, false);
    uint32_t own = directive_next_raw_match(index, node, body->byte);
    uint32_t limit = own ? index->matches[own - 1].end : UINT32_MAX;
    DirectiveInput cursor = *body;
    while (cursor.byte < limit && directive_has(&cursor, cursor.index)) {
        directive_physical_next(&cursor);
        uint32_t mark = directive_reached_raw_end(index, body->byte, cursor.byte);
        if (mark) {
            if (cursor.byte < limit) body->buffer->mark_shadowed->items[mark - 1] = (DirectiveSpan){cursor.byte, limit};
            *body = cursor;
            return true;
        }
    }
    return false;
}

static bool directive_raw(DirectiveInput *input) {
    DirectiveInput candidate = *input;
    DirectiveRawDelimiter delimiter = {0};
    if (!directive_raw_open(&candidate, &delimiter)) return false;
    if (directive_outer_raw_end(&candidate, &delimiter)) {
        *input = candidate;
        return true;
    }
    if (directive_raw_end(input, candidate, delimiter.quote, delimiter.text, delimiter.length)) return true;
    *input = candidate;
    directive_raw_recover(input, delimiter.quote);
    return true;
}

// code-gauge-allow functionCognitiveComplexity -- The same pass stops at a line ending, a block terminator, or an indexed raw-token boundary.
static bool directive_comment_with_raw_ends(DirectiveInput *input, bool *line, RawDelimiterIndex *index) {
    uint32_t start = input->byte;
    *line = directive_next(input) == '/';
    int32_t previous = 0;
    DirectiveRun run = *line ? DIRECTIVE_RUN_LINE_COMMENT : DIRECTIVE_RUN_BLOCK_COMMENT;
    while (directive_has(input, input->index)) {
        bool pending = index && index->pending && !*line;
        if (!pending && previous != '*') {
            uint32_t length = directive_plain_run(input, run);
            if (length) previous = directive_character(input, input->index - 1);
        }
        int32_t c = directive_next(input);
        if (pending && directive_reached_raw_end(index, start, input->byte)) return true;
        if (*line ? c == '\n' : (previous == '*' && c == '/')) return true;
        previous = c;
    }
    return *line;
}

static bool directive_comment(DirectiveInput *input, bool *line) {
    return directive_comment_with_raw_ends(input, line, NULL);
}

static void directive_recovery_word(DirectiveInput *input, int32_t first);

static bool directive_recovery_unclosed_comment(DirectiveInput *input, int32_t c) {
    if (preproc_word(c, false) || (c >= '0' && c <= '9')) {
        directive_recovery_word(input, c);
        return false;
    }
    if (directive_label_skip_quote(input, c) || c != '/') return false;
    int32_t next = directive_peek(input);
    if (next == '/') {
        while (directive_has(input, input->index) && directive_peek(input) != '\n') directive_next(input);
    } else if (next == '*') {
        bool single = false;
        DirectiveInput comment = *input;
        if (input->byte > input->buffer->last_comment_close || !directive_comment(&comment, &single)) return true;
        *input = comment;
    }
    return false;
}

static bool directive_recovery_hash(DirectiveInput *input) {
    for (;;) {
        int32_t c;
        while ((c = directive_peek(input)) != '\n' && pragma_space(c)) directive_next(input);
        DirectiveInput comment = *input;
        if (directive_next(&comment) != '/' || directive_peek(&comment) != '*') break;
        bool single = false;
        if (comment.byte > comment.buffer->last_comment_close || !directive_comment(&comment, &single)) break;
        *input = comment;
    }
    return directive_peek(input) == '#';
}

static bool directive_body_declaration(DirectiveInput input, int32_t c) {
    char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1];
    unsigned n = 0;
    do {
        if (n + 1 == sizeof word || c > 127) return false;
        word[n++] = (char)c;
        if (!directive_has(&input, input.index)) break;
        c = directive_physical_next(&input);
    } while (preproc_word(c, true));
    word[n] = 0;
    return function_macro_word_in(word, function_macro_object_prefix_keywords,
        sizeof(function_macro_object_prefix_keywords) / sizeof *function_macro_object_prefix_keywords);
}

static void directive_body_quoted(DirectiveInput *cursor, int32_t c, bool word) {
    if (c == '"' || c == 39) { directive_label_skip_quote(cursor, c); return; }
    if (word || (c != 'R' && c != 'u' && c != 'U' && c != 'L')) return;
    DirectiveInput prefix = *cursor;
    if (c == 'u' && directive_peek(&prefix) == '8') directive_next(&prefix);
    if (c != 'R' && directive_next(&prefix) != 'R') return;
    if (directive_peek(&prefix) != '"') return;
    directive_recovery_word(cursor, c);
}

static void directive_body_newline(DirectiveInput *cursor, int32_t c) {
    if (!directive_has(cursor, cursor->index)) return;
    int32_t next = directive_character(cursor, cursor->index);
    if (directive_newline(next) && next != c) directive_physical_next(cursor);
}

static bool directive_body_comment_opener(DirectiveInput cursor, bool boundary) {
    int32_t next = directive_peek(&cursor);
    return next == '*' || (boundary && next == '/');
}

static bool directive_body_command(DirectiveInput input);

// code-gauge-allow functionNcss -- Physical line boundaries and lexical ownership are tracked together before resuming directive scanning.
// code-gauge-allow functionCognitiveComplexity -- Recovery observes physical lines in raw text and preserves independently complete C tokens.
static bool directive_raw_body_join(DirectiveInput *input, DirectiveInput *cursor) {
    DirectiveInput boundary = *input;
    directive_next(cursor);
    bool first = true, slash = false, joined = false, word = false, token_boundary = true, declaration = false;
    while (directive_has(cursor, cursor->index)) {
        DirectiveInput here = *cursor;
        int32_t c = directive_physical_next(cursor);
        if (directive_horizontal(c)) { word = false; token_boundary = true; continue; }
        if (directive_newline(c)) {
            word = false;
            token_boundary = true;
            directive_body_newline(cursor, c);
            boundary = here;
            first = true;
            joined = slash;
            slash = false;
            continue;
        }
        if (first && c == '#' && directive_body_command(*cursor)) {
            if (joined) *input = boundary;
            return joined;
        }
        if (first && preproc_word(c, false)) declaration |= directive_body_declaration(*cursor, c);
        if (declaration && (c == ';' || c == '{')) return false;
        if (c == '/' && directive_body_comment_opener(*cursor, token_boundary)) {
            bool line = false;
            if (!directive_comment(cursor, &line)) return false;
            if (line) { first = true; joined = false; }
            slash = word = false;
            token_boundary = true;
            continue;
        }
        directive_body_quoted(cursor, c, word);
        first = false;
        word = preproc_word(c, true);
        token_boundary = c == ';' || c == '{' || c == '}' || c == ')';
        slash = c == '\\';
    }
    return false;
}

// Raw directives starting inside the range of a scan that found no joined directive skip the scan, which keeps recovery
// linear in the input. A fresh scan from such a start could differ only where the earlier scan read a joined directive
// as quoted or commented text.
static bool directive_raw_body_splice(DirectiveInput *input) {
    DirectiveBuffer *buffer = input->buffer;
    if (input->byte > buffer->raw_body_start && input->byte < buffer->raw_body_end) return false;
    DirectiveInput cursor = *input;
    uint32_t start = input->byte;
    if (directive_raw_body_join(input, &cursor)) return true;
    buffer->raw_body_start = start;
    buffer->raw_body_end = cursor.byte;
    return false;
}

static void directive_raw_body_comment(DirectiveInput *input) {
    DirectiveInput cursor = *input;
    bool unfinished = false;
    while (directive_peek(&cursor) == '\n') {
        DirectiveInput boundary = cursor;
        directive_next(&cursor);
        if (directive_recovery_hash(&cursor)) {
            if (unfinished) *input = boundary;
            return;
        }
        while (directive_has(&cursor, cursor.index) && directive_peek(&cursor) != '\n') {
            int32_t c = directive_next(&cursor);
            if (!unfinished) unfinished = directive_recovery_unclosed_comment(&cursor, c);
        }
    }
}

static void directive_raw_recover(DirectiveInput *input, uint32_t quote_byte) {
    while (directive_has(input, input->index) && !directive_newline(directive_character(input, input->index)))
        directive_physical_next(input);
    if (input->buffer->raw_directive_start) {
        if (!directive_raw_body_splice(input)) directive_raw_body_comment(input);
        directive_spans_push(input->buffer->unclosed_raw, *input->buffer->raw_directive_start + 1, quote_byte);
        directive_spans_push(input->buffer->raw_boundaries, quote_byte, input->byte);
        input->buffer->failed |= input->buffer->raw_boundaries->failed;
        input->buffer->failed |= input->buffer->unclosed_raw->failed;
    }
}

static bool directive_raw_close(DirectiveInput *candidate, const char *delimiter, unsigned length, uint32_t limit) {
    while (candidate->byte < limit && directive_has(candidate, candidate->index)) {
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

static bool directive_add_raw_match(RawDelimiterIndex *index, uint32_t node, uint32_t start, uint32_t end) {
    if (!node || !directive_grow_items((void **)&index->matches, index->match_count, &index->match_capacity, sizeof(*index->matches))) return false;
    uint32_t id = ++index->match_count;
    index->matches[id - 1] = (struct RawClosing){.start = start, .end = end};
    RawDelimiterNode *delimiter = &index->nodes[node];
    if (delimiter->last_match) index->matches[delimiter->last_match - 1].next = id;
    else delimiter->next_match = id;
    delimiter->last_match = id;
    delimiter->last_quote = start;
    return true;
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
                if (!directive_add_raw_match(index, node, closing_start, candidate.byte)) { scan.buffer->failed = true; return; }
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
