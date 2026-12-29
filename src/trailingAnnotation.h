#ifndef TREE_SITTER_C_TRAILING_ANNOTATION_H_
#define TREE_SITTER_C_TRAILING_ANNOTATION_H_

#include "conditionalString.h"
#include "blockMarker.h"
#include "functionSuffix.h"
#include "operandGroup.h"
#include "specifierAnnotation.h"

typedef enum {
    TRAILING_NONE,
    TRAILING_TYPE,        // After a name that can be a type.
    TRAILING_PARAMETERS,  // After the parameters of a function, whose annotations are left to the grammar.
    TRAILING_TAG,         // After `struct`, `union` or `enum`.
    TRAILING_BRACE,       // After `}` on the same line, which can end a type, as in `struct { ... } x __read_mostly;`.
    TRAILING_TYPED,       // After a type that is certain: a type keyword, a tag name or a `*`.
    TRAILING_NAME,        // After the declared name.
    TRAILING_ANNOTATED,   // After its first annotation, where only annotations follow.
    TRAILING_BOUNDS,      // After its array bounds, which no parameters follow either.
} TrailingState;

// The tokens in the parentheses of an annotation so far, as they can start a parameter.
typedef enum {
    TRAILING_ARGUMENT_OTHER,
    TRAILING_ARGUMENT_NAME,  // A name.
    TRAILING_ARGUMENT_STAR,  // A name and one or more `*`.
} TrailingArgument;

// Positions of the annotations after a declared name, as `__read_mostly` in `int x __read_mostly = 1;`. The annotations
// after the parameters of a function are left to the grammar.
typedef struct {
    AnnotationRun run;
    TrailingState state;
    uint32_t depth;      // Open parentheses since the last `;` or brace.
    uint32_t initializer;  // One more than the open brackets in the initializer of the declared name, or 0 outside one.
    bool group;          // The previous token opens parentheses in that initializer.
    bool annotated;      // The previous token, or the one before the open parentheses, is an annotation.
    TrailingArgument argument;
    bool line_start;     // The current token is the first of its line.
    uint32_t call;       // Position of a name, as `ALIGN` in `int SIZE ALIGN(8);`, that is an annotation if a literal follows its parenthesis.
} TrailingAnnotations;

typedef struct {
    MarkedPointers pointers;
    TrailingAnnotations trailing;
    FunctionSuffix suffix;
    ConditionalStrings strings;
    OperandGroups operands;
    BlockMarkers blocks;
    SpecifierAnnotations specifiers;
} Annotations;

static void trailing_annotation_name(TrailingAnnotations *trailing, uint32_t position, const char *word, unsigned categories);
static void trailing_annotation_argument_name(TrailingAnnotations *trailing, unsigned categories);
static void trailing_annotation_keyword(TrailingAnnotations *trailing, unsigned categories);
static TrailingState trailing_state_after_name(TrailingState before);
static void trailing_annotation_punctuation(TrailingAnnotations *trailing, int32_t c);
static bool trailing_annotation_initializer(TrailingAnnotations *trailing, int32_t c);
static void trailing_annotation_open(TrailingAnnotations *trailing);
static void trailing_annotation_parameters(TrailingAnnotations *trailing);
static void trailing_annotation_argument(TrailingAnnotations *trailing, int32_t c);
static TrailingState trailing_state_after(int32_t c, bool named);

// `word` is empty for a name that is not ASCII.
static void annotation_name(Annotations *annotations, uint32_t position, const char *word, unsigned categories) {
    marked_pointer_name(&annotations->pointers, position, word, categories);
    if (annotations->suffix.state == SUFFIX_NONE && !annotations->trailing.depth)
        annotations->suffix.typed = annotations->trailing.state == TRAILING_TYPED;
    function_suffix_name(&annotations->suffix, position, word, categories, annotations->trailing.state == TRAILING_PARAMETERS);
    trailing_annotation_name(&annotations->trailing, position, word, categories);
    operand_group_name(&annotations->operands, word);
    block_marker_word(&annotations->blocks, position, word, categories, annotations->trailing.line_start);
    specifier_annotation_name(&annotations->specifiers, position, word, categories);
}

