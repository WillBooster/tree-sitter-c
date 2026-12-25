#ifndef TREE_SITTER_C_WORD_MACROS_H_
#define TREE_SITTER_C_WORD_MACROS_H_

#include "macroLines.h"
#include "trailingAnnotation.h"

typedef enum { WORD_LIST_NONE, WORD_LIST_HEADER, WORD_LIST_TYPE, WORD_LIST_VALUE, WORD_LIST_EXPRESSION, WORD_LIST_PARAMETERS, WORD_LIST_WRAPPED_NAME } WordListKind;

typedef struct {
    uint32_t name, open, parent;
    WordListKind kind;
} WordList;

typedef struct {
    WordList *items;
    uint32_t count, capacity;
} WordLists;

typedef struct {
    uint32_t index, words, identifiers;
    bool valid, call, keyword, pointer, adjacent_names;
    bool macro_name, wrapped, simple_name, grouped_expression, adjacent_groups, operator_seen, ends_in_group;
} WordGroup;

typedef struct {
    WordGroup *items;
    uint32_t count, capacity;
} WordGroups;

typedef struct {
    uint32_t name, pending, wrapper, wrapped_name;
    bool named, word, macro_name;
    MacroWordRole role;
    bool opening, defining;
    // Two of 4,096 bits for each macro with parameters that the file defines so far, unless its name is in macro case. A name
    // that shares both bits is also taken as a macro.
    uint32_t defined[128];
    MacroArgumentWord token;
    MacroLineCursor line;
} WordCursor;

static bool word_list_punctuation(WordLists *lists, WordGroups *groups, WordCursor *cursor, TSLexer *lexer, int32_t c);
static bool collect_word_groups(WordLists *lists, WordGroups *groups, MacroLines *lines, Annotations *annotations, TSLexer *lexer);
static void word_list_identifier(TSLexer *lexer, WordCursor *cursor, WordGroups *groups, Annotations *annotations);
static void word_group_word(WordGroup *group, const char *word, bool named, bool previous_name);
static bool open_word_group(WordLists *lists, WordGroups *groups, uint32_t name, uint32_t open, bool named);
static uint32_t close_word_group(WordLists *lists, WordGroups *groups, WordCursor *cursor);
static bool word_list_trivia(TSLexer *lexer, WordCursor *cursor);
static void record_operand_group(WordGroup *parent, const WordGroup *child, WordList *entry);

static void collect_word_lists(WordLists *lists, MacroLines *lines, Annotations *annotations, TSLexer *lexer) {
    WordGroups groups = {0};
    bool ok = collect_word_groups(lists, &groups, lines, annotations, lexer);
    free(groups.items);
    if (!ok) lists->count = 0;
    for (uint32_t i = 0; i < lists->count; i++) {
        WordList *item = &lists->items[i];
        WordListKind parent = lists->items[item->parent].kind;
        if (item->kind == WORD_LIST_VALUE && parent != WORD_LIST_EXPRESSION) item->kind = WORD_LIST_NONE;
    }
    uint32_t kept = 0;
    for (uint32_t i = 0; i < lists->count; i++) {
        if (lists->items[i].kind) lists->items[kept++] = lists->items[i];
    }
    lists->count = kept;
}

static void classify_closed_group(WordLists *lists, WordCursor *cursor, int32_t c, bool identifier) {
    if (cursor->wrapper && c == '{') lists->items[cursor->wrapper - 1].kind = WORD_LIST_PARAMETERS;
    cursor->wrapper = 0;
    if (cursor->wrapped_name && c == '(') lists->items[cursor->wrapped_name - 1].kind = WORD_LIST_WRAPPED_NAME;
    cursor->wrapped_name = 0;
    if (cursor->pending && (identifier || c == '*')) lists->items[cursor->pending - 1].kind = WORD_LIST_TYPE;
    cursor->pending = 0;
}

static bool collect_word_groups(WordLists *lists, WordGroups *groups, MacroLines *lines, Annotations *annotations, TSLexer *lexer) {
    WordCursor cursor = {.line.newline = true, .line.phase = MACRO_PHASE_START};
    while (!pragma_eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (word_list_trivia(lexer, &cursor)) {
            cursor.token = (MacroArgumentWord){0};
            continue;
        }
        bool identifier = preproc_word(c, false);
        bool newline = cursor.line.newline;
        bool code = macro_line_token(lines, &cursor.line, c);
        classify_closed_group(lists, &cursor, c, identifier);
        annotation_token(annotations, c, newline, code, identifier);
        if (identifier) word_list_identifier(lexer, &cursor, groups, annotations);
        else if (!word_list_punctuation(lists, groups, &cursor, lexer, c)) return false;
        if (code && identifier) macro_line_word(lines, &cursor.line, lexer, cursor.name, cursor.role, cursor.opening);
        else if (code) macro_line_punctuation(lines, &cursor.line, lexer, c);
    }
    return true;
}

