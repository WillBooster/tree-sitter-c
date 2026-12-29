#ifndef TREE_SITTER_C_SPECIFIER_ANNOTATION_H_
#define TREE_SITTER_C_SPECIFIER_ANNOTATION_H_

#include "markedPointer.h"

typedef enum {
    SPECIFIER_NONE,
    SPECIFIER_KNOWN,  // After a known annotation.
    SPECIFIER_DIRECTION,
    SPECIFIER_SAL,    // After SAL annotations, which count when `name(` follows them.
    SPECIFIER_ARGUMENTS,
    SPECIFIER_SAL_NAME,      // After the name that follows SAL annotations.
    SPECIFIER_LEADING_NAME,  // After the name that follows a known annotation, without a type before them.
    SPECIFIER_FIRST_NAME,    // After a lower-case name without a type before it.
    SPECIFIER_SECOND_NAME,   // After a name that follows it and can be the type.
} SpecifierState;

// The last token in the arguments of an annotation.
typedef enum {
    SPECIFIER_ARGUMENT_OTHER,
    SPECIFIER_ARGUMENT_OPEN,   // The parenthesis that opens them.
    SPECIFIER_ARGUMENT_CLOSE,  // The parenthesis that closes a nested group.
    SPECIFIER_ARGUMENT_NAME,
    SPECIFIER_ARGUMENT_STAR,  // A name and one or more `*`.
} SpecifierArgument;

// Positions of the annotations among the specifiers of a declaration, as in `DWORD WINAPI f(void)`,
// `__maybe_unused const int *p` and `VOID _Acquires_lock_(x) f(void)`.
typedef struct {
    AnnotationRun run;
    SpecifierState state, annotation;  // The latter is the state that the end of the arguments restores.
    uint32_t depth;
    // Whether a type, a built-in type and an annotation with arguments precede, and whether a parameter starts whose
    // annotations can have marks.
    bool typed, builtin, call, parameter;
    bool definition;  // Whether `typedef` precedes.
    bool layout;      // Whether an annotation after `struct`, `union` or `enum` can precede `{`, as in `struct __packed { ... }`.
    bool tagged;      // Whether one of these keywords precedes the annotations and the name after them.
    bool unnamed;     // Whether at most one name follows the parenthesis of a cast, as in `(u64 __force)value`.
    SpecifierArgument argument;
    // Whether the grammar misreads an annotation of a parameter without a mark: one whose arguments start with an
    // operator, as in `_In_range_(==, size)`, or one that follows arguments, as in `_In_reads_(n) _Post_z_ LPWSTR s`.
    // A single one with other arguments stays a call, which also occurs in the arguments of macros.
    bool misread;
    bool wrapped;  // Whether the last annotation is one such as `_cleanup_free_`.
    bool names;  // Whether the last arguments are only names, as the parameters in `int __exit(status) int status; { }`.
    // One more than the known annotations since a `}`. Two of them follow the members of a type, as in
    // `struct { int a; } __packed __aligned(4);`, while a single one can be a call after a block.
    uint32_t closing;
} SpecifierAnnotations;

static bool specifier_annotation(const char *word);
static bool sal_annotation(const char *word);
static bool wrapped_annotation(const char *word);
static bool parameter_direction(SpecifierAnnotations *specifiers, uint32_t position, const char *word, unsigned categories);
static bool platform_type_name(const char *word);
static bool specifier_annotation_continued(SpecifierAnnotations *specifiers, const char *word, unsigned categories);
static bool specifier_annotation_first(SpecifierAnnotations *specifiers, const char *word, unsigned categories);
static bool lower_case_name(const char *word, unsigned categories);
static bool standard_type_name(const char *word);
static bool specifier_annotation_pending(const SpecifierAnnotations *specifiers);
static bool specifier_annotation_layout(const char *word);
static bool specifier_annotation_attribute(const char *word);
static void specifier_annotation_argument(SpecifierAnnotations *specifiers, unsigned categories);
static void specifier_annotation_parameters(SpecifierAnnotations *specifiers);
static void specifier_annotation_parameter_type(SpecifierAnnotations *specifiers);
static void specifier_annotation_specifier(SpecifierAnnotations *specifiers, const char *word, unsigned categories);
static void specifier_annotation_settle(SpecifierAnnotations *specifiers);
static void specifier_annotation_close(SpecifierAnnotations *specifiers, SpecifierArgument last);
static void specifier_annotation_end(SpecifierAnnotations *specifiers, int32_t c);
static bool specifier_annotation_confirmed_at(const SpecifierAnnotations *specifiers, int32_t c);