// `newline` tells whether a line starts here, and `code` whether the token is outside directives.
static void annotation_token(Annotations *annotations, int32_t c, bool newline, bool code, bool identifier) {
    annotations->trailing.line_start = newline;
    block_marker_token(&annotations->blocks, c, newline, identifier);
    if (newline && annotations->trailing.state == TRAILING_BRACE) annotations->trailing.state = TRAILING_NONE;
    if (!code) annotation_run_drop(&annotations->pointers.run);  // A marker is adjacent to its star, without a directive between.
    if (code && c != '\\') {
        conditional_string_token(&annotations->strings, c, identifier);
        operand_group_token(&annotations->operands, c, identifier);
    }
    if (!code) annotation_run_drop(&annotations->specifiers.run);  // An annotation can end a conditional, which then holds no declared name.
    if (!code || identifier || c == '\\') return;  // A backslash that continues a line joins tokens.
    marked_pointer_punctuation(&annotations->pointers, c);
    trailing_annotation_punctuation(&annotations->trailing, c);
    function_suffix_punctuation(&annotations->suffix, c);
    specifier_annotation_punctuation(&annotations->specifiers, c);
}

static void trailing_annotation_name(TrailingAnnotations *trailing, uint32_t position, const char *word, unsigned categories) {
    trailing->group = false;
    if (trailing->initializer) return;
    if (trailing->depth) {
        trailing_annotation_argument_name(trailing, categories);
        return;
    }
    trailing->call = 0;
    trailing->annotated = !strcmp(word, "_Pragma");
    if (trailing->annotated) return;
    if (categories) {
        trailing_annotation_keyword(trailing, categories);
        return;
    }
    TrailingState before = trailing->state;
    if (before == TRAILING_PARAMETERS) return;
    // Spelling cannot tell which of two names is declared: `__x` is in `hidden FILE __x;`, and `x` in `u8 x __x;`.
    trailing->annotated = (before >= TRAILING_NAME && marker_annotation(word)) || (before >= TRAILING_ANNOTATED && marker_spelling(word));
    annotation_run_add(&trailing->run, position, trailing->annotated);
    if (trailing->annotated && before < TRAILING_ANNOTATED) trailing->state = TRAILING_ANNOTATED;
    if (trailing->state >= TRAILING_ANNOTATED) return;
    // `struct s {} __packed __aligned(4);` declares no name.
    if (before == TRAILING_BRACE && marker_annotation(word)) return;
    // On the next line, a call is more likely a statement after a missing `;`.
    if (before == TRAILING_NAME && !trailing->line_start) trailing->call = position;
    trailing->state = trailing_state_after_name(before);
}

// Parentheses that start with a type or with two names hold parameters, as in `u64 noinstr __enter(struct node *n)`, and
// so do two parentheses before a name, as in `int f PARAMS((node_t *n))`.
static void trailing_annotation_argument_name(TrailingAnnotations *trailing, unsigned categories) {
    bool type = trailing->depth > 1 || categories & (WORD_TAGGED_TYPE | WORD_TYPE | WORD_TYPE_QUALIFIER);
    if ((trailing->call && type) || trailing->argument) trailing_annotation_parameters(trailing);
    trailing->argument = trailing->call && !type && !categories ? TRAILING_ARGUMENT_NAME : TRAILING_ARGUMENT_OTHER;
    trailing->call = 0;
}

static void trailing_annotation_keyword(TrailingAnnotations *trailing, unsigned categories) {
    annotation_run_drop(&trailing->run);
    if (categories & WORD_TAGGED_TYPE) trailing->state = TRAILING_TAG;
    else if (categories & WORD_TYPE) trailing->state = TRAILING_TYPED;
}

