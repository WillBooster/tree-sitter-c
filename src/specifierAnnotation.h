#ifndef TREE_SITTER_C_SPECIFIER_ANNOTATION_H_
#define TREE_SITTER_C_SPECIFIER_ANNOTATION_H_

#include "markedPointer.h"

typedef enum {
    SPECIFIER_NONE,
    SPECIFIER_KNOWN,  // After a known annotation, which counts when a word follows it, unlike the one in `int x __read_mostly;`.
    SPECIFIER_SAL,    // After SAL annotations, which count when `name(` follows them. In a parameter, those with arguments count before a type.
    SPECIFIER_ARGUMENTS,
    SPECIFIER_SAL_NAME,      // After the name that follows SAL annotations.
    SPECIFIER_LEADING_NAME,  // After the name that follows a known annotation, without a type before them.
} SpecifierState;

// Positions of the annotations among the specifiers of a declaration, as in `DWORD WINAPI f(void)`,
// `__maybe_unused const int *p` and `VOID _Acquires_lock_(x) f(void)`.
typedef struct {
    AnnotationRun run;
    SpecifierState state, annotation;  // The latter is the state that the end of the arguments restores.
    uint32_t depth;
    // Whether a type, a built-in type and an annotation with arguments precede, and whether a parameter starts.
    bool typed, builtin, call, parameter;
    bool argument;  // Whether the last token is a name in the arguments of an annotation.
} SpecifierAnnotations;

static bool specifier_annotation(const char *word);
static bool sal_annotation(const char *word);
static void specifier_annotation_argument(SpecifierAnnotations *specifiers, unsigned categories);
static void specifier_annotation_parameter_type(SpecifierAnnotations *specifiers);
static void specifier_annotation_settle(SpecifierAnnotations *specifiers);
static void specifier_annotation_end(SpecifierAnnotations *specifiers, int32_t c);

// code-gauge-allow functionCognitiveComplexity -- Each kind of name before the declared one is a condition of its own.
static void specifier_annotation_name(SpecifierAnnotations *specifiers, uint32_t position, const char *word, unsigned categories) {
    if (specifiers->state == SPECIFIER_ARGUMENTS) {
        specifier_annotation_argument(specifiers, categories);
        return;
    }
    bool known = specifier_annotation(word), sal = sal_annotation(word);
    if (specifiers->state == SPECIFIER_SAL && (known || sal || !categories)) {
        if (known || sal) annotation_run_add(&specifiers->run, position, true);
        else specifiers->state = SPECIFIER_SAL_NAME;
        return;
    }
    specifier_annotation_parameter_type(specifiers);
    bool leading = specifiers->state == SPECIFIER_KNOWN && !specifiers->typed && !known && !categories;
    if (!leading) specifier_annotation_settle(specifiers);
    if (known || (sal && (specifiers->typed || specifiers->parameter))) {
        annotation_run_add(&specifiers->run, position, true);
        specifiers->state = known ? SPECIFIER_KNOWN : SPECIFIER_SAL;
        return;
    }
    specifiers->state = leading ? SPECIFIER_LEADING_NAME : SPECIFIER_NONE;
    specifiers->parameter = false;
    specifiers->builtin |= categories & WORD_TYPE && !(categories & WORD_TAGGED_TYPE);
    specifiers->typed |= specifiers->builtin || (!categories && !sal);
}

// A word after the SAL annotations of a parameter, or after the name that follows them, shows that a type follows them.
static void specifier_annotation_parameter_type(SpecifierAnnotations *specifiers) {
    if (!specifiers->parameter || !specifiers->call) return;
    if (specifiers->state != SPECIFIER_SAL && specifiers->state != SPECIFIER_SAL_NAME) return;
    annotation_run_confirm(&specifiers->run);
    specifiers->typed = true;
}

static void specifier_annotation_settle(SpecifierAnnotations *specifiers) {
    // The grammar accepts any macro after a built-in type, so only arguments need a mark there.
    bool confirms = specifiers->state == SPECIFIER_KNOWN && (specifiers->call || !specifiers->builtin);
    if (confirms || specifiers->state == SPECIFIER_LEADING_NAME) annotation_run_confirm(&specifiers->run);
    annotation_run_drop(&specifiers->run);
}

// `void __exit(int)` declares a function: its parentheses hold a type or two adjacent names, unlike those of an annotation.
static void specifier_annotation_argument(SpecifierAnnotations *specifiers, unsigned categories) {
    if (specifiers->annotation != SPECIFIER_KNOWN || specifiers->depth > 1) return;
    if (specifiers->argument || categories & (WORD_TAGGED_TYPE | WORD_TYPE | WORD_TYPE_QUALIFIER)) {
        annotation_run_drop(&specifiers->run);
        specifiers->state = SPECIFIER_NONE;
    }
    specifiers->argument = !categories;
}

static void specifier_annotation_punctuation(SpecifierAnnotations *specifiers, int32_t c) {
    specifiers->argument = false;
    if ((specifiers->state == SPECIFIER_SAL || specifiers->state == SPECIFIER_KNOWN) && c == '(') {
        specifiers->annotation = specifiers->state;
        specifiers->state = SPECIFIER_ARGUMENTS;
        specifiers->depth = 1;
    } else if (specifiers->state == SPECIFIER_ARGUMENTS && c != ';' && c != '{') {
        if (c == '(') specifiers->depth++;
        if (c != ')' || --specifiers->depth) return;
        specifiers->state = specifiers->annotation;
        specifiers->call = true;
    } else {
        specifier_annotation_end(specifiers, c);
    }
}

static void specifier_annotation_end(SpecifierAnnotations *specifiers, int32_t c) {
    // `__used ALIAS(f, g);` has no type, so the annotation takes its place.
    bool confirms = specifiers->state == (c == '(' ? SPECIFIER_SAL_NAME : SPECIFIER_LEADING_NAME);
    bool pointer = c == '*' && specifiers->state == SPECIFIER_SAL_NAME && specifiers->parameter && specifiers->call;
    if (confirms || pointer) annotation_run_confirm(&specifiers->run);
    annotation_run_drop(&specifiers->run);
    specifiers->state = SPECIFIER_NONE;
    specifiers->typed = specifiers->builtin = specifiers->call = false;
    specifiers->parameter = c == '(' || c == ',';
}

// Names that can annotate the specifiers. Some of them also precede the `*` of a pointer or follow the declared name.
static bool specifier_annotation(const char *word) {
    static const char *const annotations[] = {
        "CURL_STDCALL", "GLAPIENTRY", "JNICALL", "NTAPI", "SDLCALL", "STDAPICALLTYPE", "STDMETHODCALLTYPE",
        "WINAPIV", "WSAAPI", "XMLCALL", "ZCALLBACK", "ZEXPORT", "ZEXPORTVA", "ZLIB_INTERNAL", "__init_memblock",
        "__printf", "__scanf", "noinstr", "z_const",
    };
    // A bare `UNUSED` is also an ordinary row of a macro table.
    return (marker_annotation(word) && strcmp(word, "UNUSED") != 0) || function_macro_word_in(word, annotations, sizeof annotations / sizeof *annotations);
}

// Annotations of Microsoft's source-code annotation language, such as `_Success_`.
static bool sal_annotation(const char *word) {
    return word[0] == '_' && word[1] >= 'A' && word[1] <= 'Z' && word[strlen(word) - 1] == '_';
}

#endif