// code-gauge-allow functionCognitiveComplexity -- Each kind of name before the declared one is a condition of its own.
// code-gauge-allow functionNcss -- Each kind of name before the declared one is a condition of its own.
static void specifier_annotation_name(SpecifierAnnotations *specifiers, uint32_t position, const char *word, unsigned categories) {
    if (specifier_annotation_continued(specifiers, word, categories)) return;
    if (parameter_direction(specifiers, position, word, categories)) return;
    if (specifier_annotation_first(specifiers, word, categories)) return;
    bool known = specifier_annotation(word), sal = sal_annotation(word);
    if (specifiers->state == SPECIFIER_SAL && (known || sal || !categories)) {
        if (known || sal) annotation_run_add(&specifiers->run, position, true);
        else specifiers->state = SPECIFIER_SAL_NAME;
        specifiers->misread |= (known || sal) && specifiers->call;
        return;
    }
    specifier_annotation_parameter_type(specifiers);
    // No keyword is a tag, so `_type_` is the tag in `struct _type_ const *p`.
    if (categories && specifiers->tagged && specifiers->state == SPECIFIER_KNOWN && !specifiers->call) {
        annotation_run_drop(&specifiers->run);
        specifiers->state = SPECIFIER_NONE;
        specifiers->typed = true;
    }
    bool leading = specifiers->state == SPECIFIER_KNOWN && !specifiers->typed && !known && !categories;
    // The grammar takes an unmarked macro before `typedef`, as in `__packed typedef struct { int a; } s;`.
    bool definition = strcmp(word, "typedef") == 0 || strcmp(word, "__extension__") == 0;
    if (definition) annotation_run_drop(&specifiers->run);
    else if (specifier_annotation_pending(specifiers) && categories && specifiers->names) specifier_annotation_parameters(specifiers);
    else if (!leading && !(specifiers->state == SPECIFIER_KNOWN && known)) specifier_annotation_settle(specifiers);
    specifiers->closing = known && specifiers->closing ? specifiers->closing + 1 : 0;
    if (known || (sal && (specifiers->typed || specifiers->parameter))) {
        annotation_run_add(&specifiers->run, position, true);
        specifiers->state = known ? SPECIFIER_KNOWN : SPECIFIER_SAL;
        specifiers->wrapped = wrapped_annotation(word) && !marker_annotation(word);
        specifiers->layout |= specifiers->tagged && specifier_annotation_layout(word);
        return;
    }
    bool first = !specifiers->typed && !specifiers->tagged && !leading && lower_case_name(word, categories) && !standard_type_name(word);
    specifier_annotation_specifier(specifiers, word, categories);
    if (leading) specifiers->state = SPECIFIER_LEADING_NAME;
    if (first) {
        annotation_run_add(&specifiers->run, position, true);
        specifiers->state = SPECIFIER_FIRST_NAME;
    }
}

static bool lower_case_name(const char *word, unsigned categories) {
    return !categories && *word >= 'a' && *word <= 'z';
}

// The first name in `word_t near *p` is the type.
static bool standard_type_name(const char *word) {
    size_t length = strlen(word);
    return length > 2 && !strcmp(word + length - 2, "_t");
}

// The first name in `g_autofree char *s` and `g_autofree gchar *s` annotates the type after it.
static bool specifier_annotation_first(SpecifierAnnotations *specifiers, const char *word, unsigned categories) {
    if (specifiers->state != SPECIFIER_FIRST_NAME && specifiers->state != SPECIFIER_SECOND_NAME) return false;
    bool type = categories & (WORD_TYPE | WORD_TAGGED_TYPE);
    // `g_autofree const char *s`
    if (specifiers->state == SPECIFIER_FIRST_NAME && !type && categories & WORD_TYPE_QUALIFIER) return true;
    if (specifiers->state == SPECIFIER_FIRST_NAME && !categories && !specifier_annotation(word) && !sal_annotation(word) && !memory_space(word)) {
        specifiers->state = SPECIFIER_SECOND_NAME;
        return true;
    }
    if (specifiers->state == SPECIFIER_FIRST_NAME && type) annotation_run_confirm(&specifiers->run);
    annotation_run_drop(&specifiers->run);
    specifiers->state = SPECIFIER_NONE;
    return false;
}