static bool word_list_punctuation(WordLists *lists, WordGroups *groups, WordCursor *cursor, TSLexer *lexer, int32_t c) {
    WordGroup *group = groups->count ? &groups->items[groups->count - 1] : NULL;
    if (c == '(') {
        TSLexerPosition open;
        lexer->get_position(lexer, &open);
        bool called = group ? cursor->word : cursor->named;
        if (!open_word_group(lists, groups, cursor->name, open.bytes, called)) return false;
        groups->items[groups->count - 1].grouped_expression = cursor->named;
        groups->items[groups->count - 1].macro_name = cursor->macro_name;
    } else if (c == ')' && group) {
        cursor->pending = close_word_group(lists, groups, cursor);
    } else if (group) {
        group->simple_name = false;
        group->grouped_expression &= group->ends_in_group && c > 0 && c < 128 && strchr("+-*&=", (int)c);
        group->ends_in_group = false;
        group->operator_seen = true;
        if (c == '*') group->pointer = true;
        else group->valid = false;
    }
    cursor->macro_name = cursor->named = cursor->word = false;
    if (c == '/') return true;
    if (function_macro_argument_token(lexer, &cursor->token, NULL) == MACRO_ARGUMENT_PLAIN) {
        advance_macro_argument_word(&cursor->token, c);
        lexer->advance(lexer, false);
    }
    return true;
}

static bool macro_case_name(const char *word) {
    if (*word < 'A' || *word > 'Z') return false;
    while (*++word) if (!macro_case_character(*word)) return false;
    return true;
}

// Py_BEGIN_ALLOW_THREADS and _Py_BEGIN_SUPPRESS_IPH carry a prefix that is not in macro case.
static bool macro_statement_name(const char *word) {
    while (*word == '_') word++;
    if (macro_case_name(word)) return true;
    const char *rest = memchr(word, '_', strlen(word));
    return rest && macro_case_name(rest + 1);
}

static bool macro_name_part_is(const char *part, const char *expected) {
    while (*expected && *part == *expected) {
        part++;
        expected++;
    }
    return !*expected && (!*part || *part == '_');
}

// Lower-case `start` is left out: in xa_for_each_start it names the position where an iteration starts.
static bool macro_opening_name(const char *word) {
    while (*word) {
        if (macro_name_part_is(word, "begin") || macro_name_part_is(word, "BEGIN") || macro_name_part_is(word, "START")) return true;
        while (*word && *word != '_') word++;
        while (*word == '_') word++;
    }
    return false;
}

// Runs after the lexer consumes `word`, so its lookahead tells whether a definition has parameters.
static MacroWordRole macro_name_role(WordCursor *cursor, const TSLexer *lexer, const char *word) {
    bool defining = cursor->defining;
    cursor->defining = cursor->line.directive && !strcmp(word, "define");
    if (macro_statement_name(word)) return MACRO_WORD_MACRO_CASE;
    // The C standard, POSIX and MSVC let these stand without a semicolon.
    static const char *const complete[] = {"_Pragma", "__pragma", "pthread_cleanup_pop", "pthread_cleanup_push"};
    if (function_macro_word_in(word, complete, sizeof(complete) / sizeof(complete[0]))) return MACRO_WORD_DEFINED;
    uint32_t hash = 2166136261u;
    for (const char *c = word; *c; c++) hash = (hash ^ (unsigned char)*c) * 16777619u;
    uint32_t *first = &cursor->defined[hash >> 5 & 127], *second = &cursor->defined[hash >> 17 & 127];
    uint32_t first_bit = 1u << (hash & 31), second_bit = 1u << (hash >> 12 & 31);
    if (defining && lexer->lookahead == '(') {
        *first |= first_bit;
        *second |= second_bit;
    }
    return *first & first_bit && *second & second_bit ? MACRO_WORD_DEFINED : MACRO_WORD_NAME;
}

static MacroWordRole macro_keyword_role(const char *word) {
    static const char *const headers[] = {"for", "if", "switch", "while"};
    if (function_macro_word_in(word, headers, sizeof(headers) / sizeof(headers[0]))) return MACRO_WORD_HEADER;
    return !strcmp(word, "else") || !strcmp(word, "do") ? MACRO_WORD_PREFIX : MACRO_WORD_ORDINARY;
}

