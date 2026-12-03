// code-gauge-allow-file fileNcss -- Conditional activity, replacement classification and the name index share one directive pass.
#ifndef TREE_SITTER_C_PARAMETER_ANNOTATIONS_H_
#define TREE_SITTER_C_PARAMETER_ANNOTATIONS_H_

#include "directiveBuffer.h"

typedef enum { MACRO_OTHER, MACRO_ANNOTATION, MACRO_TYPE_WORD, MACRO_BIT_INT, MACRO_EMPTY, MACRO_ANNOTATION_CALL } MacroRole;

typedef struct {
    uint32_t start;
    MacroRole role;
} MacroDefinition;

enum { ANNOTATION_OBJECT_NAMES = 1, ANNOTATION_CALL_NAMES = 2 };

typedef struct {
    uint32_t child, next, current, count, capacity;
    uint8_t character, name_kinds;
    MacroDefinition *definitions;
} AnnotationName;

typedef enum { ANNOTATION_NEVER, ANNOTATION_MAYBE, ANNOTATION_ALWAYS } AnnotationActivity;

typedef struct {
    AnnotationActivity current, remaining;
} AnnotationBranch;

typedef struct {
    AnnotationName *names;
    uint32_t count, capacity;
    uint8_t escaped_name_kinds;
    bool boolean_override[2];
    AnnotationBranch *branches;
    uint32_t depth, branch_capacity;
} ParameterAnnotations;

static uint32_t annotation_edge(ParameterAnnotations *index, uint32_t parent, int32_t c, bool create) {
    uint32_t child = index->names[parent].child;
    while (child && index->names[child].character != c) child = index->names[child].next;
    if (child || !create) return child;
    if (!directive_grow_items((void **)&index->names, index->count, &index->capacity, sizeof(*index->names))) return 0;
    child = index->count++;
    index->names[child] = (AnnotationName){.character = (uint8_t)c, .next = index->names[parent].child};
    index->names[parent].child = child;
    return child;
}

static uint32_t annotation_child(ParameterAnnotations *index, uint32_t parent, int32_t c, bool create) {
    if (c < 128) return annotation_edge(index, parent, c, create);
    parent = annotation_edge(index, parent, 128 | ((uint32_t)c >> 14), create);
    if (parent) parent = annotation_edge(index, parent, 128 | ((c >> 7) & 127), create);
    return parent ? annotation_edge(index, parent, c & 127, create) : 0;
}

static void annotation_release(ParameterAnnotations *index) {
    for (uint32_t i = 0; i < index->count; i++) free(index->names[i].definitions);
    free(index->names);
    free(index->branches);
    *index = (ParameterAnnotations){0};
}

static bool annotation_directive(const char *word) {
    return strcmp(word, "define") == 0 || strcmp(word, "undef") == 0;
}

static bool directive_comment(DirectiveInput *input, bool *line);

static void annotation_spaces(DirectiveInput *input) {
    for (;;) {
        while (directive_horizontal(directive_peek(input))) directive_next(input);
        DirectiveInput comment = *input;
        if (directive_next(&comment) != '/' || directive_peek(&comment) != '*') return;
        bool single;
        if (!directive_comment(&comment, &single)) return;
        *input = comment;
    }
}

static bool annotation_opening(const char *word) {
    return strcmp(word, "if") == 0 || strcmp(word, "ifdef") == 0 || strcmp(word, "ifndef") == 0;
}

static bool annotation_alternative(const char *word) {
    return strcmp(word, "elif") == 0 || strcmp(word, "elifdef") == 0 ||
           strcmp(word, "elifndef") == 0 || strcmp(word, "else") == 0;
}

static bool annotation_needs_operand(const char *word) {
    return annotation_directive(word) || annotation_opening(word) || annotation_alternative(word) || strcmp(word, "endif") == 0;
}

static int annotation_digit(int32_t c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    return 16;
}