static bool parameter_direction(SpecifierAnnotations *specifiers, uint32_t position, const char *word, unsigned categories) {
    if (!specifiers->parameter) return false;
    if ((specifiers->state == SPECIFIER_SAL || specifiers->state == SPECIFIER_DIRECTION) && platform_type_name(word)) {
        annotation_run_confirm(&specifiers->run);
        return false;
    }
    if (specifiers->state != SPECIFIER_NONE && specifiers->state != SPECIFIER_DIRECTION) return false;
    bool qualifier = specifiers->state == SPECIFIER_DIRECTION && !strcmp(word, "CONST");
    if (qualifier || !strcmp(word, "IN") || !strcmp(word, "OUT") || !strcmp(word, "OPTIONAL")) {
        annotation_run_add(&specifiers->run, position, true);
        specifiers->state = SPECIFIER_DIRECTION;
        return true;
    }
    if (specifiers->state == SPECIFIER_DIRECTION && (categories & WORD_TYPE_QUALIFIER)) return true;
    if (categories & (WORD_TYPE | WORD_TAGGED_TYPE)) annotation_run_confirm(&specifiers->run);
    return false;
}

// Uppercase alone does not distinguish a cast from arithmetic on an object-like macro.
static bool platform_type_name(const char *word) {
    static const char *const types[] = {
        "BOOLEAN", "BYTE", "CHAR", "DWORD", "HANDLE", "HGLOBAL", "INT", "INT16", "INT32", "INT64", "INT8",
        "LONG", "LONGLONG", "LONG_PTR", "PBYTE", "PUCHAR", "PULONG", "PUSHORT", "PVOID", "PWCHAR",
        "S16", "S32", "S64", "S8", "SHORT", "TCHAR", "U16", "U32", "U64", "U8", "UCHAR", "UINT", "UINT16",
        "UINT32", "UINT64", "UINT8", "ULONG", "ULONGLONG", "ULONG_PTR", "USHORT", "WCHAR", "WORD"
    };
    if (word[0] == 'L' && word[1] == 'P') word++;  // LPBYTE and PBYTE name the same pointer type.
    return function_macro_word_in(word, types, sizeof(types) / sizeof(*types));
}

static void specifier_annotation_specifier(SpecifierAnnotations *specifiers, const char *word, unsigned categories) {
    if (specifiers->typed && !categories) specifiers->unnamed = false;
    specifiers->definition |= strcmp(word, "typedef") == 0;
    specifiers->tagged &= specifiers->state == SPECIFIER_KNOWN;
    if (categories & WORD_TAGGED_TYPE) {
        specifiers->tagged = true;
        specifiers->call = specifiers->layout = false;
    }
    specifiers->state = SPECIFIER_NONE;
    specifiers->parameter = false;
    specifiers->builtin |= categories & WORD_TYPE && !(categories & WORD_TAGGED_TYPE);
    specifiers->typed |= specifiers->builtin || (!categories && !sal_annotation(word));
}

// Whether the word belongs to the arguments of an annotation, or is an attribute between a pending annotation and the declared name.
static bool specifier_annotation_continued(SpecifierAnnotations *specifiers, const char *word, unsigned categories) {
    if (specifiers->state == SPECIFIER_ARGUMENTS) {
        specifier_annotation_argument(specifiers, categories);
        return true;
    }
    return specifiers->state == SPECIFIER_KNOWN && specifier_annotation_attribute(word);
}

// `int __free(node_t *n) __attribute__((cold));` declares `__free`, so a declared name has to follow the arguments.
static bool specifier_annotation_pending(const SpecifierAnnotations *specifiers) {
    return specifiers->state == SPECIFIER_KNOWN && specifiers->typed && specifiers->call;
}

// Before `{`, only these names annotate without arguments. `struct __cleanup { ... }` declares a tag.
static bool specifier_annotation_layout(const char *word) {
    static const char *const annotations[] = {
        "____cacheline_aligned", "____cacheline_aligned_in_smp", "____cacheline_internodealigned_in_smp",
        "__cacheline_aligned", "__cacheline_aligned_in_smp", "__packed", "__randomize_layout", "_packed_",
    };
    return function_macro_word_in(word, annotations, sizeof annotations / sizeof *annotations);
}

