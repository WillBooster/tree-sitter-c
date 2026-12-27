#ifndef TREE_SITTER_C_WORD_MACROS_H_
#define TREE_SITTER_C_WORD_MACROS_H_

#include "macroLines.h"
#include "trailingAnnotation.h"

typedef enum { WORD_LIST_NONE, WORD_LIST_HEADER, WORD_LIST_TYPE, WORD_LIST_VALUE, WORD_LIST_EXPRESSION, WORD_LIST_PARAMETERS, WORD_LIST_WRAPPED_NAME, WORD_LIST_STATEMENTS } WordListKind;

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
    bool macro_name, declared_name, wrapped, simple_name, grouped_expression, adjacent_groups, operator_seen, ends_in_group;
    bool started, listed, several, empty_first;
} WordGroup;

typedef struct {
    WordGroup *items;
    uint32_t count, capacity;
} WordGroups;

// `QLIST_HEAD(, Node) nodes;` declares `nodes`, where a call with several arguments is the type.
typedef enum {
    LIST_TYPE_NONE,
    LIST_TYPE_START,     // A declaration can start here.
    LIST_TYPE_NAME,      // After the name of the macro.
    LIST_TYPE_CALL,      // After its arguments.
    LIST_TYPE_DECLARED,  // After the declared name.
    LIST_TYPE_SIZE,      // In brackets after the declared name.
} ListTypeState;

typedef struct {
    ListTypeState state;
    uint32_t list;
    bool certain;  // Otherwise the call may head a statement, as in `FOR_EACH(i, n) total[i] = 0;`.
    bool adjacent;  // Whether a name without brackets follows on the same line.
} ListTypeCall;

typedef enum { TYPEDEF_NONE, TYPEDEF_SPECIFIERS, TYPEDEF_TYPE, TYPEDEF_NAMED } TypedefState;

typedef struct {
    uint32_t name, pending, wrapper, wrapped_name, prototype_name, parameters_of, braces, typedef_braces, outer_groups;
    bool named, word, macro_name, declared_name, after_semicolon, after_string;
    bool typed;  // Whether a type, and possibly `*`, precedes. In braces, only a type keyword is one: `a * b(c);` can be a product.
    TypedefState typedef_state;  // Outside the braces and parentheses of a typedef.
    MacroWordRole role;
    bool opening;
    MacroArgumentWord token;
    MacroLineCursor line;
    bool directive;
    ListTypeCall list_type;
} WordCursor;

static bool word_list_punctuation(WordLists *lists, WordGroups *groups, WordCursor *cursor, TSLexer *lexer, int32_t c);
static void word_group_punctuation(WordGroup *group, int32_t c);
static bool collect_word_groups(WordLists *lists, WordGroups *groups, MacroLines *lines, Annotations *annotations, TSLexer *lexer);
static void directive_groups(WordGroups *groups, WordCursor *cursor);
static void word_list_identifier(TSLexer *lexer, WordCursor *cursor, WordGroups *groups, Annotations *annotations);
static void word_group_word(WordGroup *group, const char *word, bool named, bool previous_name);
static void typedef_word(WordCursor *cursor, const char *word, unsigned categories);
static bool open_word_group(WordLists *lists, WordGroups *groups, uint32_t name, uint32_t open, bool named);
static uint32_t close_word_group(WordLists *lists, WordGroups *groups, WordCursor *cursor);
static bool is_statement_group(const WordGroup *group, const WordCursor *cursor);
static void list_type_arguments(ListTypeCall *call, const WordGroup *group, bool file_scope);
static void list_type_word(ListTypeCall *call, unsigned categories, bool declarable);
static bool list_type_punctuation(ListTypeCall *call, int32_t c);
static bool is_header_word_group(const WordGroup *group);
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
    // `int CC(T) (*f)(int a);` declares `f`.
    if (cursor->parameters_of && c != '*') lists->items[cursor->parameters_of - 1].kind = WORD_LIST_WRAPPED_NAME;
    cursor->parameters_of = c == '(' ? cursor->wrapped_name : 0;
    if (cursor->prototype_name && c == ';') lists->items[cursor->prototype_name - 1].kind = WORD_LIST_WRAPPED_NAME;
    cursor->wrapped_name = cursor->prototype_name = 0;
    if (cursor->pending && (identifier || c == '*')) lists->items[cursor->pending - 1].kind = WORD_LIST_TYPE;
    cursor->pending = 0;
}