static TrailingState trailing_state_after_name(TrailingState before) {
    switch (before) {
        case TRAILING_NONE: return TRAILING_TYPE;
        case TRAILING_TAG: return TRAILING_TYPED;
        default: return TRAILING_NAME;
    }
}

static void trailing_annotation_punctuation(TrailingAnnotations *trailing, int32_t c) {
    if (trailing->initializer && trailing_annotation_initializer(trailing, c)) return;
    bool end = c == ';' || c == '{' || c == '}';
    if (c == '(') {
        trailing_annotation_open(trailing);
    } else if (trailing->depth && !end) {
        trailing_annotation_argument(trailing, c);
    } else {
        bool named = !trailing->depth && trailing->state >= TRAILING_NAME;
        if (named && (c == ';' || c == '=' || c == ',')) annotation_run_confirm(&trailing->run);
        annotation_run_drop(&trailing->run);
        trailing->state = trailing_state_after(c, named);
        trailing->initializer = named && c == '=';
        trailing->annotated = false;
        trailing->depth = trailing->call = 0;
        trailing->argument = TRAILING_ARGUMENT_OTHER;
    }
}

// Whether `c` belongs to the initializer. A `,` outside its brackets continues the list of declarators.
static bool trailing_annotation_initializer(TrailingAnnotations *trailing, int32_t c) {
    bool statements = trailing->group && c == '{';  // `({` starts statements.
    trailing->group = c == '(';
    bool closes = c == ')' || c == ']' || c == '}';
    if (c == ';' || statements || (closes && trailing->initializer == 1)) {
        trailing->initializer = 0;
        return false;
    }
    if (c == '(' || c == '[' || c == '{') trailing->initializer++;
    else if (closes) trailing->initializer--;
    if (c == ',' && trailing->initializer == 1) {
        trailing->initializer = 0;
        trailing->state = TRAILING_TYPED;
    }
    return true;
}

static void trailing_annotation_open(TrailingAnnotations *trailing) {
    trailing->argument = TRAILING_ARGUMENT_OTHER;
    if (trailing->depth++) return;
    if (!trailing->annotated) trailing_annotation_parameters(trailing);
    else if (trailing->state != TRAILING_BOUNDS && annotation_run_open(&trailing->run)) trailing->call = trailing->run.items[trailing->run.count - 1];
}

static void trailing_annotation_parameters(TrailingAnnotations *trailing) {
    annotation_run_drop(&trailing->run);
    trailing->annotated = false;
    trailing->state = trailing->state == TRAILING_PARAMETERS || trailing->state >= TRAILING_NAME ? TRAILING_PARAMETERS : TRAILING_NONE;
}

static void trailing_annotation_argument(TrailingAnnotations *trailing, int32_t c) {
    // No parameter starts with a literal.
    if (trailing->call && ((c >= '0' && c <= '9') || c == '"' || c == '\'')) {
        if (!trailing->annotated) annotation_run_add(&trailing->run, trailing->call, true);
        trailing->annotated = true;
        trailing->state = TRAILING_ANNOTATED;
    }
    bool star = c == '*' && trailing->argument;
    bool unnamed = trailing->argument == TRAILING_ARGUMENT_STAR && (c == ')' || c == ',');  // As in `__f(node_t *)`.
    if (unnamed) trailing_annotation_parameters(trailing);
    trailing->argument = star ? TRAILING_ARGUMENT_STAR : TRAILING_ARGUMENT_OTHER;
    trailing->call = 0;
    if (c == ')' && !--trailing->depth && !trailing->annotated && trailing->state != TRAILING_PARAMETERS) trailing->state = TRAILING_NONE;
}

static TrailingState trailing_state_after(int32_t c, bool named) {
    switch (c) {
        case ']': return TRAILING_BOUNDS;
        case '}': return TRAILING_BRACE;
        case '*': return TRAILING_TYPED;
        case ',': return named ? TRAILING_TYPED : TRAILING_NONE;
        default: return TRAILING_NONE;
    }
}

#endif
