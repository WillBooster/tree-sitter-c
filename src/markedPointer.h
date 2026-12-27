#ifndef TREE_SITTER_C_MARKED_POINTER_H_
#define TREE_SITTER_C_MARKED_POINTER_H_

#include "directiveFacts.h"
#include "functionMacro.h"

// The previous token, as far as it decides whether the next name can mark a pointer.
typedef enum {
    MARKER_NONE,
    MARKER_NAME,   // After a name that can be a type.
    MARKER_OPEN,   // After `(`, where a declarator can start, as in `T (CALLBACK *f)(int)`.
    MARKER_TAG,    // After `struct`, `union` or `enum`.
    MARKER_TYPED,  // After a type that is certain: a type keyword, a tag name or a `*`.
} MarkerState;

// Positions of annotations. The entries after `confirmed` belong to a run that the next token can still discard.
typedef struct {
    uint32_t *items;
    uint32_t count, capacity, confirmed;
} AnnotationRun;

// Positions of the names that mark a pointer, as `CALLBACK` in `T (CALLBACK *f)(int)` and `__user` in `char __user *p`.
typedef struct {
    AnnotationRun run;
    MarkerState state;
} MarkedPointers;

static bool marker_calling_convention(unsigned categories);
static bool memory_space(const char *word);
static bool marker_annotation(const char *word);
static bool marker_spelling(const char *word);
static void annotation_run_add(AnnotationRun *run, uint32_t position, bool annotation);
static void annotation_run_drop(AnnotationRun *run);
static void annotation_run_confirm(AnnotationRun *run);

// `word` is empty for a name that is not ASCII. Either name can be the type in `A B *p`, so there only a known annotation
// is a marker. Qualifiers and other modifiers can stand on either side of the type.
static void marked_pointer_name(MarkedPointers *markers, uint32_t position, const char *word, unsigned categories) {
    MarkerState before = markers->state;
    if (categories & WORD_TAGGED_TYPE) markers->state = MARKER_TAG;
    else if (categories & WORD_TYPE) markers->state = MARKER_TYPED;
    else if (categories && before == MARKER_OPEN && !marker_calling_convention(categories)) markers->state = MARKER_NONE;  // `BYTE` in `f(const BYTE *p)` is the type.
    if (categories & (WORD_TAGGED_TYPE | WORD_TYPE)) annotation_run_drop(&markers->run);  // A marker follows the type.
    if (categories) return;
    bool certain = before == MARKER_OPEN || before == MARKER_TYPED;
    bool marker = before != MARKER_TAG &&
        (marker_annotation(word) || (certain && marker_spelling(word)) || ((before == MARKER_NAME || before == MARKER_TYPED) && memory_space(word)));
    if (before == MARKER_TAG) markers->state = MARKER_TYPED;
    else if (!marker || before == MARKER_OPEN) markers->state = MARKER_NAME;
    annotation_run_add(&markers->run, position, marker);
}

// `__stdcall` and the like, which a type never follows. `__attribute__` and `alignas` share the category, but take arguments.
static bool marker_calling_convention(unsigned categories) {
    return (categories & (WORD_DECLARATION_MODIFIER | WORD_TYPE_QUALIFIER)) == WORD_DECLARATION_MODIFIER;
}

// Keywords of compilers for small processors, and ordinary names elsewhere.
static bool memory_space(const char *word) {
    static const char *const spaces[] = {"far", "huge", "idata", "near", "pdata", "xdata"};
    return function_macro_word_in(word, spaces, sizeof spaces / sizeof *spaces);
}

