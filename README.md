# @willbooster/tree-sitter-c

[![npm version](https://img.shields.io/npm/v/@willbooster/tree-sitter-c.svg)](https://www.npmjs.com/package/@willbooster/tree-sitter-c)
[![license](https://img.shields.io/npm/l/@willbooster/tree-sitter-c.svg)](https://www.npmjs.com/package/@willbooster/tree-sitter-c)
[![Test](https://github.com/WillBooster/tree-sitter-c/actions/workflows/test.yml/badge.svg)](https://github.com/WillBooster/tree-sitter-c/actions/workflows/test.yml)
[![Test rust](https://github.com/WillBooster/tree-sitter-c/actions/workflows/test-rust.yml/badge.svg)](https://github.com/WillBooster/tree-sitter-c/actions/workflows/test-rust.yml)
[![semantic-release](https://img.shields.io/badge/%20%20%F0%9F%93%A6%F0%9F%9A%80-semantic--release-e10079.svg)](https://github.com/semantic-release/semantic-release)
[![wbfy](https://img.shields.io/badge/wbfy-22.1.1-1e90ff.svg)](https://github.com/WillBooster/shared/tree/main/packages/wbfy)
[![crates.io](https://img.shields.io/crates/v/willbooster-tree-sitter-c.svg)](https://crates.io/crates/willbooster-tree-sitter-c)

C grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter), forked from
[tree-sitter/tree-sitter-c](https://github.com/tree-sitter/tree-sitter-c). We are grateful
to its authors and contributors. This is not an official release of that project.

This fork fixes parsing bugs and raises conformance with the ISO C standard
([C23 working draft N3220](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n3220.pdf)).

## Support Scope

This fork maintains only full parsing: valid input yields a correct tree, and invalid input yields `ERROR` or `MISSING`
nodes without crashing, hanging, or taking more than linear time. No queries (highlights, locals, injections, tags) are shipped. Node types, field names, and
the trees that error recovery produces may change; such changes are released as new major versions.

## Usage

The npm package ships `tree-sitter-c.wasm` for
[@willbooster/web-tree-sitter](https://www.npmjs.com/package/@willbooster/web-tree-sitter) version 23.1.0 or later within 23.x, which runs in Node.js, Bun, browsers, and Cloudflare Workers. The parser carries the ABI number of the WillBooster/tree-sitter generator (`0x5742000e`), so it loads only with that runtime; upstream tree-sitter runtimes reject it. In Node.js and Bun, load the grammar from its path:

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
The scanner sources include `scanner.c`, `pragma.h`, `identifier.h`, `keywords.h`, `functionMacro.h`,
`conditionalMacro.h`, `emptyDirectives.h`, `directiveFacts.h`, `directiveBuffer.h`, `directiveScan.h`,
`directiveUnits.h`, `macroProof.h`, `objectSuffix.h`, `attributePrefix.h`, and `gnuRawString.h`.

Derived grammars must port the inherited external-token dispatch from `src/scanner.c`.
The headers call `peek_units` and `advance_units` of `TSLexer`, so generate the derived parser with the CLI of
WillBooster/tree-sitter 23.1.0 or later, whose `src/tree_sitter/parser.h` declares them, and run it on that runtime.
Retain `_directive_context`, `preproc_empty`, and `_inferred_auto_context` as extras in their inherited external-token slots. A failed inferred-object lookahead records the physical end of `auto` in the serialized scanner state, so the next scan can try the ordinary declaration guards at the original position.
Append `_preproc_include`, `_preproc_define`, `_preproc_if`, `_preproc_ifdef`, `_preproc_ifndef`, `_preproc_else`,
`_preproc_elif`, `_preproc_elifdef`, `_preproc_elifndef`, `_preproc_endif`, `_preproc_pragma`, and `preproc_directive`
in their inherited slots, and scan `#` directives with `empty_directives_scan_word`, `empty_directives_has_keyword_end`,
and `empty_directives_select_symbol`, which check the logical-line start and keyword-end facts recorded in `EmptyDirectives`.
The shared `unicodeName.h` and `unicodeNameData.h` tables decode C23 named escapes in source macro identifiers. The source-fact pass in `parameterAnnotations.h` records object-like macros with an empty replacement, attributes, a type keyword, or a run of size and type keywords. It also records locally defined function-like macros whose replacement is empty or consists of attributes. The `_known_annotation_call` token recognizes those names when followed by a call in pointer parameters. An empty or attribute-only macro can modify a pointer after its `*` or act as a bare annotation after its object name. Pointer modifiers can include a bracketed attribute after a marker. For example, `int *EMPTY [[gnu::may_alias]]` retains an abstract pointer declarator when `EMPTY` has an empty replacement. When the macro could also modify a pointer, the scanner checks the following suffix before consuming the name. An uninitialized object can end with a sequence of locally defined attribute or empty macros, optionally followed by a recognized annotation call. The index follows active branches whose integer or C23 Boolean guard is known locally. Port `_known_parameter_annotation`, `_known_type_word`, `_known_bit_int` and `_known_empty_macro` together with their declaration scanner dispatch. An object-like alias for `_BitInt` takes its width from the source at the use site. For example, `int VALUE unused` retains `VALUE` as the parameter when `unused` expands to a GNU attribute, and `unsigned WORD x` retains `WORD` in the type when it expands to `int`.

Port the scanner lifecycle functions together with `EmptyDirectives` from `directiveFacts.h` and `emptyDirectives.h`; the source-boundary
facts belong to one full parse and are freed by `empty_directives_release` in scanner destruction. The entry fast path in
`tree_sitter_c_external_scanner_scan` (together with `scan_c_token_spaced_fast`), `only_extras_valid`, `any_preproc_body_valid`,
`can_start_spaced_c_token`, and the `peek_after_ascii_spaces` precheck in `scan_active_tokens` inspect only the inherited external-token slots
and starter characters before `scan_c_token_slow` or token-specific lookahead runs; extend or bypass every one of those predicates for each
external token the derived grammar adds (including unspaced tokens, error-recovery slots, and spaced punctuation or identifier starters), or
those filters will reject the derived tokens before their scanner runs. When the scanner is ready and only extras, conditional markers,
or external directive tokens are valid, dispatch to `scan_extras` first. Otherwise check null-directive consumption before directive-body tokens,
then reject external scans at `empty_directives_at_line_end` unless `PREPROC_NEWLINE` is valid. Pass `empty_directives_skip` and its state through `ConditionalMacroSymbols.skip_empty` and
`empty_context` so declaration lookahead ignores null directives without moving the opening token's range.
Keep preprocessor argument/newline handling ahead of annotation lookahead.
Port `preproc_argument_mode` selection together with `scan_preproc_arg` so tokenized pragmas retain raw bodies.
Append `_gnu_raw_string_body` and `_raw_macro_type_tail` in their inherited enum slots and port their dispatch from `src/scanner.c`.
A derived grammar overriding `raw_string_literal` can keep its own body scanner, but must retain the inherited enum slots.
Keep `_field_qualifier_ifdef` and `_field_qualifier_ifndef` in the external order declared in `grammar.js`, immediately before `_inferred_auto_context`. Set the matching
`qualifier_ifdef` and `qualifier_ifndef` fields on `ConditionalMacroSymbols` for qualifiers after a field type.
Port `_conditional_marker_ifdef`, `_conditional_marker_ifndef`, `_leading_conditional_marker_ifdef`, and
`_leading_conditional_marker_ifndef` with `scan_conditional_macro_after_keyword`. Require `empty_directives_at_start` at the opening
`#` before this dispatch, including after skipped whitespace. The leading pair checks a following type prefix;
when both contexts are valid, choose the leading role if its type proof succeeds, otherwise use the valid
post-type role. Each token consumes only its opening directive keyword; the directive body, closing directive and following prefix are lookahead. Keep this dispatch ahead of
the function-annotation guards and fall back to the inherited directive token when the marker proof fails.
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
The helper shares pragma dispatch with annotation guards. Copy `functionMacro.h`, `macroProof.h`, `objectSuffix.h`, `attributePrefix.h`, and `pragma.h`
when porting this dispatch. Later pragma lookahead must preserve the zero-width token end.

The C scanner owns its `MacroProofMemo` instances for one full parse and frees them on scanner destruction.
Pass the braced-type memo as `MacroAttributeSymbols.proof_memo` to reuse continuation proofs by physical byte position and lexical state.
Its first-word dispatch stays uncached because it depends on the valid external tokens. The braced-type memo binds to one reserved-word table and trivia callback/context;
a different table or trivia context disables reuse. Derived scanners can leave `proof_memo` unset, or own a memo with the same lifetime.
Supply `suffix_memo` for trailing annotation evidence and `attribute_prefix_memo` for inferred object names, grouped modifiers and bracket attributes. Both reuse results at physical source positions so enclosing declarations can share work with nested ones.
The C scanner supplies `prefix_name` to consult its object-like macro definitions. This callback classifies each spelling at its source position so an empty or attribute-only macro can precede or follow the inferred object name, including within the parentheses of a grouped inferred name. A grouped object before a known suffix can contain a complete declarator, including an array. These source facts need no serialized bytes.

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
The `_proved_inferred_auto` guard selects an inferred declaration when a named object declarator reaches its initializer, directly or through a sequence of calls and attributes. Parentheses and C23 bracket attributes can be part of the object declarator.
The ordinary declaration rule accepts GNU attributes on each object. Common typedef spellings such as `size_t` can name arrays, pointers and function pointers in these declarations. The `_trailing_macro_attribute_name` token consumes only the annotation name and preserves its ordinary identifier leaf.
Keep the shared first-word dispatch so a failed lookahead never falls back from an advanced lexer cursor.
When both post-type guards are valid, prefer the continuation suffix so annotation chains remain on their existing path.
First prototype guards check the prototype tail; post-type continuation guards inspect only their own argument group.
Regenerate Unicode and keyword tables from the derived grammar's metadata.
Import `buildIdentifierTables` from `@willbooster/tree-sitter-c/script/buildIdentifierTables.mjs` and pass the text of the generated `src/parser.c` to obtain the C declarations for the identifier ranges and ASCII masks. Define `TREE_SITTER_C_IDENTIFIER_HEADER` and `TREE_SITTER_C_KEYWORDS_HEADER` as quoted header names before including the scanner headers to select the grammar’s own tables. The default headers are `identifier.h` and `keywords.h`. Add the selected header paths to the grammar’s `external-files` in `tree-sitter.json` so the CLI rebuilds its cached parser when either table changes.
The keyword header declares sorted arrays of ASCII strings. Use bytewise `strcmp` order within each array and size
`FUNCTION_MACRO_KEYWORD_MAX_LENGTH` for the longest spelling. The arrays have the following roles.

| Array                                   | Words to include                                                                                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `function_macro_keywords`               | All keyword spellings the scanner must distinguish from annotation names.                                                                                   |
| `function_macro_type_keywords`          | Keywords that introduce a type specifier.                                                                                                                   |
| `function_macro_tagged_type_keywords`   | Type introducers that admit a tag or a braced definition, such as C’s `struct`, `union`, and `enum`.                                                        |
| `function_macro_scalar_type_keywords`   | Scalar primitive tokens recognized by this grammar, including typedef spellings such as `size_t` and `uint32_t` when the grammar treats them as primitives. |
| `function_macro_declaration_modifiers`  | Qualifiers, attributes and calling-convention words in declarations.                                                                                        |
| `function_macro_type_prefix_modifiers`  | Declaration modifiers and storage classes that can precede a type.                                                                                          |
| `function_macro_object_prefix_keywords` | Built-in type words, size modifiers, declaration modifiers, storage classes and typedef introducers that can start an object declaration.                   |
| `function_macro_group_modifiers`        | Modifiers or type introducers whose following parenthesized group belongs to the same specifier.                                                            |

The primitive keyword data shared by grammar generation and object-prefix classification is in `src/grammarKeywords.cjs`.
The `_preproc_function_name` token ends before splices used to determine adjacency, so the `_preproc_lparen`
scanner must skip those splices again to reach `(`.

When the braced annotation guard is available, the first unquoted opening brace in an argument group selects
`_braced_function_attribute_start`. The grammar then parses the braced argument. A trailing annotation call can
need evidence beyond its argument list. For example, the object-suffix scanner balances the braces and parentheses in
`NOTE(({ int n = 1; n; })) __attribute__((unused))` to reach the GNU attribute. A following C23 bracket attribute
or initializer can also establish the suffix. The argument grammar handles compound literals, inline types,
aggregate initializers, and GNU statement expressions. Braced arguments and macro annotations on proved object declarators also accept named
parameter declarations such as `register int a[sizeof(struct { int m; })]` and `int (*callback)(void)`. Quoted punctuation and comments remain literal content. Semicolons and preprocessing directives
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

When two braced macro calls appear next to each other in an object declaration, either can supply the expanded name. The macro definitions determine which call supplies it.

A proved braced macro call can also supply a declarator. Its `function_declarator` keeps the macro name in `declarator`
and the structural argument group in `parameters`, so a physical semicolon, comma, initializer or function body
terminates that role without absorbing the next declaration or statement. Retain this guarded alternative and its
`_declarator` supertype alias in custom declaration-item and function-definition builders. Derived grammars with
constructor syntax keep their ordinary constructor preference; use guarded macro-call initializer/body alternatives
where that ordinary route cannot complete. A braced macro declarator can carry an assembler name and GNU attributes after its argument group. A locally defined empty or attribute-only macro can follow the braced call on either path. A following object name uses the annotation alternative. Normal and old-style GNU nested
function definitions retain the same guarded/marked type and annotation alternatives as top-level definitions. Macro calls and
marked function headers remain structural; they do not resolve preprocessing or name bindings.

Annotation declarations use `_macro_modified_declaration`, `_macro_declaration_specifiers`,
`_macro_declaration_declarator`, and `_header_preproc_item`. Adapt these rules alongside public declaration/type
overrides when extending C. Keep `_macro_only_declaration` as a complete semicolon-terminated item in header, block and for-declaration contexts. Allow
`_macro_declaration_specifiers` in function definitions so their bodies stay attached. The annotation declarator uses
`function_declarator` to retain trailing macro calls.
When overriding header declarations, retain the ordinary `_declaration_declarators` list. Its uninitialized
and initialized items share `_gnu_attributed_declarator`, which attaches the suffix to a complete
`_trailing_macro_object_declarator`. Keep the initializer alternatives in `_gnu_attributed_init_declarator`
when overriding how individual items parse.

Conditional declaration markers support an `#ifdef` or `#ifndef` block containing one marker identifier or a single-word type qualifier,
followed by `#endif` and a declaration prefix. Comments, blank lines and line splices in trivia are accepted.
Leading markers require a builtin type, or a type alias followed by another identifier or `*`; declaration
modifiers alone do not establish a type. The scanner recognizes grouped modifiers, pragma operators and bracket attributes while locating the type.
Balanced attribute arguments can contain compound literals and aggregate declarations.
EOF, another directive and adjacent marker blocks retain ordinary preprocessor parsing. The scanner does not infer whether a conditional identifier expands to a type or annotation.

Normal and old-style pointer declarators and typedef type prefixes also accept conditional markers. Post-type
markers use `_conditional_declaration`, `_conditional_function_definition`, and
`_conditional_old_style_function_definition`; adapt these header rules when overriding declarations or function
definitions. The conditional remains a direct `preproc_ifdef` child of its annotated declaration or pointer,
with its physical directive range. Tag-only declarations retain their top-level tag node without inventing a
declarator. The marker identifier has the ordinary `macro_specifier.name` field. A containing function or field starts at its first annotation.
Other conditional forms, multiple-marker bodies, adjacent marker blocks and implicit-int prefixes need separate annotation support.

An assembler name can appear among the attributes and annotation macros following an object declarator.
Once the parser recognizes an object declarator, it attaches the suffix and any initializer to that object, including in a comma-separated declaration.
A literal GNU attribute or a following initializer establishes the suffix for macros with symbolic arguments such as `alignas(CACHE_LINE)`. A trailing call can also stringify preprocessing tokens, as in `SECTION(.data.metrics) __attribute__((used))`. Its argument list keeps the token text in `preproc_arg` when the argument has no C expression or declaration form. Parentheses delimit macro calls; braces and square brackets inside a stringified argument can be unpaired.
A sequence of bare identifiers before a literal attribute can contain a typedef, a declarator name and object-like macros in different positions. The parser recognizes locally defined empty or attribute-only markers around the name, including after a typedef spelling and before the object declarator. Known markers can interleave with attributes following a field, typedef or grouped parameter declarator. Qualifiers and declaration attributes can precede a known post-type marker. Other bare words may require definitions from a header to identify the expanded name. For example, with `EMPTY` defined locally as empty, `auto candidate EMPTY EXTERNAL __attribute__((used)) = 5;` can define either `candidate` or `EXTERNAL`. The parser gives `candidate` the type position and `EXTERNAL` the initialized name in this spelling.
A typedef name followed by a parenthesized object name can also match a macro type. In `T (x) __attribute__((used)) ALIGN(N) = 1;`, the parser reads `T (x)` as the type and `ALIGN(N)` as the declarator being initialized.

For a macro-only suffix on an uninitialized object, the scanner checks the first argument token after any initial parentheses.
It recognizes numbers, string and character literals, GNU raw-string encoding prefixes, and commas.
Comments and whitespace may separate the tokens. The remaining arguments use the structural annotation-argument grammar.

In Rust, depend on the [crate](https://crates.io/crates/willbooster-tree-sitter-c) and on
[willbooster-tree-sitter](https://crates.io/crates/willbooster-tree-sitter), the runtime this package is tested and
fuzzed with, at 23.1 or later within 23.x (`Cargo.lock` records the exact version):

```sh
cargo add willbooster-tree-sitter@23.1 --rename tree-sitter
cargo add willbooster-tree-sitter-c --rename tree-sitter-c
```

```rust
let mut parser = tree_sitter::Parser::new();
parser.set_language(&tree_sitter_c::LANGUAGE.into())?;
```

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

`bun run generate` records a fresh generation profile from the applicable `test/corpus` cases and Git-tracked
files in `examples/`, then generates compact parser tables. The parser also embeds metadata from `tree-sitter.json`. After changing a grammar,
`tree-sitter.json`, a corpus case, or a tracked example,
regenerate and commit `src/`. Stage added or removed examples with `git add -A examples` before generation so the profile uses the intended file list.
Profiles in `.tmp/generation-profiles/` are temporary and must not be committed. `bun run build-wasm`, `bun run build/ci`,
and the release build regenerate the parsers before compiling them.

`bun run test` runs:

- the corpus in `test/corpus`, with the native build and with the Wasm build (the first run downloads the WASI SDK);
- a check that the real-world C files in `examples/`, the checked-in ones and those of the cloned repositories, fail to
  parse exactly as listed in `script/known-failures.txt`. Many of the listed files use preprocessor conditionals or
  macros that tree-sitter parses without expanding them. The first run clones the repositories. The example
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

CI also runs these tests on Linux arm64 and macOS, where the Rust binding compiles the parser natively, and fuzzes the
parser with libFuzzer and sanitizers (`.github/workflows/robustness.yml`).

### References

- The grammar was originally adapted from [this C99 grammar](http://slps.github.io/zoo/c/iso-9899-tc3.html).
- [C23 working draft N3220](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n3220.pdf) and
  [C11 working draft N1570](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf).