static bool annotation_integer_suffix(DirectiveInput *input) {
    char suffix[4] = {0};
    unsigned length = 0;
    while (preproc_word(directive_peek(input), true)) {
        if (length == sizeof suffix - 1) return false;
        int32_t c = directive_next(input);
        if (c > 127) return false;
        suffix[length++] = (char)c;
    }
    char *part = suffix;
    if (*part == 'u' || *part == 'U') part++;
    else if (length && (suffix[length - 1] == 'u' || suffix[length - 1] == 'U')) suffix[length - 1] = 0;
    return !*part || strcmp(part, "L") == 0 || strcmp(part, "l") == 0 ||
           strcmp(part, "LL") == 0 || strcmp(part, "ll") == 0 || strcmp(part, "wb") == 0 || strcmp(part, "WB") == 0;
}

static int annotation_base(DirectiveInput *input) {
    if (directive_peek(input) != '0') return 10;
    directive_next(input);
    int32_t prefix = directive_peek(input);
    if (prefix != 'b' && prefix != 'B' && prefix != 'x' && prefix != 'X') return 8;
    directive_next(input);
    return prefix == 'b' || prefix == 'B' ? 2 : 16;
}

static AnnotationActivity annotation_integer(DirectiveInput *input) {
    int32_t first = directive_peek(input);
    if (first < '0' || first > '9') return ANNOTATION_MAYBE;
    int base = annotation_base(input);
    bool digits = base == 8, nonzero = false;
    while (annotation_digit(directive_peek(input)) < base || (digits && directive_peek(input) == '\'')) {
        int32_t c = directive_next(input);
        if (c == '\'') {
            if (annotation_digit(directive_peek(input)) >= base) return ANNOTATION_MAYBE;
        } else {
            digits = true;
            nonzero |= c != '0';
        }
    }
    if (!digits || !annotation_integer_suffix(input)) return ANNOTATION_MAYBE;
    return nonzero ? ANNOTATION_ALWAYS : ANNOTATION_NEVER;
}

static bool annotation_word(DirectiveInput *input, char *word, size_t capacity) {
    size_t length = 0;
    while (preproc_word(directive_peek(input), true)) {
        int32_t c = directive_next(input);
        if (c > 127 || length + 1 == capacity) return false;
        word[length++] = (char)c;
    }
    word[length] = 0;
    return length != 0;
}

static int annotation_boolean(DirectiveInput *input) {
    if (directive_peek(input) != 't' && directive_peek(input) != 'f') return -1;
    char word[6];
    if (!annotation_word(input, word, sizeof word)) return -1;
    if (!strcmp(word, "true")) return 1;
    if (!strcmp(word, "false")) return 0;
    return -1;
}

static AnnotationActivity annotation_constant(const ParameterAnnotations *index, DirectiveInput input) {
    uint32_t parentheses = 0;
    annotation_spaces(&input);
    while (directive_peek(&input) == '(') {
        directive_next(&input);
        annotation_spaces(&input);
        parentheses++;
    }
    AnnotationActivity value;
    if (directive_peek(&input) == 't' || directive_peek(&input) == 'f') {
        int boolean = annotation_boolean(&input);
        if (boolean < 0 || index->boolean_override[boolean]) return ANNOTATION_MAYBE;
        value = boolean ? ANNOTATION_ALWAYS : ANNOTATION_NEVER;
    } else value = annotation_integer(&input);
    annotation_spaces(&input);
    while (parentheses && directive_peek(&input) == ')') {
        directive_next(&input);
        annotation_spaces(&input);
        parentheses--;
    }
    int32_t c = directive_next(&input);
    if (parentheses || (c >= 0 && c != '\n' && !(c == '/' && directive_peek(&input) == '/'))) return ANNOTATION_MAYBE;
    return value;
}

static AnnotationActivity annotation_activity(const ParameterAnnotations *index) {
    return index->depth ? index->branches[index->depth - 1].current : ANNOTATION_ALWAYS;
}