static void word_list_identifier(TSLexer *lexer, WordCursor *cursor, WordGroups *groups, Annotations *annotations) {
    TSLexerPosition start;
    lexer->get_position(lexer, &start);
    cursor->name = start.bytes;
    char word[64] = {0};
    MacroName spelling = {.word = word, .capacity = sizeof(word) - 1, .ascii = true, .lookahead_only = true, .preserve_end = true};
    scan_macro_name_from(lexer, &spelling, false);
    const char *ascii = spelling.ascii ? word : "";
    unsigned categories = macro_keyword_categories(ascii);
    if (!cursor->line.directive) annotation_name(annotations, start.bytes, ascii, categories);
    cursor->token = (MacroArgumentWord){0};
    if (spelling.ascii && spelling.length <= 3) {
        for (unsigned i = 0; i < spelling.length; i++) advance_macro_argument_word(&cursor->token, word[i]);
    }
    bool previous_name = cursor->named;
    cursor->macro_name = previous_name && spelling.ascii && macro_case_name(word);
    cursor->word = true;
    cursor->named = !(categories & WORD_KEYWORD);
    cursor->role = cursor->named ? macro_name_role(cursor, lexer, ascii) : macro_keyword_role(word);
    cursor->opening = spelling.ascii && macro_opening_name(word);
    if (groups->count) word_group_word(&groups->items[groups->count - 1], ascii, cursor->named, previous_name);
}

static void word_group_word(WordGroup *group, const char *word, bool named, bool previous_name) {
    group->grouped_expression = false;
    // Annotations that open a group belong to a declarator, as in `BOOL (FAR WINAPI *f)(int)`.
    if (!group->words && named && (marker_annotation(word) || !strncmp(word, "__", 2))) return;
    group->words++;
    group->identifiers += named;
    group->keyword |= !named;
    group->adjacent_names |= previous_name && named;
}

static bool open_word_group(WordLists *lists, WordGroups *groups, uint32_t name, uint32_t open, bool named) {
    uint32_t parent_index = 0;
    if (groups->count) {
        WordGroup *parent = &groups->items[groups->count - 1];
        parent->simple_name = false;
        parent_index = parent->index;
        // Only a single parenthesized argument can supply the entire parameter list in NAME((...)) {.
        parent->wrapped = parent->valid && !parent->call && !named;
        parent->call |= named;
        parent->valid &= named;
    }
    if (!directive_grow_items((void **)&groups->items, groups->count, &groups->capacity, sizeof(*groups->items))) return false;
    WordGroup group = {.valid = named, .index = lists->count, .simple_name = !named};
    if (!directive_grow_items((void **)&lists->items, lists->count, &lists->capacity, sizeof(*lists->items))) return false;
    lists->items[lists->count++] = (WordList){.name = named ? name : open, .open = open, .parent = parent_index};
    groups->items[groups->count++] = group;
    return true;
}

static uint32_t close_word_group(WordLists *lists, WordGroups *groups, WordCursor *cursor) {
    const WordGroup *group = &groups->items[--groups->count];
    if (group->macro_name && group->identifiers == 1 && group->words == 1 && !group->operator_seen && !group->call)
        cursor->wrapped_name = group->index + 1;
    if (group->wrapped && !group->words && !group->operator_seen) cursor->wrapper = group->index + 1;
    if (groups->count) record_operand_group(&groups->items[groups->count - 1], group, &lists->items[group->index]);
    if (group->grouped_expression && group->operator_seen && group->adjacent_groups && group->ends_in_group) {
        lists->items[group->index].kind = WORD_LIST_EXPRESSION;
        return 0;
    }
    if (!group->valid || group->words < (group->call ? 2u : 3u)) return 0;
    // Leave products and a single tagged declarator such as struct S *p to ordinary C parsing.
    if ((group->pointer && !group->keyword && !group->adjacent_names) || (group->keyword && group->identifiers < 3)) return 0;
    lists->items[group->index].kind = WORD_LIST_HEADER;
    return group->index + 1;
}

static void record_operand_group(WordGroup *parent, const WordGroup *child, WordList *entry) {
    if (!child->simple_name || child->words != 1 || child->identifiers != 1) {
        parent->grouped_expression = false;
        return;
    }
    if (!parent->ends_in_group) entry->kind = WORD_LIST_VALUE;
    parent->adjacent_groups |= parent->ends_in_group;
    parent->ends_in_group = true;
}

static bool word_list_trivia(TSLexer *lexer, WordCursor *cursor) {
    int32_t c = lexer->lookahead;
    if (pragma_space(c)) {
        lexer->advance(lexer, false);
        if (directive_newline(c)) cursor->pending = 0;
        macro_line_space(&cursor->line, c);
        return true;
    }
    if (c != '/' || !scan_pragma_comment(lexer)) return false;
    cursor->line.commented = true;
    return true;
}

static WordListKind word_list_at(const WordLists *lists, TSLexer *lexer, bool name) {
    if (!lists->count) return WORD_LIST_NONE;
    TSLexerPosition pos;
    lexer->get_position(lexer, &pos);
    uint32_t low = 0, high = lists->count;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        const WordList *list = &lists->items[mid];
        uint32_t byte = name ? list->name : list->open;
        if (byte == pos.bytes) return list->kind;
        if (byte < pos.bytes) low = mid + 1;
        else high = mid;
    }
    return WORD_LIST_NONE;
}

#endif