static bool specifier_annotation_attribute(const char *word) {
    return strcmp(word, "__attribute__") == 0 || strcmp(word, "__attribute") == 0;
}

// A word after the SAL annotations of a parameter, or after the name that follows them, shows that a type follows them.
static void specifier_annotation_parameter_type(SpecifierAnnotations *specifiers) {
    if (!specifiers->parameter || !specifiers->misread) return;
    if (specifiers->state != SPECIFIER_SAL && specifiers->state != SPECIFIER_SAL_NAME) return;
    annotation_run_confirm(&specifiers->run);
    specifiers->typed = true;
}

static void specifier_annotation_settle(SpecifierAnnotations *specifiers) {
    // The grammar accepts any macro after a built-in type, so only arguments need a mark there, and none in a `typedef`.
    bool confirms = specifiers->state == SPECIFIER_KNOWN && ((specifiers->call && !specifiers->definition) || !specifiers->builtin);
    if (confirms || specifiers->state == SPECIFIER_LEADING_NAME) annotation_run_confirm(&specifiers->run);
    annotation_run_drop(&specifiers->run);
}

// `void __exit(int)` declares a function: its parentheses hold a type or two adjacent names, unlike those of an annotation.
static void specifier_annotation_argument(SpecifierAnnotations *specifiers, unsigned categories) {
    SpecifierArgument last = specifiers->argument;
    specifiers->argument = categories ? SPECIFIER_ARGUMENT_OTHER : SPECIFIER_ARGUMENT_NAME;
    // The grammar cannot read two annotations in a row in the arguments of a marked one, as in
    // `_When_(x, _Out_ _At_(y, z))`, so a mark on any annotation of the parameter would cause an error.
    bool unreadable = last == SPECIFIER_ARGUMENT_NAME || last == SPECIFIER_ARGUMENT_CLOSE;
    if (specifiers->annotation == SPECIFIER_SAL && unreadable) specifiers->parameter = false;
    if (specifiers->annotation != SPECIFIER_KNOWN || specifiers->depth > 1) return;
    bool adjacent = last == SPECIFIER_ARGUMENT_NAME ||
        (specifiers->typed && last == SPECIFIER_ARGUMENT_STAR);
    if (adjacent || categories & (WORD_TAGGED_TYPE | WORD_TYPE | WORD_TYPE_QUALIFIER)) specifier_annotation_parameters(specifiers);
}

// The last annotation is the declared name, so those before it count.
static void specifier_annotation_parameters(SpecifierAnnotations *specifiers) {
    if (annotation_run_open(&specifiers->run)) specifiers->run.count--;
    annotation_run_confirm(&specifiers->run);
    specifiers->state = SPECIFIER_NONE;
}

// code-gauge-allow functionCognitiveComplexity -- Each condition on the arguments is one of its own.
static void specifier_annotation_punctuation(SpecifierAnnotations *specifiers, int32_t c) {
    SpecifierArgument argument = specifiers->argument;
    if (c != '!' || argument != SPECIFIER_ARGUMENT_OPEN) {  // `(!=` starts with an operator, unlike `(!x`.
        bool star = c == '*' && argument >= SPECIFIER_ARGUMENT_NAME;
        specifiers->argument = star ? SPECIFIER_ARGUMENT_STAR : c == ')' ? SPECIFIER_ARGUMENT_CLOSE : SPECIFIER_ARGUMENT_OTHER;
    }
    bool takes_arguments = specifiers->state == SPECIFIER_SAL || specifiers->state == SPECIFIER_KNOWN;
    if (takes_arguments && c == '(') {
        specifiers->annotation = specifiers->state;
        specifiers->state = SPECIFIER_ARGUMENTS;
        specifiers->depth = 1;
        specifiers->argument = SPECIFIER_ARGUMENT_OPEN;
        specifiers->names = true;
    } else if (specifiers->state == SPECIFIER_ARGUMENTS && c != ';' && c != '{') {
        specifiers->misread |= argument == SPECIFIER_ARGUMENT_OPEN && (c == '*' || c == '=' || c == '<' || c == '>');
        specifiers->names &= c == ',' || c == ')';
        if (c == '(') specifiers->depth++;
        if (c == ')' && !--specifiers->depth) specifier_annotation_close(specifiers, argument);
    } else {
        specifier_annotation_end(specifiers, c);
    }
}

