# @willbooster/tree-sitter-c

[![npm version](https://img.shields.io/npm/v/@willbooster/tree-sitter-c.svg)](https://www.npmjs.com/package/@willbooster/tree-sitter-c)
[![license](https://img.shields.io/npm/l/@willbooster/tree-sitter-c.svg)](https://www.npmjs.com/package/@willbooster/tree-sitter-c)
[![Test](https://github.com/WillBooster/tree-sitter-c/actions/workflows/test.yml/badge.svg)](https://github.com/WillBooster/tree-sitter-c/actions/workflows/test.yml)
[![Test rust](https://github.com/WillBooster/tree-sitter-c/actions/workflows/test-rust.yml/badge.svg)](https://github.com/WillBooster/tree-sitter-c/actions/workflows/test-rust.yml)
[![semantic-release](https://img.shields.io/badge/%20%20%F0%9F%93%A6%F0%9F%9A%80-semantic--release-e10079.svg)](https://github.com/semantic-release/semantic-release)
[![wbfy](https://img.shields.io/badge/wbfy-22.16.1-1e90ff.svg)](https://github.com/WillBooster/shared/tree/main/packages/wbfy)
[![crates.io](https://img.shields.io/crates/v/willbooster-tree-sitter-c.svg)](https://crates.io/crates/willbooster-tree-sitter-c)

C grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter), forked from
[tree-sitter/tree-sitter-c](https://github.com/tree-sitter/tree-sitter-c). We are grateful
to its authors and contributors. This is not an official release of that project.

This fork fixes parsing bugs and raises conformance with the ISO C standard
([C23 working draft N3220](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n3220.pdf)).

## Support Scope

This fork maintains only full parsing of open-source code, optimized for binary size and parse speed. The goal is a
correct tree, in linear time, for the open-source files that `script/parse-examples` pins. Syntax that none of those
files contains is out of scope and may yield `ERROR` or `MISSING` nodes or an incorrect tree; to get it supported,
open an issue that cites open-source code using it (repository, commit, path, and line). Any input parses without
crashing or failing to terminate. Invalid input may parse without `ERROR` or `MISSING` nodes.
Incremental parsing is not supported, and no queries (highlights, locals, injections, tags) are shipped. Node types,
field names, and the trees that error recovery produces may change; such changes are released as new major versions.

## Usage

The runtime can affect the tree even when the grammar ABI matches. For example, with runtime 62.0.6,
both `sizeof` operands in this prototype have a `type` field. The unnamed function parameters
leave the typedefs visible in the array bounds.

```c
typedef char T, U;
int f(int (T), int (*g)(int (U), int a[sizeof(U)]), int b[sizeof(T)]);
```

The npm package ships `tree-sitter-c.wasm` for
[@willbooster/web-tree-sitter](https://www.npmjs.com/package/@willbooster/web-tree-sitter) with the peer range `>=62.0.3`, which runs in Node.js, Bun, browsers, and Cloudflare Workers. The parser carries the ABI number of the WillBooster/tree-sitter generator (`0x57420018`), so it loads only with that runtime. Upstream tree-sitter runtimes reject it. In Node.js and Bun, load the grammar from its path.

```js
import { fileURLToPath } from 'node:url';

import { Language, Parser } from '@willbooster/web-tree-sitter';

await Parser.init();
const parser = new Parser();
const wasmPath = fileURLToPath(import.meta.resolve('@willbooster/tree-sitter-c/tree-sitter-c.wasm'));
parser.setLanguage(await Language.load(wasmPath));
const tree = parser.parse('int main(void) { return 0; }\n');
```

In browsers, serve both `.wasm` files and load them by URL (the example uses Vite's `?url` imports):

```js
import cUrl from '@willbooster/tree-sitter-c/tree-sitter-c.wasm?url';
import { Language, Parser } from '@willbooster/web-tree-sitter';
import runtimeUrl from '@willbooster/web-tree-sitter/web-tree-sitter.wasm?url';

await Parser.init({ locateFile: () => runtimeUrl });
const parser = new Parser();
parser.setLanguage(await Language.load(cUrl));
```

Cloudflare Workers do not allow compiling Wasm at run time, so import both `.wasm` files as modules, with or without
Node.js compatibility:

```js
import c from '@willbooster/tree-sitter-c/tree-sitter-c.wasm';
import { Language, Parser } from '@willbooster/web-tree-sitter';
import runtime from '@willbooster/web-tree-sitter/web-tree-sitter.wasm';

await Parser.init({ wasmModule: runtime });
const parser = new Parser();
parser.setLanguage(await Language.load(c));
```

The package also ships `grammar.js`, scanner sources under `src/`,
and the node types in `src/node-types.json` for grammars extending C (such as C++).
For the complete list of scanner inputs, see the grammar's `external-files` in [tree-sitter.json](tree-sitter.json). The zero-width `_table_rows_context` extra initializes the positions collected by `tableRows.h`. A derived scanner uses those positions for table-row names (`_table_row_name`), header-marker line boundaries (`_header_marker_line`) and conditional signatures. For a shared return type, `_conditional_signatures_start` precedes the declaration specifiers. For full signatures it precedes the group when the opening brace follows the group and any intervening directives or attributes. When each full signature opens the body itself, `_braced_signatures_start` precedes the group. A branch brace before an alternative or closing directive becomes `conditional_body_open` so the parameter bindings can join before entering the body. Before a parameter list in a shared signature, `_shared_parameters_start` selects the parameter scope for that branch. The `_word_macro_context` extra indexes lists of adjacent identifiers and calls in one pass over the input. For a header invocation, `_macro_words_open` consumes the opening parenthesis of such a list. When a written declarator follows the list, `_word_type_name` selects its macro type at the callee. The same pass finds statements inside functions that consist of a macro name or call and end at a newline (`macroLines.h`): the zero-width `_macro_line_end` ends such a statement, and `_macro_body_start` follows a call whose unbraced body is indented deeper on the next line. It also finds annotations next to a declarator: the zero-width `_marked_pointer_start` precedes one between a type and `*`, as in `char __user *p` (`markedPointer.h`), and `_trailing_annotation_start` precedes one after the name of a variable or an array, or after its bounds, as in `int x __read_mostly = 1;` (`trailingAnnotation.h`). `_function_suffix_start` precedes the annotations that end the declaration of a function, as in `void f(void) __THROW;` (`functionSuffix.h`). `_conditional_string_start` precedes an `#if` group whose branches continue a string literal, and so contain only literals, names and groups of that form (`conditionalString.h`). `_operand_group_start` precedes an `#if` group that adds operands to the expression around it: a branch of it starts with `||`, `&&` or `|` after an operand, or ends with one of them (`operandGroup.h`). `_block_marker_start` precedes a macro that opens or closes a run of declarations on a line of its own, as `G_BEGIN_DECLS` (`blockMarker.h`). `_specifier_annotation_start` precedes each annotation among the specifiers of a declaration, a cast or a tag, as in `DWORD WINAPI f(void);`, `(u64 __force)value` and `struct __packed s`: a known name before or after the type, or a SAL annotation, such as `_Success_(return)`, between a type and a function name. Before the type of a parameter, a SAL annotation with arguments gets it only where the grammar would misread an annotation, as in `_In_range_(==, size) ULONG n` and `_In_reads_(n) _Post_z_ LPWSTR s` (`specifierAnnotation.h`). `_member_macro_start` precedes a macro call that forms a whole structure member, as `DECLARE_BITMAP(map, 8);` (`macroLines.h`). `_macro_object_start` precedes a macro call that declares an object with a braced initializer, as `DEVICE_API(gpio, api) = { 0 };` (`macroLines.h`). `_type_name_cast_open` marks a possible cast such as `(time_t)-1` or `(time_t)(x)`, and `_type_name_operand_open` marks a possible type operand as in `sizeof(size_t)-1`. A visible value binding takes priority over the `_t` suffix in both positions.

For macro calls inside functions, `_statement_arguments_open` consumes `(` before statement arguments or a trailing list of object declarations. For declarations, use the call and final argument checks in `is_statement_group` in `src/wordMacros.h`. For example, `TRACE(char buf[32])` declares an array, while `TRACE(struct item)` takes a type.

A derived grammar that replaces the C scanner must implement each inherited external token in the order its grammar declares.
When `valid_symbols[LONE_OPERATOR]` is true, use `_lone_operator` for a single `#` inside an argument and for a semicolon that forms an entire argument, as in `REPORT(code, ;, message)`. Leave `##` for the internal lexer and a directive's `#` for the directive scanner, including during recovery.
When `valid_symbols[FUNCTION_ANNOTATION_START]` is true, emit the zero-width `_function_annotation_start` before a name followed by `(` after skipping trivia. Exclude keywords and handle `_Pragma` as an operator. The declaration guard `_function_suffix_start` takes priority where both apply.
For a `sizeof` operand followed immediately by a signed number, check `valid_symbols[SIZEOF_CLOSE]`. When enabled, emit `_sizeof_close` for the closing `)` alone. Otherwise leave the closing parenthesis to the internal lexer. The sign starts an operator, as in `sizeof(long)-1`.
In an initializer list, emit the zero-width `_initializer_macro_end` after a name or call before a following identifier, digit or `{`, as in `ENTRY MAKE(a, b)`. A string prefix belongs to its literal, so `NAME L"text"` stays one value. Withhold `_initializer_macro_end` while `_macro_line_end` is valid because a braced argument can still be a statement block. Retain `_old_style_declarations_start`, `_typed_old_style_declarations_start`, and `_old_style_body_semicolon` in the inherited order and port their scanner dispatch for old-style function definitions.
Generate derived parsers with the CLI version recorded in `Cargo.lock` and use the matching runtime.

Both `type_definition` and `_statement_type_definition` wrap their specifiers and declarators in dynamic precedence.
To change the terminator in both contexts, override `_type_definition_declarators`. Its sequence ends with a literal
semicolon. For example, `($, original) => seq(...original.members.slice(0, -1), choice(';', 'end_type'))` adds
a second terminator. To reuse a head without its terminator, omit the final member there and use the inherited
`type_definition` and `_statement_type_definition` as separate heads. Supply the terminator in each enclosing
rule and adapt conflicts that reference the new heads.

Read the built-in keywords from both `C.grammar.rules._declarator_keyword` and
`C.grammar.rules._extended_type_keyword`. The latter covers `bool` and underscore-prefixed
spellings that can also name typedefs. Read typedef spellings such as `size_t` from
`C.grammar.rules._primitive_alias`. Each token lists its alternatives in `content.members`.
Extend `_direct_type_declarator` for declarators that can take an array or function suffix.

The grammar uses `conditionalList` for function parameters and call arguments. A conditional group in a call is a `preproc_argument_group` inside its `argument_list`. Pass `C.grammar.name_roles` as the derived grammar's
`nameRoles` and adapt any rule names the derived grammar overrides. These rules keep shared parameter
bindings visible in the function body and track macro definitions independently of C typedefs. For a function with bodies in preprocessor branches, `_conditional_body_start` opens the parameter scope at the first directive and `_scoped_conditional_body` closes it after the group. Branches that contain only directives can flank the body. When signatures in alternative branches share a following body, the function definition spans the entire group and the body. Branches can supply full signatures or share the preceding declaration specifiers, pointer markers and qualifiers. The opening brace may follow `#endif` or end each branch. In the latter case, each brace is a `conditional_body_open` node and the shared `compound_statement` spans the statements through the closing brace. Parameters declared in every branch remain visible in the body. A suffix
call keeps its arguments when conditional branches define the name as different callable macro forms.
Append `_directive_context` and `preproc_empty` in their inherited external-token slots and retain them as extras.
Append `_preproc_include`, `_preproc_define`, `_preproc_if`, `_preproc_ifdef`, `_preproc_ifndef`, `_preproc_else`,
`_preproc_elif`, `_preproc_elifdef`, `_preproc_elifndef`, `_preproc_endif`, `_preproc_pragma`, and `preproc_directive`
in their inherited slots, and scan `#` directives with `empty_directives_scan_word`, `empty_directives_has_keyword_end`,
and `empty_directives_select_symbol`, which check the logical-line start and keyword-end facts recorded in `EmptyDirectives`.
Port the scanner lifecycle functions together with `EmptyDirectives` from `directiveFacts.h` and `emptyDirectives.h`; the source-boundary
facts belong to one full parse and are freed by `empty_directives_release` in scanner destruction. The entry fast path in
`tree_sitter_c_external_scanner_scan` (together with `scan_c_token_spaced_fast`), `only_extras_valid`, `any_preproc_body_valid`,
`can_start_spaced_c_token`, and the `peek_after_ascii_spaces` precheck in `scan_active_tokens` inspect only the inherited external-token slots
and starter characters before `scan_c_token_slow` or token-specific lookahead runs; extend or bypass every one of those predicates for each
external token the derived grammar adds (including unspaced tokens, error-recovery slots, and spaced punctuation or identifier starters), or
those filters will reject the derived tokens before their scanner runs. Follow the `scan_c_token_slow` dispatch order in `src/scanner.c`.
When `_raw_argument_boundary` is valid, bypass `scan_extras`: the inherited extras mask does not inspect that slot.
In other states, dispatch to `scan_extras` first when the scanner is ready and only extras, conditional markers
or external directive tokens are valid. Otherwise check null-directive consumption before directive-body tokens,
then reject external scans at `empty_directives_at_line_end` unless `PREPROC_NEWLINE` is valid. Pass `empty_directives_skip` and its state through `ConditionalMacroSymbols.skip_empty` and
`empty_context` so declaration lookahead ignores null directives without moving the opening token’s range.
Keep preprocessor argument/newline handling ahead of annotation lookahead. Append `_unterminated_raw_arg` and `_raw_argument_boundary` after `preproc_directive`. Port `scan_argument_bounds`: where `scan_raw_boundary_end` accepts the position, it emits `_preproc_newline` whenever that newline or any directive argument token is valid, before dispatching `scan_recorded_directive_argument`, so every parse branch ends the malformed macro at its boundary. At the start of error recovery, dispatch `scan_recorded_directive_argument`, then emit `_preproc_newline` where `scan_raw_boundary_end` accepts the position. Pass the corresponding invalid-argument and boundary symbols and the valid text argument symbol, using zero for unavailable tokens. The fact pass records these spans only for an unclosed raw string in a `#define` replacement list: the scanner splits that token at its opening quote and consumes the recorded source range before the missing closing quote. Recovery can include unfinished comment text before a following directive. Include the boundary token in the body-token fast path.
Append `_guarded_else_if`, `_guarded_else_ifdef`, and `_guarded_else_ifndef` after `_raw_argument_boundary`, keep them in
`mergeableExternals`, and port the conditional lookahead in `scan_hash_directive`. It emits these tokens for a
conditional group whose first C token is `else` so that the group attaches to the preceding if statement.
In a derived grammar, filter declarations and statements in `_block_code_item` and directives and nested conditionals in
`_block_directive_item`. Only `_block_directive_item` may precede an `else_clause` in a guarded arm.
Port `preproc_argument_mode` selection together with `scan_preproc_arg` so tokenized pragmas retain raw bodies.
Append `_gnu_raw_string_body` and `_raw_macro_type_tail` in their inherited enum slots and port their dispatch from `src/scanner.c`.
A derived grammar overriding `raw_string_literal` can keep its own body scanner, but must retain the inherited enum slots.
Port `_conditional_marker_ifdef`, `_conditional_marker_ifndef`, `_leading_conditional_marker_ifdef`, and
`_leading_conditional_marker_ifndef` with `scan_conditional_macro_after_keyword`. Require `empty_directives_at_start` at the opening
`#` before this dispatch, including after skipped whitespace. When both contexts are valid, prefer the leading
role only when a type prefix follows directly after trivia. Before another directive, accept a guarded
qualifier only where a post-type marker is already valid. Each token consumes only its opening directive keyword; the directive body, closing directive and following prefix are lookahead. Keep this dispatch ahead of
the function-annotation guards and fall back to the inherited directive token when the marker proof fails.

If the scanner already consumed the condition, start at its line end with `bool escaped = false`.
Call `conditional_macro_next_line(lexer, symbols, &escaped)`, then read a `MacroName` with
`conditional_macro_word(lexer, &marker, escaped)`. Initialize its `ascii` flag to true and give it a zeroed
`FUNCTION_MACRO_KEYWORD_MAX_LENGTH + 1` byte buffer with the last byte reserved for the terminator.
On success, return the result of
`scan_conditional_macro_after_marker(lexer, marker.ascii ? marker.word : NULL, ifdef, symbols, valid_symbols, escaped)`.
Restore the opening keyword’s end checkpoint with `mark_end_at` after lookahead on either outcome.
The hidden `_function_attribute_start`, `_post_type_function_attribute_start`,
`_post_type_function_attribute_suffix`, and `_braced_function_attribute_start` guards look ahead before the ordinary
identifier token. Keep them outside the name field so identifier leaves and ordinary C lexing retain their shape.
Port `scan_function_attribute_guard_from`, its `MacroAttributeSymbols` context, and the name-range handling in `pragma.h`.
Set `MacroAttributeSymbols.trivia` to `{empty_directives_skip, state}` so annotation, argument-group, and declaration-tail proofs skip the same null directives.
Pass that `PragmaTrivia` context to the raw macro-type tail and balanced-group helpers, and use `scan_pragma_with` for the pragma-operator fallback.
A derived scanner that omits this context cannot recognize null directives inside those lookahead paths.
Set `braced_start` to the inherited braced token and `allow_braced_start` from its valid-symbol entry.
Omitting these fields disables braced handoff in the current argument group and in prototype-tail lookahead.
Preserve the inherited external-token order before adding tokens specific to the derived grammar.

Port `_braced_macro_type_start` and `scan_braced_macro_type_start` (or `scan_braced_macro_type_start_from` when a shared leading-trivia pass has already consumed an opening UCN backslash) before function-annotation lookahead.
This separate zero-width guard proves marker words followed by a braced macro-type argument; the grammar still
consumes each marker and validates its type. Keep `MacroName.preserve_end` in `pragma.h` so scanning subsequent words
does not move the guard's end. Its default is false for ordinary name scans. Derived grammars can supply reserved
starter words and the same `MacroAttributeSymbols` context to the guard helper; the C scanner supplies an empty table.
The helper shares pragma dispatch with annotation guards. Copy `functionMacro.h`, `macroProof.h`, and `pragma.h`
when porting this dispatch. Later pragma lookahead must preserve the zero-width token end.

The C scanner owns `MacroProofMemo` caches for each full parse and frees them on scanner destruction.
Pass one as `MacroAttributeSymbols.proof_memo` to reuse continuation proofs by physical byte position and lexical state.
The first-word dispatch stays uncached because it depends on the valid external tokens. Each memo binds to one reserved-word table and trivia callback/context;
a different table or trivia context disables reuse. Pass `tail_memo` a separate cache for each `allow_braced_start` value so repeated declaration-tail scans remain linear.
Derived scanners can leave these fields unset, but repeated declaration tails may then take quadratic time. These source facts need no serialized bytes.

When overriding declarations or function definitions, retain both guarded ordinary-type/declarator alternatives and
annotation alternatives in ordinary, block, and for-declaration builders. Accept the matching passive guard after calling conventions and before ordinary, builtin,
and initialized declarators. Derived custom declaration builders also need `_guarded_type_specifiers` and
`_marked_macro_type_specifiers`; adapt their conflicts alongside these productions. Recognized GNU and C23 attributes
also anchor the guarded type route. Retain that route in custom block and for-declaration builders. Keep the marked-type rule's
ordinary type and annotation alternatives after the prefix guard, so typedef-return prototypes remain prototypes.
Guard-owned initialized declarators also need their `_declarator` supertype alias; accepting the syntax alone does not
preserve supertype metadata. Keep ordinary initializers on their existing declarator family. Custom declaration builders
must admit `_bare_marker_initializer_declaration` where they need the published bare-name initializer preference.
If their ordinary function declarators reject C's opaque trailing identifiers, adapt that private initializer route
separately and retain its `_declarator` alias.
If a derived `type_specifier` omits C macro types, its anchored `_guarded_type_specifier` must explicitly retain them
to preserve braced macro-return function bodies. Its annotation type preguard must retain the derived grammar's
anchor policy as well, so unanchored recovery keeps the complete return prefix. These adaptations do not enable
unanchored macro types globally.
Without these adapters, braced parameters, default arguments, or direct initializers can become annotations and lose
their declaration boundaries. Copy the scanner headers from the same published C version
as the grammar, update its external-token enum, then regenerate the derived parser.
The `_gnu_suffix_start` guard recognizes a sequence of calls and macro-cased bare names before a literal GNU attribute or assembler label. ASCII bare names qualify when written in uppercase or when they begin with two underscores. An array, a parenthesized declarator or a declarator ending in a bracket attribute has a separate guard, `_structural_gnu_suffix_start`. It accepts any marker spelling because the brackets or parentheses establish the object boundary. Both guards use the same scanner and suffix grammar. A grouped function-pointer declarator, such as `(*p)(void)` or `(CALLBACK *p)(void)`, also accepts mixed-case bare markers between its parameter list and a GNU attribute. When a call immediately follows the completed array or parenthesized declarator, the parser reads the argument list and checks the following GNU suffix directly. Other sequences use at most 128 speculative steps. When the scanner reaches that bound inside a call containing expression punctuation, the parser can read its arguments and require the following GNU suffix. A braced type in the outer argument group still needs a visible suffix after an ambiguous declarator. After a structural declarator, the parser can also take over a sequence of bare markers. After a plain name, a long bare identifier can still be the object itself. Identifiers, whitespace runs, quoted strings and comments inside argument groups each count as one step. A call following a physical attribute uses the argument grammar directly. Nested helper calls retain explicit C type operands, header names and empty argument slots. Qualifiers and a chain of pointer stars can establish a typedef operand. When an unqualified name and the following tokens also form a complete expression, subscripts, multiplication and nested calls keep their expression reading.

The same block statement, `T(*p)(x);`, can declare a function pointer or call a returned function. Visible typedefs, variables, parameters and functions help the parser choose the reading for that scope. The GNU `__extension__` prefix preserves that distinction. A nested GNU C function can call itself when its name shadows an outer typedef. An object name shadows a typedef once its declarator is complete, including in its initializer. Names supplied by an unavailable header or changed by preprocessing can remain ambiguous.

Scalar and array declarations can carry trailing GNU attributes in an `attributed_declarator`. An `init_declarator` holds the attributed declarator and its initializer, including in a comma-separated list. A call such as `ALIGN(8)` can precede or follow the GNU attribute. A bare marker after the attribute can also stay with the same object. A braced macro used as the complete declarator can own a trailing attribute and initializer. A function declarator can own its attributes directly.

Keep the shared first-word dispatch so a failed lookahead never falls back from an advanced lexer cursor.
When both post-type guards are valid, prefer the continuation suffix so annotation chains remain on their existing path.
First prototype guards check the prototype tail; post-type continuation guards inspect only their own argument group.
Regenerate Unicode and keyword tables from the derived grammar's metadata.
Import `buildIdentifierTables` from `@willbooster/tree-sitter-c/script/buildIdentifierTables.mjs` and pass the text of the generated `src/parser.c` to obtain the C declarations for the identifier ranges and ASCII masks. Define `TREE_SITTER_C_IDENTIFIER_HEADER` and `TREE_SITTER_C_KEYWORDS_HEADER` as quoted header names before including the scanner headers to select the grammar’s own tables. The default headers are `identifier.h` and `keywords.h`. Add the selected header paths to the grammar’s `external-files` in `tree-sitter.json` so the CLI rebuilds its cached parser when either table changes.
A custom keyword header can declare sorted arrays of ASCII strings. Use bytewise `strcmp` order within each array and size
`FUNCTION_MACRO_KEYWORD_MAX_LENGTH` for the longest spelling. The arrays have the following roles.

| Array                                   | Words to include                                                                                                                          |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `function_macro_keywords`               | All keyword spellings the scanner must distinguish from annotation names.                                                                 |
| `conditional_macro_type_qualifiers`     | Type qualifiers allowed in conditional macro prefixes.                                                                                    |
| `function_macro_type_keywords`          | Keywords that introduce a type specifier, including typedef spellings such as `size_t` when the grammar treats them as primitives.        |
| `function_macro_tagged_type_keywords`   | Type introducers that admit a tag or a braced definition, such as C’s `struct`, `union`, and `enum`.                                      |
| `function_macro_declaration_modifiers`  | Qualifiers, attributes and calling-convention words in declarations.                                                                      |
| `function_macro_type_prefix_modifiers`  | Declaration modifiers and storage classes that can precede a type.                                                                        |
| `function_macro_object_prefix_keywords` | Built-in type words, size modifiers, declaration modifiers, storage classes and typedef introducers that can start an object declaration. |
| `function_macro_group_modifiers`        | Modifiers or type introducers whose following parenthesized group belongs to the same specifier.                                          |

The primitive keyword data shared by grammar generation and object-prefix classification is in `src/grammarKeywords.cjs`.
The `_preproc_function_name` token ends before splices used to determine adjacency, so the `_preproc_lparen`
scanner must skip those splices again to reach `(`.

Annotation lookahead hands the first unquoted brace in an argument group to the grammar instead of scanning the
whole braced body. The argument grammar handles compound literals, inline types, aggregate initializers, and GNU
statement expressions. Proved braced arguments also accept named declarations such as `register int a[sizeof(struct { int m; })]`,
including declaration specifiers and trailing GNU attributes. Their `parameter_declaration` nodes require a name and retain
public type and declarator supertypes. Quoted punctuation and comments remain literal content. Semicolons and preprocessing directives
encountered before an unknown annotation's braced handoff reject that lookahead; directive-bearing arguments need
separate support. The marker proof balances recognized declaration-modifier groups, including inline types inside
attribute arguments, in one pass. Those recognized groups do not turn an attribute's internal brace into the following
macro type's handoff. Type-constructor operands and tagged definition bodies in a marked prefix
likewise keep their own braces.
Balanced groups followed by a later braced annotation retain their original guard, so typed annotation chains remain
annotations. Guarded macro types require a first type descriptor; additional arguments are grammar-parsed only under
the current-group braced hint. A semicolon can terminate an anchored declaration macro without consuming the next
declaration.

Bare initialized names remain ambiguous without preprocessing or name binding: `Word ATTR(struct { int m; }) value = {0};`
can declare an integer when `Word` is a typedef and `ATTR` is empty, or a structure when `Word` is empty and `ATTR`
selects its argument. For a genuinely bare prefix with an initialized first declarator, the grammar preserves the
published first type-name preference, even though the remaining declarator can be approximate. Uninitialized marked
types and prefixes with recognized declaration attributes or known specifiers keep the concrete macro-type route.
This preference preserves the `type` field; it does not resolve both macro expansions semantically.

A proved braced macro call can also supply a declarator. Its `function_declarator` keeps the macro name in `declarator`
and the structural argument group in `parameters`, so a physical semicolon, comma, initializer or function body
terminates that role without absorbing the next declaration or statement. Retain this guarded alternative and its
`_declarator` supertype alias in custom declaration-item and function-definition builders. Derived grammars with
constructor syntax keep their ordinary constructor preference; use guarded macro-call initializer/body alternatives
where that ordinary route cannot complete. The call ends at its argument group; a following identifier still needs
the annotation alternative. GNU nested
function definitions retain the same guarded/marked type and annotation alternatives as top-level definitions. Macro calls and
marked function headers remain structural; they do not resolve preprocessing or name bindings.

Annotation declarations use `_macro_modified_declaration`, `_macro_declaration_specifiers`,
`_macro_declaration_declarator`, and `_header_preproc_item`. Adapt these rules alongside public declaration/type
overrides when extending C. Keep `_macro_only_declaration` as a complete semicolon-terminated item in header, block and for-declaration contexts. Allow
`_macro_declaration_specifiers` in function definitions so their bodies stay attached. The annotation declarator uses
`function_declarator` to retain trailing macro calls.
`_gnu_attributed_declarator`, aliased as `attributed_declarator`, holds the annotations after the name of a variable or an
array. Keep it among the choices when overriding `_declaration_declarator` or `init_declarator`.

Conditional declaration markers support an `#ifdef` or `#ifndef` block containing one marker identifier or a single-word type qualifier,
followed by `#endif` and a declaration prefix. Comments, blank lines and line splices in trivia are accepted.
A leading marker normally requires a builtin type or a type alias followed by another identifier or `*`.
A further non-null directive before the type can leave a leading qualifier guard separate with local error recovery. Within a pointer declarator, adjacent qualifier guards remain part of the pointer.
Other declaration modifiers alone do not establish a type. The scanner recognizes grouped modifiers, pragma operators and bracket attributes while locating the type.
Balanced attribute arguments can contain compound literals and aggregate declarations.
At EOF or when another directive follows a guarded bare identifier, the scanner leaves the group to ordinary preprocessor parsing. The scanner does not infer whether a conditional identifier expands to a type or annotation.

Normal and old-style pointer declarators and typedef type prefixes also accept conditional markers. Post-type
markers use `_conditional_declaration` and `_conditional_function_definition`; adapt these header rules when
overriding declarations or function definitions. The conditional remains a direct `preproc_ifdef` child of its annotated declaration or pointer,
with its physical directive range. Tag-only declarations retain their top-level tag node without inventing a
declarator. The marker identifier has the ordinary `macro_specifier.name` field. A containing function or field starts at its first annotation.
After a post-type guard, declarations and function definitions accept further modifiers and directive-only groups. Multiple-marker bodies and implicit-int prefixes need separate annotation support.

At file scope, a locally defined function-like macro whose complete replacement consists of GNU attributes can annotate a single uninitialized object. For example, with `#define ATTR(tag) __attribute__((unused))`, the declarations `ATTR(tag) int x;`, `int ATTR(tag) x;` and `int x ATTR(tag);` retain both the annotation and the declarator `x`. Typedef declarations use a separate rule and can interpret the same call as a macro type or function declarator. With an initializer or in a comma-separated declaration, a leading call can appear as a separate header invocation. In a comma-separated declaration, a call after the type can produce an error. A bare object-like attribute macro after an object is recognized when `marker_annotation` in `markedPointer.h` lists it, or when it follows array bounds or another annotation and is spelled like a macro; otherwise it can be read as the declarator itself. Macro return types retain structured operands, including nested calls. Balanced token arguments preserve the written range when operands use preprocessing syntax. Macro arguments made up of adjacent identifiers and calls retain the individual identifiers, nested call expressions and intervening comments. Derived scanners that implement these paths must recognize `_literal_attribute_arg` in the C grammar's external-token order. The `_line_marker_block_start` guard also lets a function body retain a call statement enclosed by two standalone uppercase markers.

Trailing annotations use `_trailing_annotation_start`. They follow the name of a variable or an array or its bounds, also with an initializer or in a comma-separated list, but neither the parameters of a function nor a parenthesized declarator. A name or a call is an annotation when `marker_annotation` lists it, or when it follows array bounds or another annotation and is spelled like a macro. A call on the line of the declared name whose first argument starts with a number or a quoted literal, after any opening parentheses, is also one, as in `int SIZE ALIGN(8);`. Unless the previous paragraph applies, another call is read as a function declarator, as in `int x ATTR(tag) = 1;`.

In Rust, depend on the [crate](https://crates.io/crates/willbooster-tree-sitter-c) and on
[willbooster-tree-sitter](https://crates.io/crates/willbooster-tree-sitter). The crate accepts
`>=62.0.3, <63.0.0` so that grammars can share one runtime. Generation, tests and fuzzing use 62.0.6.

```sh
cargo add 'willbooster-tree-sitter@>=62.0.3, <63.0.0' --rename tree-sitter
cargo add willbooster-tree-sitter-c --rename tree-sitter-c
```

```rust
let mut parser = tree_sitter::Parser::new();
parser.set_language(&tree_sitter_c::LANGUAGE.into())?;
```

### Selecting a C build configuration

Use the same language for the written file and each selected build. In Rust, pass the view
directly to the parser. The original source stays available even when the tree skips a branch.

```rust
use tree_sitter_c::configuration::select;

let written = select(source, None)?;
let empty = select(source, Some(&[]))?;
let debug = select(source, Some(&["DEBUG", "LEVEL=2", "MAX(a,b)=((a)>(b)?(a):(b))"]))?;
let tree = parser.parse(&debug.view).unwrap();
let lines = debug.view.line_index();
let node = tree.root_node();
let original = &debug.view.source()[node.byte_range()];
let start = lines.point(node.start_byte()).unwrap();
```

With no configuration, `written.view.code()` returns the entire source. Use this view to inspect syntax and
round-trip the file. It has no exclusions and its branches, definitions and tested symbols are empty.

For a selected build, pass symbols to `select(source, Some(symbols))` in Rust or `project(source, symbols)` in
JavaScript. In Rust, `configuration::project(source, symbols)` is shorthand for the former. The list accepts
query answers beginning with `?` and macro definitions written as compiler `-D` arguments.
`NAME` defines `NAME` as `1`, `NAME=` defines it as empty, and `NAME=value` or
`NAME(params)=body` define it as written. An empty list selects a build with no supplied definitions; predefined
macros such as `__STDC_VERSION__` or `__GNUC__` are defined only when supplied. Use `projection.view.source()`,
`.code()` and `.excluded()` to access the source, parser input and masked ranges.

The selector evaluates `#if`, `#ifdef`, `#ifndef`, `#elif`, `#elifdef`, `#elifndef`, `#else` and `#endif` as the C
standard specifies, with `defined`, object-like and function-like macro expansion (including `#`, `##` and
`__VA_OPT__`), and integer arithmetic in `intmax_t` and `uintmax_t`. Identifiers left after expansion evaluate to `0`
and `true` to `1`. Character constants follow GCC on x86-64 Linux, where `char` and `wchar_t` are signed. Active
`#define` and `#undef` directives apply in source order. Included files are not read, so supply the macros a
build gets from them, function-like ones included. Line splices, comments, string and raw string literals and the
`%:` digraph delimit directives as in translation phases 1 to 3, in active and skipped groups alike, so branch
boundaries do not depend on the build.

To answer individual compiler queries, include entries such as `?__has_include(<stdio.h>)` or
`?__has_embed("data.bin" limit(4))=2` in the symbols list. The optional value is an unsigned 64-bit decimal
integer and defaults to 1. Other queries yield 0. An explicit macro definition such as `__has_include(x)=1`
takes precedence for all operands. Invoking any other undefined name fails selection.

Use the expanded operand in each answer. Literal header names and strings stay intact, and embed parameters
expand like the rest of the condition. The selector matches embed parameters as tokens with balanced
parentheses. The compiler checks their meaning, including whether a `limit` expression is valid.
Copy a `?` entry from `external_symbols` to answer the exact query in
another build. The last answer for a query wins. Even a zero answer makes its operator visible to `defined`
and `#ifdef`. The standard operators `__has_include`, `__has_embed` and `__has_c_attribute` are always visible.

The selector masks conditional directives and inactive text with spaces, preserving line breaks and UTF-8 byte
offsets. Other active directives, including `#define`, `#undef` and `#include`, stay in the view, and `definitions`
lists the active `#define` and `#undef` lines. For each branch, `branches` holds the index of the first branch of its
group, its directive line (excluding the terminator), condition (absent for `#else`), body and selection. The body
stops at the next alternative or closing directive. Nested bodies overlap their parents.

`tested_symbols` (`testedSymbols` on the Web) collects the names consulted for that build, including
locally defined names. `external_symbols` (`externalSymbols` on the Web) contains expanded queries and names read
from the supplied configuration before a local override. Evaluate each candidate build with its own symbols and retain those symbols
with its results. Further builds can consult new symbols, and a different value of a name already read can select
other branches. Keep masked ranges intact when formatting and validate edits in every affected build before writing
them back.

The npm package includes an optional WebAssembly module built from the same Rust selector.
In a browser, serve its Wasm next to the JavaScript module or supply its URL to the initializer.
In Node.js, initialize it with the bytes.

```js
import { readFile } from 'node:fs/promises';

import { initSync, project } from '@willbooster/tree-sitter-c/configuration/index.js';

const url = import.meta.resolve('@willbooster/tree-sitter-c/configuration/index_bg.wasm');
initSync({ module: await readFile(new URL(url)) });
const written = project(source);
const empty = project(source, []);
const debug = project(source, ['DEBUG', 'LEVEL=2']);
const tree = parser.parse(debug.code);
const startByte = debug.byteOffsets[tree.rootNode.startIndex];
```

In JavaScript, `written.excluded` is `undefined`. A selected build has an array of excluded ranges and a Boolean
`active` on each branch. Web Tree-sitter uses UTF-16 indices. Use `byteOffsets` for both endpoints before slicing
UTF-8 bytes. All ranges are half-open offsets in the original UTF-8 text. `lineStarts` and Rust's `line_index()` count
CRLF as one break and also recognize CR, LF, NEL, LS and PS. Parser rows count only LF.

## Development

```sh
mise install
bun install --frozen-lockfile
bun run test/ci-setup # installs Chromium for the browser test
bun run build/ci
bun run test
script/parse-examples
cargo test
```

The scripts and tests generate, build, test, and parse with `script/tree-sitter`, the tree-sitter CLI of the
WillBooster/tree-sitter runtime version locked in `Cargo.lock`, since the generator and the runtime of upstream's CLI are
not the ones this package ships with. Its first run downloads that CLI from the runtime's GitHub Release, or builds it
with `cargo` (whose build runs the CMake that `mise.toml` pins) when the download fails or the release has no binary that runs here. Run other CLI commands through it as
well (e.g. `script/tree-sitter parse file.c`).

After changing a grammar or `tree-sitter.json`, whose metadata the parser embeds, run `bun run generate` and commit `src/`.
`bun run build-wasm`, `bun run build/ci`, and the release build regenerate the parsers before compiling them.

`bun run test` runs:

- the corpus in `test/corpus`, with the native build and with the Wasm build (the first run downloads the WASI SDK);
- a check that the real-world C files in `examples/`, the checked-in ones and those of the cloned repositories, fail to
  parse exactly as listed in `script/known-failures.txt`. Many of the listed files use preprocessor conditionals or
  macros that tree-sitter parses without expanding them. `script/known-misparses.txt` adds the files that parse without
  errors but need a preprocessing form the grammar does not support; after a grammar change that supports the form,
  or a pin change that moves or deletes a listed file, edit that list by hand before regenerating. The first run clones the repositories. The example
  repositories are pinned to commits in `script/parse-examples`. After a grammar change or a moved pin alters that
  list, `script/parse-examples` rewrites it; review its diff before committing;
- a performance check (`test/unit/performance.test.ts`) that recovering from an error on each line takes linear
  time, since consumers parse files while they are being edited. It loads the Wasm build through
  @willbooster/web-tree-sitter, which `bun run build/ci` rebuilds after regenerating the parser;
- a check (`test/unit/runtimeVersion.test.ts`) that `@willbooster/web-tree-sitter` in `package.json` and
  `willbooster-tree-sitter` in `Cargo.lock` are the same version, since the Wasm tests run on the former and the Rust
  tests, the fuzzer, and the CLI on the latter;
- tests that load the Wasm build with @willbooster/web-tree-sitter in Chromium (`test/e2e/browser.test.ts`) and in
  Cloudflare Workers with and without Node.js compatibility (`test/e2e/workers.test.ts`).

The tests and `script/parse-examples` compile the parser into `.tmp/tree-sitter-lib` rather than the CLI's cache shared
by every checkout.

CI also runs these tests on Linux arm64, where the Rust binding compiles the parser natively, and fuzzes the
parser with libFuzzer and sanitizers (`.github/workflows/robustness.yml`).

### References

- The grammar was originally adapted from [this C99 grammar](http://slps.github.io/zoo/c/iso-9899-tc3.html).
- [C23 working draft N3220](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n3220.pdf) and
  [C11 working draft N1570](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf).