static void annotation_condition(ParameterAnnotations *index, DirectiveInput input, const char *word) {
    if (annotation_opening(word)) {
        AnnotationActivity enclosing = annotation_activity(index);
        if (!directive_grow_items((void **)&index->branches, index->depth, &index->branch_capacity, sizeof(*index->branches))) {
            input.buffer->failed = true;
            return;
        }
        index->branches[index->depth++].remaining = enclosing;
    } else if (!index->depth) return;
    else if (strcmp(word, "endif") == 0) { index->depth--; return; }
    else if (!annotation_alternative(word)) return;
    AnnotationBranch *branch = &index->branches[index->depth - 1];
    AnnotationActivity value = ANNOTATION_MAYBE;
    if (strcmp(word, "else") == 0) value = ANNOTATION_ALWAYS;
    else if (strcmp(word, "if") == 0 || strcmp(word, "elif") == 0) value = annotation_constant(index, input);
    branch->current = value < branch->remaining ? value : branch->remaining;
    AnnotationActivity complement = (AnnotationActivity)(ANNOTATION_ALWAYS - value);
    if (complement < branch->remaining) branch->remaining = complement;
}

static bool directive_word_continues(DirectiveInput *input, bool number, bool strict_identifier, bool *in_identifier, int32_t *previous);
static bool directive_quoted(DirectiveInput *input, int32_t quote);

static int32_t annotation_bracket(DirectiveInput *input, int32_t c) {
    if (c == '<' && directive_peek(input) == ':') { directive_next(input); return '['; }
    if (c == ':' && directive_peek(input) == '>') { directive_next(input); return ']'; }
    return c;
}

// code-gauge-allow functionCognitiveComplexity -- Replacement-list quoting, comment boundaries and paired delimiters share a single cursor.
static bool annotation_complete_group(DirectiveInput *input, int32_t open, int32_t close) {
    uint32_t depth = 1;
    while (depth) {
        int32_t c = directive_next(input);
        if (c < 0 || c == '\n') return false;
        if (open == '[') c = annotation_bracket(input, c);
        if (preproc_word(c, false) || (c >= '0' && c <= '9')) {
            bool identifier = true, number = c >= '0' && c <= '9';
            while (directive_word_continues(input, number, true, &identifier, &c)) {}
        } else if (c == open) depth++;
        else if (c == close) depth--;
        else if (c == '"' || c == '\'') {
            if (directive_quoted(input, c)) return false;
        } else if (c == '/' && directive_peek(input) == '*') {
            bool line;
            if (!directive_comment(input, &line)) return false;
        } else if (c == '/' && directive_peek(input) == '/') return false;
    }
    return true;
}

static bool annotation_group(DirectiveInput *input, int32_t c) {
    if (annotation_bracket(input, c) == '[') {
        annotation_spaces(input);
        DirectiveInput second = *input;
        return annotation_bracket(&second, directive_next(&second)) == '[' && annotation_complete_group(input, '[', ']');
    }
    if (c != '_') return false;
    char word[16] = "_";
    unsigned length = 1;
    while (length < sizeof(word) - 1 && preproc_word(directive_peek(input), true)) {
        int32_t ch = directive_next(input);
        if (ch > 127) return false;
        word[length++] = (char)ch;
    }
    annotation_spaces(input);
    if (directive_next(input) != '(') return false;
    if (strcmp(word, "__declspec") != 0) {
        if (strcmp(word, "__attribute__") != 0 && strcmp(word, "__attribute") != 0) return false;
        annotation_spaces(input);
        if (directive_peek(input) != '(') return false;
    }
    return annotation_complete_group(input, '(', ')');
}

static MacroRole annotation_replacement(DirectiveInput input) {
    MacroRole role = MACRO_EMPTY;
    for (;;) {
        annotation_spaces(&input);
        int32_t c = directive_next(&input);
        if (c < 0 || c == '\n') return role;
        if (c == '/') return directive_peek(&input) == '/' ? role : MACRO_OTHER;
        if (!annotation_group(&input, c)) return MACRO_OTHER;
        role = MACRO_ANNOTATION;
    }
}

static bool directive_ucn_value(DirectiveInput *input, bool continuation, int32_t *value);

static bool annotation_character(DirectiveInput *input, bool continuation, int32_t *value) {
    int32_t c = directive_peek(input);
    if (preproc_word(c, continuation)) {
        *value = directive_next(input);
        return true;
    }
    if (c != '\\') return false;
    DirectiveInput probe = *input;
    directive_next(&probe);
    if (!directive_ucn_value(&probe, continuation, value)) return false;
    *input = probe;
    return true;
}