// Words that never name a type.
static bool marker_annotation(const char *word) {
    static const char *const annotations[] = {
        "ALIGNED", "APIENTRY", "ATTRIBUTE_UNUSED", "BCMSTB_DATA_SECTION", "BKI_ARRAY_DEFAULT", "BKI_DEFAULT",
        "BKI_FORCE_NOT_NULL", "BKI_FORCE_NULL", "BKI_LOOKUP", "BKI_LOOKUP_OPT", "CALLBACK", "CDECL", "CONST",
        "CRYPTO_MINALIGN_ATTR", "CURL_ALIGN8", "DEFAULT_REBOOT_MODE", "EARLYCON_USED_OR_UNUSED", "FAR", "FPU_ALIGN",
        "GUARDED_BY", "HUGE", "LOCKED_VAR", "MAYBE_UNUSED", "NEAR", "PASCAL", "PG_USED_FOR_ASSERTS_ONLY", "PROGMEM",
        "TRANSFER_INFO_ALIGNMENT", "UNALIGNED", "UNUSED", "WINAPI", "Z_GENERIC_SECTION", "_U_", "__ALIGNED__",
        "__ATM_API_ALIGN", "__LOCK_ALIGNMENT", "__RPC_FAR", "__UBOOT_ENV_SECTION__", "____cacheline_aligned",
        "____cacheline_aligned_in_smp", "____cacheline_internodealigned_in_smp", "__alias", "__aligned",
        "__aligned_efuse", "__aligned_puf", "__aligned_tpacket", "__always_inline", "__always_unused", "__arena",
        "__bitwise", "__bpf_aligned", "__bss_decrypted", "__cacheline_aligned", "__cacheline_aligned_in_smp",
        "__cacheline_internodealigned_in_smp", "__capability", "__cleanup", "__cold", "__constant", "__contains",
        "__counted_by", "__counted_by_ptr", "__cpuidle", "__cpumask_var_read_mostly", "__deprecated", "__devinitconst",
        "__devinitdata", "__diagused", "__exit", "__exitdata", "__far", "__flexarr", "__force", "__force_data",
        "__free", "__global", "__guarded_by", "__hidden", "__huge", "__init", "__init_thread_info", "__initconst",
        "__initdata", "__initdata_memblock", "__initdata_or_acpilib", "__initdata_or_meminfo", "__initmv", "__iomem",
        "__kconfig", "__kernel", "__ksym", "__ktrace_used", "__latent_entropy", "__local", "__malloc", "__maybe_unused",
        "__meminit", "__meminitdata", "__must_check", "__near", "__net_init", "__net_initdata", "__nex_bss",
        "__nex_data", "__nocache", "__nocache_load", "__noinit", "__nosavedata", "__packed", "__page_aligned_bss",
        "__page_aligned_data", "__percpu", "__plt_unused", "__prel64_initconst", "__private", "__prombss",
        "__pt_guarded_by", "__pure", "__randomize_layout", "__rcu", "__read_frequently", "__read_mostly", "__ref",
        "__refconst", "__refdata", "__ro_after_init", "__rodata_dummy", "__rte_guarded_var", "__rte_packed_end",
        "__rte_unused", "__sched", "__sdt_used", "__section", "__secure_data", "__tag1", "__tag2",
        "__tracepoint_string", "__tracer_data", "__uninitialized", "__unused", "__usbdebug_used", "__used", "__user",
        "__visible", "__weak", "_packed_", "_unused_", "attribute_hidden", "attribute_relro", "notrace",
        "pg_attribute_unused", "pg_node_attr",
    };
    return function_macro_word_in(word, annotations, sizeof annotations / sizeof *annotations);
}

// Whether `word` is spelled as a macro. SAL annotations, such as `_Out_`, precede the type and end in an underscore.
static bool marker_spelling(const char *word) {
    if (word[0] == '_' && word[1] == '_') return true;
    char last = 0;
    for (; *word; word++) {
        if (*word >= 'a' && *word <= 'z') return false;
        last = *word;
    }
    return last && last != '_';
}

static void marked_pointer_punctuation(MarkedPointers *markers, int32_t c) {
    if (c == '*') annotation_run_confirm(&markers->run);
    annotation_run_drop(&markers->run);
    markers->state = c == '*' ? MARKER_TYPED : c == '(' ? MARKER_OPEN : MARKER_NONE;
}

// Any name that is not an annotation ends the run.
static void annotation_run_add(AnnotationRun *run, uint32_t position, bool annotation) {
    if (!annotation) annotation_run_drop(run);
    else if (directive_grow_items((void **)&run->items, run->count, &run->capacity, sizeof(*run->items))) run->items[run->count++] = position;
}

static void annotation_run_drop(AnnotationRun *run) {
    run->count = run->confirmed;
}

static void annotation_run_confirm(AnnotationRun *run) {
    run->confirmed = run->count;
}

static bool annotation_run_open(const AnnotationRun *run) {
    return run->count > run->confirmed;
}

static bool annotation_run_at(const AnnotationRun *run, TSLexer *lexer) {
    if (!run->confirmed) return false;
    TSLexerPosition position;
    lexer->get_position(lexer, &position);
    uint32_t low = 0, high = run->confirmed;
    while (low < high) {
        uint32_t mid = low + (high - low) / 2;
        if (run->items[mid] == position.bytes) return true;
        if (run->items[mid] < position.bytes) low = mid + 1;
        else high = mid;
    }
    return false;
}

#endif