static bool collect_word_groups(WordLists *lists, WordGroups *groups, MacroLines *lines, Annotations *annotations, TSLexer *lexer) {
    WordCursor cursor = {.line.newline = true, .line.phase = MACRO_PHASE_START, .list_type.state = LIST_TYPE_START};
    while (!pragma_eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (word_list_trivia(lexer, &cursor)) {
            cursor.token = (MacroArgumentWord){0};
            if (c == '\n') block_marker_newline(&annotations->blocks);
            continue;
        }
        bool identifier = preproc_word(c, false);
        bool newline = cursor.line.newline;
        bool code = macro_line_token(lines, &cursor.line, c);
        directive_groups(groups, &cursor);
        classify_closed_group(lists, &cursor, c, identifier);
        annotation_token(annotations, c, newline, code, identifier);
        if (newline && !code) {
            conditional_string_directive(&annotations->strings, macro_line_position(lexer));
            operand_group_directive(&annotations->operands, macro_line_position(lexer));
        }
        if (identifier) word_list_identifier(lexer, &cursor, groups, annotations);
        else if (!word_list_punctuation(lists, groups, &cursor, lexer, c)) return false;
        cursor.after_semicolon = c == ';';
        cursor.after_string = c == '"';
        if (code && identifier) macro_line_word(lines, &cursor.line, lexer, cursor.name, cursor.role, cursor.opening);
        else if (code) macro_line_punctuation(lines, &cursor.line, lexer, c);
    }
    block_marker_token(&annotations->blocks, 0, true, false);
    return true;
}

// Drops the groups that a directive leaves open, as `#define BEGIN(x) f((x)` does.
static void directive_groups(WordGroups *groups, WordCursor *cursor) {
    if (!cursor->directive) cursor->outer_groups = groups->count;
    else if (!cursor->line.directive && groups->count > cursor->outer_groups) groups->count = cursor->outer_groups;
    cursor->directive = cursor->line.directive;
}

static bool word_list_punctuation(WordLists *lists, WordGroups *groups, WordCursor *cursor, TSLexer *lexer, int32_t c) {
    WordGroup *group = groups->count ? &groups->items[groups->count - 1] : NULL;
    // `extern "C" {` opens no block.
    if (c == '{' && !cursor->line.directive && !cursor->after_string) cursor->braces++;
    if (c == '}' && !cursor->line.directive && cursor->braces) cursor->braces--;
    if (cursor->typedef_state && cursor->braces == cursor->typedef_braces) {
        if (c == '}') cursor->typedef_state = TYPEDEF_TYPE;
        if (c == ';') cursor->typedef_state = TYPEDEF_NONE;
    }
    if (!group && !cursor->line.directive && list_type_punctuation(&cursor->list_type, c)) lists->items[cursor->list_type.list].kind = WORD_LIST_TYPE;
    if (c == '(') {
        TSLexerPosition open;
        lexer->get_position(lexer, &open);
        bool called = group ? cursor->word : cursor->named;
        if (!open_word_group(lists, groups, cursor->name, open.bytes, called)) return false;
        groups->items[groups->count - 1].grouped_expression = cursor->named;
        groups->items[groups->count - 1].macro_name = cursor->macro_name;
        groups->items[groups->count - 1].declared_name = cursor->declared_name;
    } else if (c == ')' && group) {
        cursor->pending = close_word_group(lists, groups, cursor);
    } else if (group) {
        word_group_punctuation(group, c);
    }
    cursor->typed = c == '*' && (cursor->typed || (cursor->named && !cursor->braces));
    cursor->macro_name = cursor->declared_name = cursor->named = cursor->word = false;
    if (c == '/') return true;
    if (function_macro_argument_token(lexer, &cursor->token, NULL) == MACRO_ARGUMENT_PLAIN) {
        advance_macro_argument_word(&cursor->token, c);
        lexer->advance(lexer, false);
    }
    return true;
}

static void word_group_punctuation(WordGroup *group, int32_t c) {
    group->listed &= c == ',' || c == '*';
    group->empty_first |= c == ',' && !group->started && !group->several;
    group->several |= c == ',';
    group->simple_name = false;
    group->grouped_expression &= group->ends_in_group && c > 0 && c < 128 && strchr("+-*&=", (int)c);
    group->ends_in_group = false;
    group->operator_seen = true;
    if (c == ',') group->call = group->keyword = group->adjacent_names = group->pointer = false;
    if (c == '*') group->pointer = true;
    else group->valid = false;
}