static bool annotation_type_word(const char *word, MacroRole *role, bool *sized);

static MacroRole annotation_object_definition(DirectiveInput input);

static MacroRole annotation_definition(DirectiveInput input) {
    if (directive_peek(&input) != '(') return annotation_object_definition(input);
    directive_next(&input);
    if (!annotation_complete_group(&input, '(', ')')) return MACRO_OTHER;
    return annotation_replacement(input) != MACRO_OTHER ? MACRO_ANNOTATION_CALL : MACRO_OTHER;
}

static MacroRole annotation_object_definition(DirectiveInput input) {
    MacroRole role = annotation_replacement(input);
    if (role != MACRO_OTHER) return role;
    bool sized = true;
    for (;;) {
        annotation_spaces(&input);
        int32_t c = directive_peek(&input);
        if (c < 0 || c == '\n') return role;
        if (c == '/') {
            directive_next(&input);
            return directive_peek(&input) == '/' ? role : MACRO_OTHER;
        }
        DirectiveInput attr = input;
        if (annotation_group(&attr, directive_next(&attr))) {
            input = attr;
            continue;
        }
        char word[FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1];
        if (!annotation_word(&input, word, sizeof word) || !annotation_type_word(word, &role, &sized)) return MACRO_OTHER;
    }
}

/** Returns false when `word` cannot continue a replacement made only of type specifiers and qualifiers. */
static bool annotation_type_word(const char *word, MacroRole *role, bool *sized) {
    static const char *const qualifiers[] = {"_Atomic", "const", "restrict", "volatile"};
    static const char *const sizes[] = {"_Complex", "_Imaginary", "__complex__", "char", "double", "int", "long", "short", "signed", "unsigned"};
    if (function_macro_word_in(word, qualifiers, sizeof qualifiers / sizeof *qualifiers)) return true;
    if (*sized && strcmp(word, "_BitInt") == 0) {
        *role = MACRO_BIT_INT;
        *sized = false;
        return true;
    }
    *sized &= function_macro_word_in(word, sizes, sizeof sizes / sizeof *sizes);
    if (*role != MACRO_OTHER && !*sized) return false;
    if (!*sized && !function_macro_word_in(word, function_macro_type_keywords,
        sizeof(function_macro_type_keywords) / sizeof *function_macro_type_keywords)) return false;
    *role = MACRO_TYPE_WORD;
    return true;
}

static void annotation_record_boolean(ParameterAnnotations *index, DirectiveInput input, bool define, AnnotationActivity activity);
static void annotation_store_name(ParameterAnnotations *index, DirectiveInput name, DirectiveInput *end, MacroRole role);
static void annotation_record_role(AnnotationName *entry, DirectiveInput *input, MacroRole role);

static void annotation_record(ParameterAnnotations *index, DirectiveInput input, bool define) {
    annotation_spaces(&input);
    AnnotationActivity activity = annotation_activity(index);
    if (activity == ANNOTATION_NEVER) return;
    DirectiveInput name = input;
    annotation_record_boolean(index, input, define, activity);
    int32_t value;
    if (!annotation_character(&input, false, &value)) return;
    while (annotation_character(&input, true, &value)) {}
    MacroRole role = define && activity == ANNOTATION_ALWAYS ? annotation_definition(input) : MACRO_OTHER;
    if (!index->count) {
        if (role == MACRO_OTHER || !directive_grow_items((void **)&index->names, 0, &index->capacity, sizeof(*index->names))) return;
        index->names[index->count++] = (AnnotationName){0};
    }
    annotation_store_name(index, name, &input, role);
}

static void annotation_store_name(ParameterAnnotations *index, DirectiveInput name, DirectiveInput *end, MacroRole role) {
    bool active = role != MACRO_OTHER;
    unsigned kind = role == MACRO_ANNOTATION_CALL ? ANNOTATION_CALL_NAMES : active ? ANNOTATION_OBJECT_NAMES : 0;
    index->names[0].name_kinds |= kind;
    uint32_t id = 0;
    int32_t value;
    while (name.byte < end->byte) {
        annotation_character(&name, id != 0, &value);
        bool first = id == 0;
        if (value >= 128) index->escaped_name_kinds |= kind;
        id = annotation_child(index, id, value, active);
        if (!id) return;
        if (first) index->names[id].name_kinds |= kind;
    }
    annotation_record_role(&index->names[id], end, role);
}