static void specifier_annotation_close(SpecifierAnnotations *specifiers, SpecifierArgument last) {
    specifiers->state = specifiers->annotation;
    specifiers->call = true;
    // As in `void __cleanup() __THROW;` and `int __free(node_t *) __THROW;`.
    bool unnamed = last == SPECIFIER_ARGUMENT_OPEN || last == SPECIFIER_ARGUMENT_STAR;
    if (unnamed && specifier_annotation_pending(specifiers)) specifier_annotation_parameters(specifiers);
}

static void specifier_annotation_end(SpecifierAnnotations *specifiers, int32_t c) {
    if (specifier_annotation_confirmed_at(specifiers, c)) annotation_run_confirm(&specifiers->run);
    annotation_run_drop(&specifiers->run);
    specifiers->state = SPECIFIER_NONE;
    specifiers->unnamed = c == '(' && !specifiers->typed;  // `f(bool __unused)` names its parameter.
    specifiers->typed = specifiers->builtin = specifiers->call = specifiers->misread = specifiers->tagged = false;
    specifiers->definition &= c != ';' && c != '{';
    specifiers->parameter = c == '(' || c == ',';
    specifiers->closing = c == '}';
}

// code-gauge-allow functionCognitiveComplexity -- Each state has its own characters that confirm the run.
static bool specifier_annotation_confirmed_at(const SpecifierAnnotations *specifiers, int32_t c) {
    switch (specifiers->state) {
        case SPECIFIER_SAL_NAME:
            return c == '(' || (c == '*' && specifiers->parameter && specifiers->misread);
        case SPECIFIER_SECOND_NAME:
            return c == '*';
        case SPECIFIER_LEADING_NAME:
            // `struct __private data;` declares `data`.
            if (specifiers->tagged && !specifiers->call && !specifiers->layout && c != '{' && c != '*') return false;
            // The macro gives the type in `_alias_(run) main;`.
            if (specifiers->wrapped && specifiers->call) return c == '*' || c == '{';
            // `__used ALIAS(f, g);` has no type, so the annotation takes its place. `(WINAPI F)` in
            // `typedef VOID (WINAPI F)(VOID *p);` holds a declared name instead of a type.
            return c != '(' && !(c == ')' && specifiers->definition);
        case SPECIFIER_KNOWN:
            if (specifiers->tagged && c == '{') return specifiers->call || specifiers->layout;
            if (specifiers->closing > 2 && (c == ';' || c == '*')) return true;
            if (!specifiers->typed || specifiers->definition) return false;
            return (c == ')' && specifiers->unnamed) || (c == '*' && specifiers->call);
        default:
            return false;
    }
}

// Names that can annotate the specifiers. Some of them also precede the `*` of a pointer or follow the declared name.
static bool specifier_annotation(const char *word) {
    static const char *const annotations[] = {
        "ATTRIBUTE_PACKED", "CURL_STDCALL", "GLAPIENTRY", "JNICALL", "NTAPI", "SDLCALL", "STDAPICALLTYPE", "STDMETHODCALLTYPE",
        "WINAPIV", "WSAAPI", "XMLCALL", "ZCALLBACK", "ZEXPORT", "ZEXPORTVA", "ZLIB_INTERNAL", "__init_memblock",
        "__printf", "__scanf", "noinstr", "z_const",
    };
    if (wrapped_annotation(word)) return true;
    // A bare `UNUSED` is also an ordinary row of a macro table.
    return (marker_annotation(word) && strcmp(word, "UNUSED") != 0) || function_macro_word_in(word, annotations, sizeof annotations / sizeof *annotations);
}

// systemd writes its annotations as in `_cleanup_free_`.
static bool wrapped_annotation(const char *word) {
    return word[0] == '_' && word[1] >= 'a' && word[1] <= 'z' && word[strlen(word) - 1] == '_';
}

// Annotations of Microsoft's source-code annotation language, such as `_Success_`.
static bool sal_annotation(const char *word) {
    return word[0] == '_' && word[1] >= 'A' && word[1] <= 'Z' && word[strlen(word) - 1] == '_';
}

#endif