static bool macro_case_name(const char *word) {
    if (*word < 'A' || *word > 'Z') return false;
    while (*++word) if (!macro_case_character(*word)) return false;
    return true;
}

// Py_BEGIN_ALLOW_THREADS and _Py_BEGIN_SUPPRESS_IPH carry a prefix that is not in macro case.
static bool macro_statement_name(const char *word) {
    if (macro_case_name(word)) return true;
    while (*word == '_') word++;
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
    if (cursor->line.directive) {
        conditional_string_command(&annotations->strings, ascii);
        operand_group_command(&annotations->operands, ascii);
    } else {
        annotation_name(annotations, start.bytes, ascii, categories);
    }
    cursor->token = (MacroArgumentWord){0};
    if (spelling.ascii && spelling.length <= 3) {
        for (unsigned i = 0; i < spelling.length; i++) advance_macro_argument_word(&cursor->token, word[i]);
    }
    bool previous_name = cursor->named;
    cursor->macro_name = (previous_name || cursor->typed) && spelling.ascii && macro_case_name(word);
    cursor->declared_name = !cursor->macro_name && (cursor->typed || (previous_name && !cursor->braces));
    if (!cursor->line.directive && !groups->count) {
        typedef_word(cursor, ascii, categories);
        bool typedef_name = cursor->typedef_state && cursor->braces == cursor->typedef_braces;
        list_type_word(&cursor->list_type, categories, typedef_name || (!macro_case_name(ascii) && !marker_annotation(ascii)));
    }
    cursor->typed = categories & WORD_TYPE;
    cursor->word = true;
    cursor->named = !(categories & WORD_KEYWORD);
    cursor->role = !cursor->named ? macro_keyword_role(word) : spelling.ascii && macro_statement_name(word) ? MACRO_WORD_MACRO_CASE : MACRO_WORD_NAME;
    cursor->opening = spelling.ascii && macro_opening_name(word);
    if (groups->count) word_group_word(&groups->items[groups->count - 1], ascii, cursor->named, previous_name);
}

// `typedef int NAME(output);` declares the type `NAME(output)`, as its uses show. After another name, as in
// `typedef int number DEPRECATED_FOR(int64);`, the call is an annotation.
static void typedef_word(WordCursor *cursor, const char *word, unsigned categories) {
    if (!strcmp(word, "typedef")) {
        cursor->typedef_state = TYPEDEF_SPECIFIERS;
        cursor->typedef_braces = cursor->braces;
        return;
    }
    if (!cursor->typedef_state || cursor->braces != cursor->typedef_braces) return;
    cursor->declared_name = cursor->typedef_state == TYPEDEF_TYPE && macro_case_name(word) && !(categories & WORD_KEYWORD);
    cursor->macro_name = false;
    if (categories & WORD_KEYWORD) {
        bool tag = !strcmp(word, "struct") || !strcmp(word, "union") || !strcmp(word, "enum");
        if (categories & WORD_TYPE && !(categories & WORD_TYPE_QUALIFIER) && !tag) cursor->typedef_state = TYPEDEF_TYPE;
    } else {
        cursor->typedef_state = cursor->typedef_state == TYPEDEF_SPECIFIERS ? TYPEDEF_TYPE : TYPEDEF_NAMED;
    }
}

static void word_group_word(WordGroup *group, const char *word, bool named, bool previous_name) {
    group->started = true;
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
        parent->simple_name = parent->listed = false;
        parent_index = parent->index;
        // Only a single parenthesized argument can supply the entire parameter list in NAME((...)) {.
        parent->wrapped = parent->valid && !parent->call && !named;
        parent->call |= named;
        parent->valid &= named;
    }
    if (!directive_grow_items((void **)&groups->items, groups->count, &groups->capacity, sizeof(*groups->items))) return false;
    WordGroup group = {.valid = named, .listed = true, .index = lists->count, .simple_name = !named};
    if (!directive_grow_items((void **)&lists->items, lists->count, &lists->capacity, sizeof(*lists->items))) return false;
    lists->items[lists->count++] = (WordList){.name = named ? name : open, .open = open, .parent = parent_index};
    groups->items[groups->count++] = group;
    return true;
}