// Only an object-like definition shadows a bare C23 Boolean keyword in later conditions.
static void annotation_record_boolean(ParameterAnnotations *index, DirectiveInput input, bool define, AnnotationActivity activity) {
    int boolean = annotation_boolean(&input);
    if (boolean >= 0) index->boolean_override[boolean] = activity != ANNOTATION_ALWAYS || (define && directive_peek(&input) != '(');
}

static void annotation_record_role(AnnotationName *entry, DirectiveInput *input, MacroRole role) {
    MacroRole previous = entry->count ? entry->definitions[entry->count - 1].role : MACRO_OTHER;
    if (role == previous) return;
    if (!directive_grow_items((void **)&entry->definitions, entry->count, &entry->capacity, sizeof(*entry->definitions))) {
        input->buffer->failed = true;
        return;
    }
    entry->definitions[entry->count++] = (MacroDefinition){input->byte, role};
}

static MacroRole annotation_role(AnnotationName *name, uint32_t byte) {
    if (!name->count || byte < name->definitions[0].start) return MACRO_OTHER;
    uint32_t lo = name->current, hi = name->count;
    if (byte < name->definitions[lo].start) { hi = lo; lo = 0; }
    else if (lo + 1 == hi || byte < name->definitions[lo + 1].start) return name->definitions[lo].role;
    while (hi - lo > 1) {
        uint32_t mid = lo + (hi - lo) / 2;
        if (name->definitions[mid].start <= byte) lo = mid;
        else hi = mid;
    }
    name->current = lo;
    return name->definitions[lo].role;
}

static int32_t annotation_escape(TSLexer *lexer, bool continuation) {
    if (!scan_preproc_splices(lexer)) return -1;
    int32_t prefix = lexer->lookahead;
    lexer->advance(lexer, false);
    if (!scan_preproc_splices(lexer)) return -1;
    bool braced = (prefix == 'u' || prefix == 'N') && lexer->lookahead == '{';
    DirectiveUcn ucn;
    if (!directive_ucn_start(&ucn, prefix, braced)) return -1;
    char name[UNICODE_NAME_MAX + 1];
    if (ucn.named) ucn.name = name;
    if (braced) lexer->advance(lexer, false);
    for (bool done = false; !done;) {
        if (!scan_preproc_splices(lexer) || !directive_ucn_feed(&ucn, lexer->lookahead, continuation, &done)) return -1;
        lexer->advance(lexer, false);
    }
    return (int32_t)ucn.value;
}

enum { ANNOTATION_SPLICE = -2 };

static int32_t annotation_scan_character(TSLexer *lexer, bool continuation, bool *escaped, MacroName *name) {
    int32_t c = lexer->lookahead;
    if (!*escaped) lexer->advance(lexer, false);
    if (!*escaped && c != '\\') return c;
    *escaped = false;
    if (scan_preproc_newline(lexer, false)) return ANNOTATION_SPLICE;
    if (name) name->ascii = false;
    return annotation_escape(lexer, continuation);
}

static bool annotation_scan(ParameterAnnotations *index, TSLexer *lexer, bool escaped, MacroName *name, MacroRole *role) {
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t id = 0;
    bool started = false;
    *role = MACRO_OTHER;
    while (escaped || lexer->lookahead == '\\' || preproc_word(lexer->lookahead, started)) {
        int32_t c = annotation_scan_character(lexer, started, &escaped, name);
        if (c == ANNOTATION_SPLICE) continue;
        if (c < 0) return false;
        if (id || !started) id = annotation_child(index, id, c, false);
        if (name) macro_name_append(name, c);
        else {
            if (!id) return false;
            lexer->mark_end(lexer);
        }
        started = true;
    }
    *role = annotation_role(&index->names[id], position.bytes);
    return started;
}

#endif