static uint32_t close_word_group(WordLists *lists, WordGroups *groups, WordCursor *cursor) {
    const WordGroup *group = &groups->items[--groups->count];
    if (group->identifiers == 1 && group->words == 1 && !group->operator_seen && !group->call) {
        if (group->macro_name) cursor->wrapped_name = group->index + 1;
        if (group->declared_name) cursor->prototype_name = group->index + 1;
    }
    if (group->wrapped && !group->words && !group->operator_seen) cursor->wrapper = group->index + 1;
    WordList *entry = &lists->items[group->index];
    if (!groups->count && !cursor->line.directive) list_type_arguments(&cursor->list_type, group, !cursor->braces);
    if (groups->count) record_operand_group(&groups->items[groups->count - 1], group, entry);
    if (!groups->count && is_statement_group(group, cursor)) {
        entry->kind = WORD_LIST_STATEMENTS;
    } else if (group->grouped_expression && group->operator_seen && group->adjacent_groups && group->ends_in_group) {
        entry->kind = WORD_LIST_EXPRESSION;
    } else if (is_header_word_group(group)) {
        entry->kind = WORD_LIST_HEADER;
        return group->index + 1;
    }
    return 0;
}

static void list_type_arguments(ListTypeCall *call, const WordGroup *group, bool file_scope) {
    if (call->state == LIST_TYPE_SIZE) return;
    bool list = call->state == LIST_TYPE_NAME && group->listed && group->several && group->started;
    call->state = list ? LIST_TYPE_CALL : LIST_TYPE_NONE;
    call->list = group->index;
    call->certain |= file_scope || group->empty_first;
    call->adjacent = true;
}

static void list_type_word(ListTypeCall *call, unsigned categories, bool declarable) {
    if (call->state == LIST_TYPE_SIZE) return;
    bool prefix = categories & WORD_OBJECT_PREFIX && !(categories & WORD_TYPE);
    // A storage class also starts a declaration below a macro call without `;`.
    if (prefix && (call->state == LIST_TYPE_START || !(categories & WORD_TYPE_QUALIFIER))) {
        *call = (ListTypeCall){.state = LIST_TYPE_START, .list = call->list, .certain = true};
        return;
    }
    if (categories & WORD_KEYWORD) call->state = LIST_TYPE_NONE;
    else if (call->state == LIST_TYPE_START) call->state = LIST_TYPE_NAME;
    else if (call->state != LIST_TYPE_CALL) call->state = LIST_TYPE_NONE;
    else if (declarable) call->state = LIST_TYPE_DECLARED;
    // The call can be an item of its own, as `RB_GENERATE(a, b)` above `RB_HEAD(c, d) e;`.
    else call->state = call->certain ? LIST_TYPE_NAME : LIST_TYPE_NONE;
}

// Returns whether the token shows that the call is a type.
static bool list_type_punctuation(ListTypeCall *call, int32_t c) {
    bool declared = call->state == LIST_TYPE_DECLARED && (c == ';' || c == ',' || ((call->certain || call->adjacent) && c == '='));
    if (c == ';' || c == '{' || c == '}') *call = (ListTypeCall){.state = LIST_TYPE_START, .list = call->list};
    else if (call->state == LIST_TYPE_SIZE) call->state = c == ']' ? LIST_TYPE_DECLARED : LIST_TYPE_SIZE;
    else if (c == '[' && call->state == LIST_TYPE_DECLARED) {
        call->state = LIST_TYPE_SIZE;
        call->adjacent = false;
    }
    else if (!(c == '(' && call->state == LIST_TYPE_NAME) && !(c == '*' && call->state == LIST_TYPE_CALL)) call->state = LIST_TYPE_NONE;
    return declared;
}

static bool is_statement_group(const WordGroup *group, const WordCursor *cursor) {
    if (!cursor->braces || !cursor->after_semicolon || cursor->line.group != MACRO_PHASE_CALL) return false;
    return group->call && !group->keyword && !group->adjacent_names && !group->pointer;
}

static bool is_header_word_group(const WordGroup *group) {
    if (!group->valid || group->words < (group->call ? 2u : 3u)) return false;
    if (group->keyword) return group->identifiers >= 3;
    return !group->pointer || group->adjacent_names;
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
        if (directive_newline(c)) {
            cursor->pending = 0;
            if (cursor->list_type.state == LIST_TYPE_CALL) cursor->list_type.adjacent = false;
        }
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
