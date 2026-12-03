/**
 * @file C grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

// @ts-check

// Tree-sitter injects its DSL before loading this CommonJS grammar.
const { grammar, alias, choice, field, optional, prec, repeat, repeat1, reserved, seq, sym, token } =
  /** @type {typeof globalThis & typeof import('./types/treeSitterDsl')} */ (globalThis);

// oxlint-disable-next-line unicorn/prefer-module -- Tree-sitter loads this grammar as CommonJS.
const { primitiveTypeKeywords } = require('./src/grammarKeywords.cjs');

const C17_IDENTIFIER_START =
  /[\u{A8}\u{AA}\u{AD}\u{AF}\u{B2}-\u{B5}\u{B7}-\u{BA}\u{BC}-\u{BE}\u{C0}-\u{D6}\u{D8}-\u{F6}\u{F8}-\u{FF}\u{100}-\u{2FF}\u{370}-\u{167F}\u{1681}-\u{180D}\u{180F}-\u{1DBF}\u{1E00}-\u{1FFF}\u{200B}-\u{200D}\u{202A}-\u{202E}\u{203F}-\u{2040}\u{2054}\u{2060}-\u{206F}\u{2070}-\u{20CF}\u{2100}-\u{218F}\u{2460}-\u{24FF}\u{2776}-\u{2793}\u{2C00}-\u{2DFF}\u{2E80}-\u{2FFF}\u{3004}-\u{3007}\u{3021}-\u{302F}\u{3031}-\u{303F}\u{3040}-\u{D7FF}\u{F900}-\u{FD3D}\u{FD40}-\u{FDCF}\u{FDF0}-\u{FE1F}\u{FE30}-\u{FE44}\u{FE47}-\u{FFFD}\u{10000}-\u{1FFFD}\u{20000}-\u{2FFFD}\u{30000}-\u{3FFFD}\u{40000}-\u{4FFFD}\u{50000}-\u{5FFFD}\u{60000}-\u{6FFFD}\u{70000}-\u{7FFFD}\u{80000}-\u{8FFFD}\u{90000}-\u{9FFFD}\u{A0000}-\u{AFFFD}\u{B0000}-\u{BFFFD}\u{C0000}-\u{CFFFD}\u{D0000}-\u{DFFFD}\u{E0000}-\u{EFFFD}]/u;
const C17_IDENTIFIER_CONTINUE =
  /[\u{A8}\u{AA}\u{AD}\u{AF}\u{B2}-\u{B5}\u{B7}-\u{BA}\u{BC}-\u{BE}\u{C0}-\u{D6}\u{D8}-\u{F6}\u{F8}-\u{FF}\u{100}-\u{167F}\u{1681}-\u{180D}\u{180F}-\u{1FFF}\u{200B}-\u{200D}\u{202A}-\u{202E}\u{203F}-\u{2040}\u{2054}\u{2060}-\u{206F}\u{2070}-\u{218F}\u{2460}-\u{24FF}\u{2776}-\u{2793}\u{2C00}-\u{2DFF}\u{2E80}-\u{2FFF}\u{3004}-\u{3007}\u{3021}-\u{302F}\u{3031}-\u{303F}\u{3040}-\u{D7FF}\u{F900}-\u{FD3D}\u{FD40}-\u{FDCF}\u{FDF0}-\u{FE44}\u{FE47}-\u{FFFD}\u{10000}-\u{1FFFD}\u{20000}-\u{2FFFD}\u{30000}-\u{3FFFD}\u{40000}-\u{4FFFD}\u{50000}-\u{5FFFD}\u{60000}-\u{6FFFD}\u{70000}-\u{7FFFD}\u{80000}-\u{8FFFD}\u{90000}-\u{9FFFD}\u{A0000}-\u{AFFFD}\u{B0000}-\u{BFFFD}\u{C0000}-\u{CFFFD}\u{D0000}-\u{DFFFD}\u{E0000}-\u{EFFFD}]/u;

const PREC = {
  PAREN_DECLARATOR: -10,
  ATTRIBUTED_INITIALIZER: 2,
  ASSIGNMENT: -2,
  CONDITIONAL: -1,
  DEFAULT: 0,
  LOGICAL_OR: 1,
  LOGICAL_AND: 2,
  INCLUSIVE_OR: 3,
  EXCLUSIVE_OR: 4,
  BITWISE_AND: 5,
  EQUAL: 6,
  RELATIONAL: 7,
  OFFSETOF: 8,
  SHIFT: 9,
  ADD: 10,
  MULTIPLY: 11,
  CAST: 12,
  SIZEOF: 13,
  UNARY: 14,
  CALL: 15,
  FIELD: 16,
  SUBSCRIPT: 17,
};
const DECLARATOR_FALLBACK_PRECEDENCE = PREC.PAREN_DECLARATOR - 1;

/** @type {[string, number][]} */
const BINARY_OPERATORS = [
  ['+', PREC.ADD],
  ['-', PREC.ADD],
  ['*', PREC.MULTIPLY],
  ['/', PREC.MULTIPLY],
  ['%', PREC.MULTIPLY],
  ['||', PREC.LOGICAL_OR],
  ['&&', PREC.LOGICAL_AND],
  ['|', PREC.INCLUSIVE_OR],
  ['^', PREC.EXCLUSIVE_OR],
  ['&', PREC.BITWISE_AND],
  ['==', PREC.EQUAL],
  ['!=', PREC.EQUAL],
  ['>', PREC.RELATIONAL],
  ['>=', PREC.RELATIONAL],
  ['<=', PREC.RELATIONAL],
  ['<', PREC.RELATIONAL],
  ['<<', PREC.SHIFT],
  ['>>', PREC.SHIFT],
];

const typeofKeywords = ['typeof', 'typeof_unqual', '__typeof__', '__typeof', '__typeof_unqual', '__typeof_unqual__'];

const LINE_SPLICE = /\\(?:\r\n?|\n\r?)/;
const SPLICES = `(?:${LINE_SPLICE.source})*`;
const UCN = String.raw`\\${SPLICES}(?:u(?:${SPLICES}[0-9a-fA-F]){4}|U(?:${SPLICES}[0-9a-fA-F]){8}|u${SPLICES}\{(?:${SPLICES}[0-9a-fA-F])+${SPLICES}\}|N${SPLICES}\{(?:${SPLICES}[A-Z0-9 -])+${SPLICES}\})`;
const LINE_COMMENT = seq('/', repeat(LINE_SPLICE), '/', repeat(choice(/[^\\\r\n]/, '\\', LINE_SPLICE)));
const COMMENT_SPLICES = repeat(seq('\\', /[\r\n]/));
const COMMENT_ESCAPE = seq('\\', /[^\r\n*]/);
const BLOCK_COMMENT_STARS = seq(
  '*',
  repeat(
    choice(
      seq(COMMENT_SPLICES, choice('*', String.raw`\*`)),
      seq(COMMENT_SPLICES, '\\\r', '\n'),
      seq(COMMENT_SPLICES, '\\\n', '\r')
    )
  )
);
const BLOCK_COMMENT_NONCLOSING = choice(
  /[^/*\\]/,
  COMMENT_ESCAPE,
  seq(COMMENT_SPLICES, '\\\r', choice(/[^/*\\\n]/, COMMENT_ESCAPE)),
  seq(COMMENT_SPLICES, '\\\n', choice(/[^/*\\\r]/, COMMENT_ESCAPE))
);
const BLOCK_COMMENT = seq(
  '/',
  repeat(LINE_SPLICE),
  '*',
  /[^*]*/,
  repeat(seq(BLOCK_COMMENT_STARS, BLOCK_COMMENT_NONCLOSING, /[^*]*/)),
  BLOCK_COMMENT_STARS,
  COMMENT_SPLICES,
  '/'
);
const PRAGMA_SPACING = repeat(choice(/\s/, /\\(?:\r\n?|\n\r?)/));
const PREPROC_ARGUMENT = /\S([^/\n]|\/[^*]|\\\r?\n)*/;
const VA_ARG_KEYWORDS = choice('va_arg', '__builtin_va_arg');

// Every keyword of the grammar that `MACRO_CASE_IDENTIFIER` would otherwise spell.
const MACRO_CASE_KEYWORDS = [
  '__int128',
  '__bf16',
  'NULL',
  '__alignof',
  '__alignof__',
  '__asm',
  '__asm__',
  '__attribute',
  '__attribute__',
  '__based',
  '__builtin_available',
  '__builtin_va_arg',
  '__cdecl',
  '__clrcall',
  '__complex__',
  '__declspec',
  '__except',
  '__extension__',
  '__fastcall',
  '__finally',
  '__forceinline',
  '__inline',
  '__inline__',
  '__leave',
  '__ptr32',
  '__ptr64',
  '__restrict',
  '__restrict__',
  '__sptr',
  '__stdcall',
  '__thiscall',
  '__thread',
  '__try',
  '__typeof',
  '__typeof__',
  '__typeof_unqual',
  '__typeof_unqual__',
  '__unaligned',
  '__uptr',
  '__vectorcall',
  '__volatile__',
];
const UPPER_CASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const IDENTIFIER_CHARACTERS = `${UPPER_CASE}abcdefghijklmnopqrstuvwxyz0123456789_`;
const MACRO_CASE_IDENTIFIER = new RegExp(
  `${identifierExcept(
    ['', ...MACRO_CASE_KEYWORDS.filter((keyword) => !keyword.startsWith('__'))],
    `${UPPER_CASE}_`,
    `${UPPER_CASE}0123456789_`
  )}|_${SPLICES}_${identifierExcept(
    MACRO_CASE_KEYWORDS.filter((keyword) => keyword.startsWith('__')).map((keyword) => keyword.slice(2)),
    IDENTIFIER_CHARACTERS,
    IDENTIFIER_CHARACTERS,
    true
  )}`
);

// oxlint-disable-next-line unicorn/prefer-module -- This package is CommonJS, so tree-sitter loads grammar.js as CommonJS.
module.exports = Object.assign(
  prepareCGrammar(
    grammar({
      name: 'c',

      conflicts: ($) => [
        [$._macro_declaration_specifiers, $._guarded_type_specifiers, $._marked_macro_type_specifiers],
        [$._macro_declaration_specifiers, $._declaration_modifiers, $._marked_macro_type_specifiers],
        [
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._guarded_type_specifiers,
          $._marked_macro_type_specifiers,
        ],
        [$._declaration_modifiers, $._empty_declaration],
        [$.type_definition, $._declaration_modifiers, $._empty_declaration],
        [
          $._statement_declaration,
          $._statement_type_definition,
          $._macro_only_declaration,
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
          $._guarded_type_specifiers,
        ],
        [
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
          $._guarded_type_specifiers,
          $._case_body_attributed_statement,
          $._case_label_attributes,
        ],
        [
          $._statement_declaration,
          $._macro_only_declaration,
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
          $._guarded_type_specifiers,
        ],
        [
          $._statement_declaration,
          $._statement_type_definition,
          $._macro_only_declaration,
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
          $._guarded_type_specifiers,
          $._statement_empty_declaration,
        ],
        [
          $._macro_only_declaration,
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
          $._guarded_type_specifiers,
        ],
        [
          $._macro_only_declaration,
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
          $._guarded_type_specifiers,
          $._statement_empty_declaration,
        ],
        [
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
          $._guarded_type_specifiers,
          $.attributed_statement,
          $.case_statement,
        ],
        [$._macro_declaration_specifiers, $._statement_declaration_modifiers, $._guarded_type_specifiers],
        [$._declarator, sym('_braced_macro_function_declarator')],
        [$._declarator, sym('_grouped_object_declarator')],
        [
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._guarded_type_specifiers,
          $.attributed_statement,
          $.case_statement,
        ],
        [$._sized_bit_int_type_name, $._sized_bit_int_specifier],
        [$.type_specifier, $._type_name_specifier, $._sized_bit_int_type_name, $._sized_bit_int_specifier],
        [$._declaration_modifiers, $.type_descriptor],
        [$.type_specifier, $._type_name_specifier, $.macro_specifier],
        [$.type_specifier, $._type_name_specifier, $.expression, $.macro_specifier],
        [$.type_specifier, $._type_name_specifier, $.expression, $.macro_type_specifier],
        [$.type_specifier, $._type_name_specifier, $._sized_type_name, $.sized_type_specifier],
        [$._sized_type_name, $._sized_bit_int_type_name, $.sized_type_specifier, $._sized_bit_int_specifier],
        [$._sized_type_name, $.sized_type_specifier],
        [$.storage_class_specifier, $.type_specifier, $._type_name_specifier, $.expression],
        [$.storage_class_specifier, $.type_specifier, $._type_name_specifier],
        [$.type_specifier, $._type_name_specifier, $.expression, $.va_arg_expression, $.macro_type_specifier],
        [$.type_specifier, $._type_name_specifier],
        [$.type_specifier, $._type_name_specifier, $.expression],
        [$._known_annotation_type_specifier, $.sized_type_specifier],
        [$._known_annotation_type_specifier, $._sized_bit_int_specifier],
        [$._declaration_macro_attribute_arguments, $._variadic_macro_type_specifier],
        [$._declaration_macro_attribute_arguments, $.macro_type_specifier],
        [$._annotation_type_specifier, $.macro_specifier],
        [$._macro_attribute_specifier, $._braced_leading_macro_attribute_specifier],
        [$._annotation_type_specifier, $.sized_type_specifier],
        [$._annotation_type_specifier, $._sized_bit_int_specifier],
        [$._bare_initializer_type, $._annotation_type_specifier, $.type_specifier],
        [$._bare_initializer_type, $._annotation_type_specifier, $.type_specifier, $.macro_specifier],
        [$._annotation_type_specifier, $.type_specifier, $.macro_specifier],
        [$._annotation_type_specifier, $.type_specifier, $.expression, $.macro_specifier],
        [$.type_definition, $._annotation_type_specifier, $.type_specifier, $.sized_type_specifier],
        [$.type_definition, $._annotation_type_specifier, $.type_specifier, $._sized_bit_int_specifier],
        [$.type_definition, $._annotation_type_specifier, $.type_specifier],
        [$._statement_type_definition, $._annotation_type_specifier, $.type_specifier, $.sized_type_specifier],
        [$._statement_type_definition, $._annotation_type_specifier, $.type_specifier, $._sized_bit_int_specifier],
        [$._statement_type_definition, $._annotation_type_specifier, $.type_specifier],
        [$._annotation_type_specifier, $.type_specifier, $.sized_type_specifier],
        [$._annotation_type_specifier, $.type_specifier, $._sized_bit_int_specifier],
        [$._annotation_type_specifier, $.type_specifier, $.expression],
        [$._annotation_type_specifier, $.type_specifier],
        [
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
          $._case_body_attributed_statement,
          $._case_label_attributes,
        ],
        [$._statement_declaration, $._macro_declaration_specifiers, $._statement_declaration_modifiers],
        [
          $._statement_declaration,
          $._statement_type_definition,
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
          $._statement_empty_declaration,
        ],
        [
          $._statement_declaration,
          $._statement_type_definition,
          $._macro_declaration_specifiers,
          $._statement_declaration_modifiers,
        ],
        [$._macro_declaration_specifiers, $._statement_declaration_modifiers, $._statement_empty_declaration],
        [$._macro_declaration_specifiers, $._statement_declaration_modifiers],
        [$._macro_declaration_specifiers, $._statement_declaration_modifiers, $.attributed_statement, $.case_statement],
        [$._bare_initializer_type, $.macro_specifier],
        [$.declaration, $._declaration_modifiers, $._marked_macro_type_specifiers],
        [$._bare_initializer_type, $.type_specifier, $.macro_specifier],
        [$._bare_initializer_type, $.type_specifier, $.macro_type_specifier],
        [$._bare_initializer_type, $.type_specifier],
        [$._guarded_macro_type_specifier, $.type_specifier],
        [$._macro_declaration_specifiers, $._guarded_type_specifiers],
        [$.declaration, $._macro_declaration_specifiers, $._guarded_type_specifiers, $._marked_macro_type_specifiers],
        [$._macro_only_declaration, $._macro_declaration_specifiers, $._guarded_type_specifiers],
        [$.declaration, $._macro_declaration_specifiers, $._declaration_modifiers, $._marked_macro_type_specifiers],
        [
          $.declaration,
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._guarded_type_specifiers,
          $._marked_macro_type_specifiers,
        ],
        [$._declaration_modifiers, $._marked_macro_type_specifiers],
        [$.declaration, $._macro_declaration_specifiers, $._declaration_modifiers],
        [$.declaration, $._macro_declaration_specifiers, $._declaration_modifiers, $._guarded_type_specifiers],
        [
          $.declaration,
          $.type_definition,
          $._macro_only_declaration,
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._guarded_type_specifiers,
          $._statement_empty_declaration,
        ],
        [
          $._macro_only_declaration,
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._guarded_type_specifiers,
          $._empty_declaration,
          $._statement_empty_declaration,
        ],
        [
          $._macro_only_declaration,
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._guarded_type_specifiers,
        ],
        [
          $._macro_only_declaration,
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._guarded_type_specifiers,
          $._statement_empty_declaration,
        ],
        [$._macro_attribute_specifier, $.type_specifier, $.macro_type_specifier],
        [$.type_specifier, $.macro_type_specifier, $._variadic_macro_type_specifier],
        [$._macro_declaration_specifiers],
        [$._macro_attribute_argument_list, $.macro_type_specifier],
        [
          $._macro_attribute_specifier,
          $._braced_leading_macro_attribute_specifier,
          $.type_specifier,
          $.macro_type_specifier,
          $._variadic_macro_type_specifier,
        ],
        [$.declaration, $._declaration_modifiers, $._guarded_type_specifiers],
        [$._declaration_modifiers, $._guarded_type_specifiers],
        // Required by derived C++ declarations although unnecessary in C alone.
        [
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._guarded_type_specifiers,
          $._empty_declaration,
          $._statement_empty_declaration,
        ],
        [$._macro_declaration_specifiers, $._declaration_modifiers, $._guarded_type_specifiers],
        // Required by derived C++ declarations although unnecessary in C alone.
        [
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._guarded_type_specifiers,
          $._statement_empty_declaration,
        ],
        [$._string, $._raw_string_type_argument],
        [
          $._conditional_function_specifiers,
          $._declaration_specifiers,
          $._empty_declaration,
          $._statement_empty_declaration,
        ],
        [$._empty_declaration, $._statement_empty_declaration],
        [
          $.declaration,
          $.type_definition,
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._statement_empty_declaration,
        ],
        [
          $._macro_declaration_specifiers,
          $._declaration_modifiers,
          $._empty_declaration,
          $._statement_empty_declaration,
        ],
        [$._conditional_function_specifiers, $._declaration_specifiers, $._statement_empty_declaration],
        [$._macro_declaration_specifiers, $._declaration_modifiers, $._statement_empty_declaration],
        [$.macro_specifier, $._type_name_specifier],
        [$._type_name_specifier, $.expression, $.va_arg_expression, $.macro_type_specifier],
        [$._type_name_specifier, $.expression],
        [$._type_name_specifier, $.expression, $.macro_type_specifier],
        [$._type_name_specifier, $.macro_type_specifier],
        [$._type_name_specifier, $._sized_type_name],
        [$._type_name_specifier, $._sized_bit_int_type_name],
        [$._sized_type_name],
        [$._sized_bit_int_type_name],
        [$._sized_type_name, $._sized_bit_int_type_name],
        [$.storage_class_specifier, $._type_name_specifier],
        [$._compound_literal_storage_class_specifier, $._type_name_specifier],
        [$._sized_type_identifier, $._enum_underlying_type],
        [$.type_specifier, $._sized_type_identifier, $.macro_specifier],
        [$.type_specifier, $._sized_type_identifier],
        [$._sized_type_identifier, $.macro_specifier],
        [$.declaration, $._declaration_modifiers],
        [$.type_definition, $.type_specifier],
        [$._macro_declaration_specifiers, $._declaration_modifiers, $.attributed_statement, $.case_statement],
        [$.macro_specifier, $._type_declarator],
        [$.macro_specifier, $._field_declarator],
        [$.macro_specifier, $._declarator],
        [$.macro_specifier, $._declarator, $.attributed_declarator, $.type_specifier],
        [sym('_trailing_macro_attribute_specifier'), sym('_proved_preproc_macro_name')],
        [sym('_object_macro_attribute'), sym('_proved_preproc_macro_name')],
        [sym('_object_macro_attribute'), sym('_preproc_macro_name')],
        [$._asm_string_macro_call, $._preproc_macro_name],
        [$._trailing_macro_pointer_declarator],
        [$._declarator, $.attributed_declarator, $.macro_specifier],
        [$._type_declarator, $.attributed_type_declarator, $.macro_specifier],
        [$._field_declarator, $.attributed_field_declarator, $.macro_specifier],
        [$._trailing_macro_object_declarator, $._declarator, $.attributed_declarator, $.macro_specifier],
        [$._trailing_macro_object_declarator, $._declarator, $.attributed_declarator],
        [$.macro_specifier, $._trailing_macro_object_declarator],
        [$._trailing_macro_object_declarator, $._declarator],
        [$._trailing_macro_object_declarator, $._declaration_declarator],
        [$._trailing_macro_object_declarator, $._macro_declaration_declarator],
        [$._statement_type_definition, $.type_specifier, $.sized_type_specifier],
        [$._statement_type_definition, $.type_specifier, $._sized_bit_int_specifier],
        [$.type_definition, $.type_specifier, $.sized_type_specifier],
        [$.type_definition, $.type_specifier, $._sized_bit_int_specifier],
        [$._type_declarator, $.sized_type_specifier],
        [$._type_declarator, $.sized_type_specifier, $._sized_bit_int_specifier],
        [$.macro_specifier, $.expression],
        [$.macro_specifier, $.type_specifier],
        [$._macro_declaration_specifiers, $._declaration_modifiers],
        [$.preproc_include_argument],
        [$._preproc_include_token, $.preproc_argument_list],
        [$._preproc_include_path, $.preproc_include_argument],
        [$.compound_statement, $.initializer_list],
        [$.comma_expression, $._initializer_element],
        [$.comma_expression, $.initializer_pair],
        [$._block_item, $._initializer_directive],
        [sym('preproc_if_in_statement'), sym('preproc_if_in_initializer_list')],
        [sym('preproc_ifdef_in_statement'), sym('preproc_ifdef_in_initializer_list')],
        [sym('preproc_else_in_statement'), sym('preproc_else_in_initializer_list')],
        [sym('preproc_elif_in_statement'), sym('preproc_elif_in_initializer_list')],
        [sym('preproc_elifdef_in_statement'), sym('preproc_elifdef_in_initializer_list')],
        [$.type_specifier, $.expression, $.va_arg_expression, $.macro_type_specifier],
        [$.va_arg_expression, $.expression],
        [$.type_definition, $._declaration_modifiers],
        [$._statement_type_definition, $._statement_declaration_modifiers],
        [$._statement_type_definition, $.type_specifier],
        [$.type_definition, $.type_qualifier, $.extension_expression],
        [$._statement_type_definition, $.type_qualifier, $.extension_expression],
        [$.type_definition, $.type_qualifier],
        [$._statement_type_definition, $.type_qualifier],
        [$._statement_declaration_modifiers, $._statement_empty_declaration],
        [$.declaration, $.storage_class_specifier],
        [$._statement_declaration, $.storage_class_specifier],
        [$.type_specifier, $._declarator],
        [$.type_specifier, $._declarator, $.macro_type_specifier],
        [$.type_specifier, $.expression],
        [$.type_specifier, $.expression, $.macro_type_specifier],
        [$.type_specifier, $.macro_type_specifier],
        [$.type_specifier, $.sized_type_specifier],
        [$.type_specifier, $._sized_bit_int_specifier],
        [sym('_bare_post_type_markers')],
        [sym('_conditional_function_specifiers'), sym('_declaration_specifiers')],
        [sym('_grouped_parameter_declarator'), sym('_named_parameter_declaration')],
        [sym('_grouped_parameter_declarator'), $.parameter_declaration],
        [sym('_bare_post_type_markers'), $.type_specifier],
        [sym('_bare_post_type_markers'), $.macro_specifier],
        [sym('_bare_post_type_markers'), sym('storage_class_specifier')],
        [sym('_type_name_specifier'), sym('sized_type_specifier')],
        [sym('_type_name_specifier'), sym('_sized_type_name'), sym('sized_type_specifier')],
        [sym('_declaration_modifiers'), sym('field_declaration')],
        [sym('_bare_annotation_type'), sym('type_specifier')],
        [
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [sym('_macro_declaration_specifiers'), sym('_declaration_modifiers'), sym('_statement_declaration_modifiers')],
        [
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('attributed_statement'),
          sym('case_statement'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_declaration_modifiers'),
          sym('attributed_statement'),
          sym('case_statement'),
        ],
        [
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_statement_declaration'),
          sym('_statement_type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_statement_declaration'),
          sym('_statement_type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_statement_empty_declaration'),
        ],
        [sym('_sized_type_name'), sym('sized_type_specifier'), sym('_sized_bit_int_specifier')],
        [sym('_bare_annotation_type'), sym('_type_name_specifier')],
        [sym('_type_name_specifier'), sym('_sized_bit_int_specifier')],
        [sym('_type_name_specifier'), sym('_sized_bit_int_type_name'), sym('_sized_bit_int_specifier')],
        [sym('type_definition'), sym('_type_definition_type')],
        [sym('_declaration_modifiers'), sym('_named_parameter_declaration')],
        [sym('_declaration_modifiers'), sym('_named_parameter_declaration'), sym('type_descriptor')],
        [sym('_named_parameter_declaration')],
        [sym('parameter_declaration')],
        [sym('_parameter_pointer_declarator'), sym('type_qualifier')],
        [sym('_declarator'), sym('_parameter_declarator')],
        [sym('_parameter_pointer_declarator')],
        [sym('_grouped_parameter_pointer'), sym('macro_specifier')],
        [sym('_bare_annotation_type'), sym('type_definition')],
        [sym('_bare_annotation_type'), sym('_statement_type_definition')],
        [sym('_declarator'), sym('_grouped_parameter_name')],
        [sym('_declarator'), sym('_grouped_parameter_pointer')],
        [sym('_typedef_annotation'), sym('sized_type_specifier')],
        [sym('_type_declarator'), sym('attributed_type_declarator'), sym('sized_type_specifier')],
        [sym('type_definition'), sym('_type_declarator'), sym('sized_type_specifier')],
        [sym('type_definition'), sym('_type_declarator'), sym('attributed_type_declarator')],
        [sym('_parameter_declarator'), sym('_grouped_parameter_pointer')],
        [
          sym('_grouped_parameter_pointer'),
          sym('_parameter_pointer_declarator'),
          sym('pointer_declarator'),
          sym('abstract_pointer_declarator'),
        ],
        [sym('_grouped_parameter_pointer'), sym('_parameter_pointer_declarator'), sym('pointer_declarator')],
        [sym('_declarator'), sym('_grouped_parameter_name'), sym('type_specifier')],
        [sym('_declarator'), sym('_parameter_declarator'), sym('_grouped_parameter_pointer')],
        [sym('_parameter_macro_argument_list'), sym('parameter_list')],
        [sym('type_specifier'), sym('_type_name_specifier'), sym('macro_type_specifier')],
        [$.sized_type_specifier],
        [$._sized_bit_int_specifier],
        [$.sized_type_specifier, $._sized_bit_int_specifier],
        [$.type_qualifier, $.atomic_type_specifier],
        [$.type_definition, $._type_declarator],
        [$.type_definition, $.sized_type_specifier],
        [$.type_definition, $._sized_bit_int_specifier],
        [$.case_statement],
        [$.enum_specifier],
        [sym('preproc_if_in_enumerator_list'), sym('preproc_if_in_enumerator_list_no_comma')],
        [sym('preproc_ifdef_in_enumerator_list'), sym('preproc_ifdef_in_enumerator_list_no_comma')],
        [sym('preproc_else_in_enumerator_list'), sym('preproc_else_in_enumerator_list_no_comma')],
        [sym('preproc_elif_in_enumerator_list'), sym('preproc_elif_in_enumerator_list_no_comma')],
        [sym('preproc_elifdef_in_enumerator_list'), sym('preproc_elifdef_in_enumerator_list_no_comma')],
        [$.type_specifier, $._old_style_parameter_list],
        [$.parameter_list, $._old_style_parameter_list],
        [$.function_declarator, $._function_declaration_declarator],
        [$.function_declarator, $._parameter_function_declarator],
        [$._parameter_macro_argument_list],
        [$._later_macro_call_expression, $.macro_specifier],
        [$._later_macro_call_expression, $._macro_case_macro_specifier],
        [$._macro_case_attributed_declarator],
        [$._macro_case_parameter_declarator, $._macro_case_attributed_declarator],
        [$._declarator, $._later_macro_call_expression, $.macro_specifier],
        [$._macro_case_macro_specifier, $._macro_case_unattributed_declarator],
        [$._later_macro_call_expression, $._macro_case_macro_specifier, $._macro_case_unattributed_declarator],
        [$._parameter_pointer_declarator, $.pointer_declarator],
        [$._declarator, $._leading_macro_call_expression, $.macro_specifier],
        [$._parameter_pointer_declarator, $.pointer_declarator, $.abstract_pointer_declarator],
        [$._parameter_pointer_declarator, $.abstract_pointer_declarator],
        [$._parameter_declarator, $.macro_specifier],
        [$.pointer_declarator],
        [$.pointer_declarator, $._initialized_declarator],
        [$._initialized_pointer_declarator],
        [$.pointer_field_declarator],
        [$.pointer_type_declarator],
        [$.abstract_pointer_declarator],
        [$._top_level_item, $._top_level_statement],
        [$.type_specifier, $._top_level_expression_statement],
        [$.type_qualifier, $.extension_expression],
        [$.storage_class_specifier, $.type_specifier],
        [$.storage_class_specifier, $.type_specifier, $.expression],
        [$.storage_class_specifier, $.expression],
        [$.attributed_declarator],
        [$.attributed_declarator, $._declarator],
        [$.attributed_declarator, $._declarator, $.type_specifier],
        [$.attributed_field_declarator],
        [$.attributed_field_declarator, $._field_declarator],
        [$.attributed_type_declarator],
        [$.attributed_type_declarator, $._type_declarator],
        [$._declaration_modifiers, $._field_declaration_list_item],
        [$._declaration_specifiers],
        [$._marked_macro_type_specifiers],
        [$._braced_leading_macro_attribute_specifier, $._post_type_macro_attribute_specifier],
        [
          $._annotation_type_specifier,
          $._known_annotation_type_specifier,
          $.type_specifier,
          $._sized_bit_int_specifier,
        ],
        [$._annotation_type_specifier, $._known_annotation_type_specifier, $.type_specifier],
        [$._annotation_type_specifier, $._known_annotation_type_specifier, $.type_specifier, $.sized_type_specifier],
        [$._annotation_type_specifier, $._macro_attribute_suffix, $.macro_type_specifier],
        [$._annotation_type_specifier, $.macro_type_specifier],
        [$._known_annotation_type_specifier, $.type_specifier, $.sized_type_specifier],
        [$._known_annotation_type_specifier, $.type_specifier, $._sized_bit_int_specifier],
        [$._known_annotation_type_specifier, $.type_specifier],
      ],

      externals: () => [
        sym('pragma_operator'),
        sym('preproc_arg'),
        sym('_preproc_newline'),
        sym('_preproc_lparen'),
        sym('_preproc_directive_arg'),
        sym('_preproc_function_name'),
        sym('_function_attribute_start'),
        sym('_post_type_function_attribute_start'),
        sym('_post_type_function_attribute_suffix'),
        sym('_trailing_macro_attribute_name'),
        sym('_conditional_marker_ifdef'),
        sym('_conditional_marker_ifndef'),
        sym('_leading_conditional_marker_ifdef'),
        sym('_leading_conditional_marker_ifndef'),
        sym('_gnu_raw_string_body'),
        sym('_raw_macro_type_tail'),
        sym('_braced_function_attribute_start'),
        sym('_braced_macro_type_start'),
        sym('_proved_inferred_auto'),
        sym('_directive_context'),
        sym('preproc_empty'),
        sym('_preproc_include'),
        sym('_preproc_define'),
        sym('_preproc_if'),
        sym('_preproc_ifdef'),
        sym('_preproc_ifndef'),
        sym('_preproc_else'),
        sym('_preproc_elif'),
        sym('_preproc_elifdef'),
        sym('_preproc_elifndef'),
        sym('_preproc_endif'),
        sym('_preproc_pragma'),
        sym('preproc_directive'),
        sym('_field_qualifier_ifdef'),
        sym('_field_qualifier_ifndef'),
        sym('_inferred_auto_context'),
        sym('_bare_object_suffix_start'),
        sym('_preproc_macro_punctuation'),
        sym('_known_parameter_annotation'),
        sym('_known_type_word'),
        sym('_known_bit_int'),
        sym('_known_empty_macro'),
        sym('_known_annotation_call'),
      ],

      mergeableExternals: () => [
        sym('_preproc_if'),
        sym('_preproc_ifdef'),
        sym('_preproc_ifndef'),
        sym('_preproc_else'),
        sym('_preproc_elif'),
        sym('_preproc_elifdef'),
        sym('_preproc_elifndef'),
        sym('_preproc_endif'),
        sym('_preproc_pragma'),
        sym('preproc_directive'),
      ],

      extras: ($) => [
        sym('_directive_context'),
        sym('_inferred_auto_context'),
        sym('preproc_empty'),
        $.pragma_operator,
        /\s|\\(?:\r\n?|\n\r?)/,
        $.comment,
      ],

      inline: ($) => [
        $.primitive_type,
        $._bare_marker_initializer_declaration,
        $._unattributed_non_case_statement,
        $._single_unattributed_non_case_statement,
        $._unlabeled_non_case_statement,
        $._non_identifier_type_specifier,
        $._non_macro_declaration_modifiers,
        $._unattributed_declarator,
        $._unattributed_field_declarator,
        $._unattributed_type_declarator,
        $._type_identifier,
        $._field_identifier,
        $._statement_identifier,
        $._assignment_left_expression,
        $._expression_not_binary,
      ],

      supertypes: ($) => [
        $.expression,
        $.statement,
        $._single_noncompound_statement,
        $._non_case_statement,
        $._attributed_body_statement,
        $._single_non_case_statement,
        $._single_attributed_body_statement,
        $._case_body_statement,
        $._case_body_unattributed_statement,
        $._case_label_tail,
        $._case_label_statement,
        $._case_label_chain_statement,
        $.type_specifier,
        $._type_name_specifier,
        $._guarded_type_specifier,
        sym('_annotation_type_specifier'),
        sym('_known_annotation_type_specifier'),
        $._guarded_macro_type_specifier,
        sym('_bare_initializer_type'),
        $._declarator,
        $._old_style_declarator,
        $._initialized_declarator,
        sym('_guarded_initialized_declarator'),
        sym('_braced_macro_declarator'),
        $._initialized_parenthesized_content,
        $._field_declarator,
        $._type_declarator,
        $._abstract_declarator,
      ],

      reserved: {
        global: () => [],
        objectName: () => [sym('_sized_primitive_type'), sym('_other_primitive_type')],
        marker: () => [
          sym('_sized_primitive_type'),
          sym('_other_primitive_type'),
          sym('_contextual_type_name'),
          'typedef',
          sym('_spliced_typedef'),
        ],
        groupedParameter: () => [
          sym('_sized_primitive_type'),
          sym('_other_primitive_type'),
          sym('_contextual_type_name'),
          ...[
            ...typeofKeywords,
            '_BitInt',
            '_Atomic',
            'signed',
            'unsigned',
            'short',
            'long',
            '_Complex',
            '_Imaginary',
            '__complex__',
          ].flatMap((word) => [word, sym('_spliced_' + word)]),
        ],
      },

      word: ($) => $.identifier,

      rules: {
        translation_unit: ($) => repeat($._top_level_item),

        _top_level_item: ($) =>
          choice(
            $.function_definition,
            alias($._old_style_function_definition, $.function_definition),
            alias(sym('_conditional_function_definition'), $.function_definition),
            alias(sym('_conditional_old_style_function_definition'), $.function_definition),
            $.linkage_specification,
            $.declaration,
            alias(sym('_macro_modified_declaration'), $.declaration),
            alias(sym('_macro_only_declaration'), $.declaration),
            alias(sym('_conditional_declaration'), $.declaration),
            $._top_level_statement,
            $.attributed_statement,
            $.type_definition,
            $._empty_declaration,
            alias(sym('preproc_if_in_header'), sym('preproc_if')),
            alias(sym('preproc_ifdef_in_header'), sym('preproc_ifdef')),
            $.preproc_include,
            $.preproc_def,
            $.preproc_function_def,
            $.preproc_call
          ),

        _block_item: ($) =>
          choice(
            alias($._statement_function_definition, $.function_definition),
            alias($._statement_old_style_function_definition, $.function_definition),
            $.linkage_specification,
            alias($._statement_declaration, $.declaration),
            $.statement,
            alias($._statement_type_definition, $.type_definition),
            $._statement_empty_declaration,
            alias(sym('preproc_if_in_statement'), sym('preproc_if')),
            alias(sym('preproc_ifdef_in_statement'), sym('preproc_ifdef')),
            $.preproc_include,
            $.preproc_def,
            $.preproc_function_def,
            $.preproc_call
          ),

        _header_preproc_item: ($) =>
          choice(
            $.function_definition,
            alias($._old_style_function_definition, $.function_definition),
            alias(sym('_conditional_function_definition'), $.function_definition),
            alias(sym('_conditional_old_style_function_definition'), $.function_definition),
            $.linkage_specification,
            $.declaration,
            alias(sym('_macro_modified_declaration'), $.declaration),
            alias(sym('_macro_only_declaration'), $.declaration),
            alias(sym('_conditional_declaration'), $.declaration),
            $.statement,
            $.type_definition,
            $._empty_declaration,
            alias(sym('preproc_if_in_header'), sym('preproc_if')),
            alias(sym('preproc_ifdef_in_header'), sym('preproc_ifdef')),
            $.preproc_include,
            $.preproc_def,
            $.preproc_function_def,
            $.preproc_call
          ),

        // Derived grammars that replace externals still need this lexical fallback. Comment-rich spacing makes the
        // lexer too large for the pinned Node Wasm optimizer; the external scanner handles those forms.
        pragma_operator: () =>
          token(
            seq(
              '_Pragma',
              PRAGMA_SPACING,
              '(',
              PRAGMA_SPACING,
              optional(choice('L', 'u8', 'u', 'U')),
              '"',
              repeat(choice(/[^\\"\r\n]/, seq('\\', choice(/[^\r\n]/, /\r\n?|\n\r?/)))),
              '"',
              PRAGMA_SPACING,
              ')'
            )
          ),

        preproc_include: ($) =>
          seq(
            preprocessor('include'),
            field('path', choice($._preproc_include_path, $.preproc_include_argument)),
            repeat(choice($.comment, $.pragma_operator)),
            sym('_preproc_newline')
          ),

        _preproc_include_path: ($) =>
          choice(
            $.string_literal,
            $.system_lib_string,
            $.identifier,
            alias($.preproc_call_expression, $.call_expression)
          ),

        preproc_include_argument: ($) => prec.dynamic(-1, seq($.identifier, repeat1($._preproc_include_segment))),

        _preproc_include_segment: ($) =>
          prec.dynamic(-1, seq(repeat(choice($.comment, $.pragma_operator)), $._preproc_include_token)),

        _preproc_include_token: ($) =>
          choice(
            $.identifier,
            $.number_literal,
            $.char_literal,
            $.string_literal,
            $.system_lib_string,
            ...BINARY_OPERATORS.map(([operator]) => operator),
            '!',
            '~',
            '(',
            ')',
            ',',
            'defined',
            token(prec(-3, /\S/))
          ),

        preproc_def: ($) =>
          seq(
            preprocessor('define'),
            field('name', $.identifier),
            repeat(choice($.comment, $.pragma_operator)),
            optional(seq(field('value', $.preproc_arg), repeat(choice($.comment, $.pragma_operator)))),
            sym('_preproc_newline')
          ),

        preproc_function_def: ($) =>
          seq(
            preprocessor('define'),
            field('name', alias(sym('_preproc_function_name'), $.identifier)),
            field('parameters', $.preproc_params),
            repeat(choice($.comment, $.pragma_operator)),
            optional(seq(field('value', $.preproc_arg), repeat(choice($.comment, $.pragma_operator)))),
            sym('_preproc_newline')
          ),

        preproc_params: ($) => seq(alias($._preproc_lparen, '('), commaSep(choice($.identifier, '...')), ')'),

        preproc_call: ($) =>
          choice(
            preprocCall(
              $,
              alias(sym('_preproc_pragma'), sym('preproc_directive')),
              choice($._preproc_directive_arg, $.preproc_arg)
            ),
            preprocCall($, sym('preproc_directive'), $._preproc_directive_arg)
          ),

        ...preprocIf('_in_header', () => sym('_header_preproc_item')),
        ...preprocIf('', () => sym('_block_item')),
        ...preprocIf('_in_statement', () => sym('_block_item')),
        ...preprocIf('_in_single_case', () => sym('_single_case_body'), 0, true),
        ...preprocIf('_in_field_declaration_list', () => sym('_field_declaration_list_item')),
        ...preprocIf('_in_enumerator_list', () => sym('_enumerator_list_item')),
        ...preprocIf('_in_enumerator_directives', () => sym('_enumerator_directive')),
        ...preprocIf(
          '_in_enumerator_list_no_comma',
          () =>
            choice(
              seq(
                repeat(sym('_enumerator_list_item')),
                choice(
                  sym('enumerator'),
                  alias(sym('preproc_if_in_enumerator_list_no_comma'), sym('preproc_if')),
                  alias(sym('preproc_ifdef_in_enumerator_list_no_comma'), sym('preproc_ifdef'))
                ),
                optional(sym('_enumerator_directives'))
              ),
              repeat1(sym('_enumerator_list_item'))
            ),
          0,
          false
        ),

        _enumerator_list_item: ($) =>
          choice(
            seq($.enumerator, ','),
            $._enumerator_macro,
            prec.right(repeat1($.preproc_call)),
            alias(sym('preproc_if_in_enumerator_list'), sym('preproc_if')),
            alias(sym('preproc_ifdef_in_enumerator_list'), sym('preproc_ifdef'))
          ),

        _enumerator_directive: ($) =>
          choice(
            $.preproc_call,
            alias(sym('preproc_if_in_enumerator_directives'), sym('preproc_if')),
            alias(sym('preproc_ifdef_in_enumerator_directives'), sym('preproc_ifdef'))
          ),

        _enumerator_directives: ($) => prec.right(repeat1($._enumerator_directive)),

        _preproc_newline: () => token.immediate(/\r?\n/),

        _preproc_lparen: () => token.immediate(/\(/),

        preproc_arg: () => token(prec(-1, PREPROC_ARGUMENT)),

        _preproc_directive_arg: () => token(prec(-2, PREPROC_ARGUMENT)),

        _preproc_expression: ($) =>
          choice(
            $.identifier,
            alias($.preproc_call_expression, $.call_expression),
            $.number_literal,
            $.char_literal,
            $.preproc_defined,
            alias($.preproc_unary_expression, $.unary_expression),
            alias($.preproc_binary_expression, $.binary_expression),
            alias($.preproc_parenthesized_expression, $.parenthesized_expression)
          ),

        preproc_parenthesized_expression: ($) => seq('(', $._preproc_expression, ')'),

        preproc_defined: ($) =>
          choice(prec(PREC.CALL, seq('defined', '(', $.identifier, ')')), seq('defined', $.identifier)),

        preproc_unary_expression: ($) =>
          prec.left(
            PREC.UNARY,
            seq(field('operator', choice('!', '~', '-', '+')), field('argument', $._preproc_expression))
          ),

        preproc_call_expression: ($) =>
          prec(
            PREC.CALL,
            seq(field('function', $.identifier), field('arguments', alias($.preproc_argument_list, $.argument_list)))
          ),

        preproc_argument_list: ($) =>
          seq(
            '(',
            commaSep(choice($._preproc_expression, $.system_lib_string, $.string_literal, $.raw_string_literal)),
            ')'
          ),

        preproc_binary_expression: ($) => {
          return choice(
            ...BINARY_OPERATORS.map(([operator, precedence]) => {
              return prec.left(
                precedence,
                seq(
                  field('left', $._preproc_expression),
                  field('operator', operator),
                  field('right', $._preproc_expression)
                )
              );
            })
          );
        },

        function_definition: ($) =>
          functionDefinitionRule($, functionDefinitionSpecifiers($, declarationSpecifiers($, true)), false),
        _statement_function_definition: ($) =>
          functionDefinitionRule($, functionDefinitionSpecifiers($, $._statement_declaration_specifiers), false),
        _old_style_function_definition: ($) =>
          functionDefinitionRule($, functionDefinitionSpecifiers($, declarationSpecifiers($, true)), true),
        _statement_old_style_function_definition: ($) =>
          functionDefinitionRule($, functionDefinitionSpecifiers($, $._statement_declaration_specifiers), true),

        _old_style_declarator: ($) =>
          choice(
            alias($._old_style_function_declarator, $.function_declarator),
            alias($._old_style_pointer_declarator, $.pointer_declarator)
          ),

        _old_style_pointer_declarator: ($) =>
          prec.dynamic(1, pointerDeclaratorRule($, alias($._old_style_declarator, $._declarator))),

        _conditional_function_definition: ($) =>
          functionDefinitionRule($, sym('_conditional_function_specifiers'), false),
        _conditional_old_style_function_definition: ($) =>
          functionDefinitionRule($, sym('_conditional_function_specifiers'), true),
        _conditional_function_specifiers: ($) =>
          seq(
            repeat($._declaration_modifiers),
            field('type', $.type_specifier),
            repeat($._non_macro_declaration_modifiers),
            $._conditional_macro_specifier,
            repeat(choice($._non_macro_declaration_modifiers, $._conditional_macro_specifier))
          ),

        _declaration_declarators: ($) => declarationDeclarators($),

        _bare_annotation_type: ($) =>
          choice(
            $.primitive_type,
            $.bit_int_specifier,
            $.sized_type_specifier,
            alias($._sized_bit_int_specifier, $.sized_type_specifier)
          ),
        _bare_post_type_markers: ($) => {
          const known = knownMacroSpecifier($);
          const ordinary = choice($.type_qualifier, $.attribute_specifier, $.attribute_declaration);
          return choice(
            seq(
              field('type', sym('_bare_annotation_type')),
              choice(known, $.macro_specifier),
              repeat(choice(ordinary, known, $.macro_specifier))
            ),
            prec.dynamic(
              PREC.ATTRIBUTED_INITIALIZER,
              seq(field('type', $._type_identifier), modifierSequence(known, ordinary))
            ),
            prec.dynamic(
              PREC.ATTRIBUTED_INITIALIZER,
              seq(
                alias('auto', $.storage_class_specifier),
                repeat1(known),
                field('type', $.type_specifier),
                repeat(known),
                optional(sym('_bare_object_suffix_start'))
              )
            )
          );
        },

        declaration: ($) =>
          choice(
            seq(repeat($._declaration_modifiers), sym('_bare_post_type_markers'), $._declaration_declarators, ';'),
            declarationRule(
              $,
              choice(declarationSpecifiers($, true), $._guarded_type_specifiers, $._marked_macro_type_specifiers),
              $._declaration_modifiers
            ),
            sym('_bare_marker_initializer_declaration')
          ),
        _statement_declaration: ($) =>
          choice(
            seq(
              repeat($._statement_declaration_modifiers),
              sym('_bare_post_type_markers'),
              $._declaration_declarators,
              ';'
            ),
            declarationRule(
              $,
              choice($._statement_declaration_specifiers, $._guarded_type_specifiers, $._marked_macro_type_specifiers),
              $._statement_declaration_modifiers
            ),
            sym('_bare_marker_initializer_declaration'),
            $._macro_modified_declaration,
            $._macro_only_declaration
          ),
        _bare_marker_initializer_declaration: ($) =>
          declarationRule(
            $,
            seq(
              sym('_braced_macro_type_start'),
              repeat($.macro_specifier),
              field('type', alias(sym('_bare_initializer_type'), $.type_specifier))
            ),
            $._statement_declaration_modifiers,
            false,
            $._declaration_declarator,
            { guard: sym('_braced_function_attribute_start'), bareMarkerInitializer: true }
          ),
        _bare_initializer_type: ($) => $._type_identifier,

        type_definition: ($) => typeDefinitionRule($, $._declaration_modifiers, true),
        _statement_type_definition: ($) => typeDefinitionRule($, $._statement_declaration_modifiers, false),

        _macro_modified_declaration: ($) =>
          declarationRule(
            $,
            $._macro_declaration_specifiers,
            $._non_macro_declaration_modifiers,
            false,
            $._macro_declaration_declarator,
            { guard: choice(sym('_post_type_function_attribute_suffix'), sym('_braced_function_attribute_start')) }
          ),

        _macro_only_declaration: ($) =>
          seq(
            choice($.storage_class_specifier, $.type_qualifier, $.ms_declspec_modifier),
            repeat($._non_macro_declaration_modifiers),
            alias($._macro_attribute_specifier, $.attribute_specifier),
            repeat(choice($._non_macro_declaration_modifiers, alias($._macro_attribute_suffix, $.attribute_specifier))),
            ';'
          ),

        _conditional_declaration: ($) =>
          declarationRule($, sym('_conditional_function_specifiers'), $._non_macro_declaration_modifiers, false),

        _trailing_macro_object_declarator: ($) =>
          choice(
            objectDeclaratorRule($, alias($._trailing_macro_pointer_declarator, $.pointer_declarator)),
            alias($._initialized_parenthesized_declarator, $.parenthesized_declarator),
            alias(sym('_gnu_function_pointer'), $.function_declarator)
          ),

        _trailing_macro_pointer_declarator: ($) => pointerDeclaratorRule($, $._trailing_macro_object_declarator),

        _macro_declaration_specifiers: ($) => {
          const modifier = choice(
            $._non_macro_declaration_modifiers,
            alias($._macro_attribute_suffix, $.attribute_specifier)
          );
          const postModifier = choice(
            $._non_macro_declaration_modifiers,
            knownMacroSpecifier($),
            alias($._post_type_macro_attribute_suffix, $.attribute_specifier)
          );
          return choice(
            seq(
              choice($.storage_class_specifier, $.type_qualifier, $.ms_declspec_modifier),
              repeat($._non_macro_declaration_modifiers),
              choice(
                seq(
                  alias($._macro_attribute_specifier, $.attribute_specifier),
                  repeat(modifier),
                  field('type', alias(sym('_known_annotation_type_specifier'), $.type_specifier))
                ),
                seq(
                  alias(sym('_braced_leading_macro_attribute_specifier'), $.attribute_specifier),
                  repeat(modifier),
                  field(
                    'type',
                    choice(
                      alias(sym('_annotation_type_specifier'), $.type_specifier),
                      alias($._guarded_macro_type_specifier, $.type_specifier)
                    )
                  )
                )
              ),
              repeat(postModifier)
            ),
            seq(
              repeat($._non_macro_declaration_modifiers),
              choice(
                field('type', alias(sym('_annotation_type_specifier'), $.type_specifier)),
                seq(
                  optional(choice(sym('_function_attribute_start'), sym('_braced_function_attribute_start'))),
                  field('type', alias($._guarded_macro_type_specifier, $.type_specifier))
                )
              ),
              repeat($._non_macro_declaration_modifiers),
              alias($._post_type_macro_attribute_specifier, $.attribute_specifier),
              repeat(postModifier)
            )
          );
        },

        _annotation_type_specifier: ($) => choice($._non_identifier_type_specifier, $._type_identifier),
        _known_annotation_type_specifier: ($) => $._non_identifier_type_specifier,

        _typedef_annotation: ($) =>
          choice(
            $.type_qualifier,
            $.attribute_specifier,
            $.attribute_declaration,
            alias(sym('_defined_parameter_annotation'), $.macro_specifier)
          ),
        _type_definition_type: ($) =>
          seq(
            repeat(choice($.type_qualifier, $.macro_specifier, $._leading_conditional_macro_specifier)),
            field('type', $.type_specifier),
            repeat(sym('_typedef_annotation'))
          ),

        _type_definition_declarators: ($) => commaSep1(annotatedDeclarationItem($, $._type_declarator)),

        _declaration_modifiers: ($) =>
          choice(
            $._non_macro_declaration_modifiers,
            modifierWithTrailingMarkers($.macro_specifier, knownMacroSpecifier($)),
            $._leading_conditional_macro_specifier
          ),

        _statement_declaration_modifiers: ($) => $._non_macro_declaration_modifiers,

        _non_macro_declaration_modifiers: ($) =>
          choice(
            $.storage_class_specifier,
            $.type_qualifier,
            $.attribute_specifier,
            $.attribute_declaration,
            $.ms_declspec_modifier
          ),

        _declaration_specifiers: ($) => declarationSpecifiers($),

        _guarded_type_specifiers: ($) =>
          prec.dynamic(
            1,
            seq(
              $._non_macro_declaration_modifiers,
              repeat($._non_macro_declaration_modifiers),
              choice(
                seq(sym('_function_attribute_start'), field('type', $.type_specifier)),
                seq(
                  sym('_braced_function_attribute_start'),
                  field('type', alias($._guarded_type_specifier, $.type_specifier))
                )
              ),
              repeat(choice($._non_macro_declaration_modifiers, $._conditional_macro_specifier))
            )
          ),

        _marked_macro_type_specifiers: ($) =>
          seq(
            sym('_braced_macro_type_start'),
            choice(
              prec.dynamic(
                2,
                seq(
                  repeat($._non_macro_declaration_modifiers),
                  repeat1(seq($.macro_specifier, repeat($._non_macro_declaration_modifiers))),
                  optional(sym('_braced_function_attribute_start')),
                  field(
                    'type',
                    choice(
                      alias(sym('_known_annotation_type_specifier'), $.type_specifier),
                      alias($._guarded_macro_type_specifier, $.type_specifier)
                    )
                  ),
                  repeat($._non_macro_declaration_modifiers)
                )
              ),
              declarationSpecifiers($, true),
              $._guarded_type_specifiers,
              $._macro_declaration_specifiers,
              seq(
                repeat($._declaration_modifiers),
                field(
                  'type',
                  choice(
                    alias(sym('_known_annotation_type_specifier'), $.type_specifier),
                    alias($._guarded_macro_type_specifier, $.type_specifier)
                  )
                ),
                repeat($._non_macro_declaration_modifiers),
                alias(sym('_braced_leading_macro_attribute_specifier'), $.attribute_specifier),
                repeat(
                  choice(
                    $._non_macro_declaration_modifiers,
                    $.macro_specifier,
                    alias($._post_type_macro_attribute_suffix, $.attribute_specifier)
                  )
                )
              )
            )
          ),

        _guarded_macro_type_specifier: ($) => $.macro_type_specifier,

        _guarded_type_specifier: ($) =>
          choice($.type_specifier, alias($._variadic_macro_type_specifier, $.macro_type_specifier)),

        _field_declaration_specifiers: ($) =>
          seq(
            repeat($._declaration_modifiers),
            field('type', alias($._type_name_specifier, $.type_specifier)),
            repeat(
              choice($._non_macro_declaration_modifiers, alias(sym('_field_qualifier_directive'), sym('preproc_ifdef')))
            )
          ),

        _statement_declaration_specifiers: ($) =>
          seq(
            repeat($._statement_declaration_modifiers),
            field('type', $.type_specifier),
            repeat(modifierWithTrailingMarkers($._statement_declaration_modifiers, knownMacroSpecifier($)))
          ),

        linkage_specification: ($) =>
          seq(
            'extern',
            field('value', choice($.string_literal, $.raw_string_literal)),
            field('body', choice($.function_definition, $.declaration, $.declaration_list))
          ),

        attribute_specifier: ($) => seq(choice('__attribute__', '__attribute'), '(', $.argument_list, ')'),

        _macro_attribute_specifier: ($) => macroAttributeRule($, 'leading'),

        _braced_leading_macro_attribute_specifier: ($) => macroAttributeRule($, 'braced-leading'),

        _post_type_macro_attribute_specifier: ($) => macroAttributeRule($, 'post-type'),

        _macro_attribute_suffix: ($) => macroAttributeRule($, 'continuation'),

        _trailing_macro_attribute_specifier: ($) =>
          macroCallArguments(
            $,
            'name',
            alias(sym('_trailing_macro_attribute_name'), $.identifier),
            sym('_proved_preproc_macro_name')
          ),

        _post_type_macro_attribute_suffix: ($) => macroAttributeRule($, 'post-type-continuation'),

        _macro_attribute_argument_list: ($) => macroAttributeArgumentList(macroAttributeArgument($)),
        // A list with a type ranks two below one without, once however many types it has, so a function declarator
        // reading of the same parentheses outranks a trailing annotation only with a type: `int *CC FOO(int)` declares a
        // function, while `char *buf __counted_by(len)` is annotated.
        _parameter_macro_argument_list: ($) =>
          choice(
            macroAttributeArgumentList(macroAttributeArgument($, false)),
            prec.dynamic(-2, macroAttributeArgumentList(macroAttributeArgument($, $.type_descriptor)))
          ),
        _declaration_macro_attribute_arguments: ($) =>
          macroAttributeArgumentList(
            choice(macroAttributeArgument($), alias(sym('_named_parameter_declaration'), $.parameter_declaration))
          ),

        attribute: ($) =>
          seq(
            optional(seq(field('prefix', $.identifier), '::')),
            field('name', $.identifier),
            optional($.argument_list)
          ),

        attribute_declaration: ($) => seq('[', '[', commaSep1($.attribute), ']', ']'),

        ms_declspec_modifier: ($) => seq('__declspec', '(', repeat(seq($.identifier, optional($.argument_list))), ')'),

        ms_based_modifier: ($) => seq('__based', $.argument_list),

        ms_call_modifier: () => choice('__cdecl', '__clrcall', '__stdcall', '__fastcall', '__thiscall', '__vectorcall'),

        ms_restrict_modifier: () => '__restrict',

        ms_unsigned_ptr_modifier: () => '__uptr',

        ms_signed_ptr_modifier: () => '__sptr',

        ms_unaligned_ptr_modifier: () => choice('_unaligned', '__unaligned'),

        ms_pointer_size_modifier: () => choice('__ptr32', '__ptr64'),

        ms_pointer_modifier: ($) =>
          choice(
            $.ms_unaligned_ptr_modifier,
            $.ms_restrict_modifier,
            $.ms_unsigned_ptr_modifier,
            $.ms_signed_ptr_modifier,
            $.ms_pointer_size_modifier
          ),

        declaration_list: ($) => seq('{', repeat($._top_level_item), '}'),

        _declarator: ($) => choice($.attributed_declarator, $._unattributed_declarator),

        _unattributed_declarator: ($) =>
          choice(
            $.pointer_declarator,
            $.function_declarator,
            $.array_declarator,
            $.parenthesized_declarator,
            objectIdentifier($)
          ),

        _declaration_declarator: ($) =>
          declarationDeclaratorRule($, alias($._function_declaration_declarator, $.function_declarator)),

        _macro_declaration_declarator: ($) => declarationDeclaratorRule($, $.function_declarator),

        // A function declarator under pointers, as in `int *callback(int) ATTR(1)`, leaves the annotations after it to
        // the parameter, unless its name and parentheses read as a leading call marker (see `_parameter_pointer_declarator`).
        _parameter_declarator: ($) =>
          choice(
            $.attributed_declarator,
            alias($._parameter_pointer_declarator, $.pointer_declarator),
            alias($._parameter_function_declarator, $.function_declarator),
            $.array_declarator,
            $.parenthesized_declarator,
            sym('_outer_nullable_declarator'),
            objectIdentifier($)
          ),

        _outer_nullable_declarator: ($) =>
          choice(
            alias(sym('_outer_nullable_parameter'), $.parenthesized_declarator),
            alias(sym('_outer_nullable_array'), $.array_declarator),
            alias(sym('_outer_nullable_function'), $.function_declarator)
          ),
        _outer_nullable_parameter: ($) =>
          parenthesizedDeclaratorRule(
            $,
            choice(alias(sym('_parameter_pointer_declarator'), $.pointer_declarator), sym('_outer_nullable_declarator'))
          ),
        _outer_nullable_array: ($) => arrayDeclaratorRule($, sym('_outer_nullable_declarator')),
        _outer_nullable_function: ($) => parameterFunctionDeclaratorRule($, sym('_outer_nullable_declarator')),

        _grouped_parameter_declarator: ($) =>
          choice(
            alias(sym('_grouped_parameter_name'), $.parenthesized_declarator),
            alias(sym('_grouped_parameter_array'), $.array_declarator),
            alias(sym('_grouped_parameter_function'), $.function_declarator),
            alias(sym('_grouped_parameter_pointer'), $.pointer_declarator)
          ),
        _grouped_parameter_pointer: ($) =>
          pointerDeclaratorRule(
            $,
            choice(reserved('groupedParameter', $.identifier), sym('_grouped_parameter_declarator'))
          ),
        _grouped_parameter_array: ($) =>
          arrayDeclaratorRule(
            $,
            choice(reserved('groupedParameter', $.identifier), sym('_grouped_parameter_declarator'))
          ),
        _grouped_parameter_function: ($) =>
          parameterFunctionDeclaratorRule(
            $,
            choice(reserved('groupedParameter', $.identifier), sym('_grouped_parameter_declarator'))
          ),
        _grouped_parameter_name: ($) =>
          prec.dynamic(
            3,
            seq(
              '(',
              field(
                'declarator',
                choice(reserved('groupedParameter', $.identifier), sym('_grouped_parameter_declarator'))
              ),
              ')'
            )
          ),

        // After a first leading marker, a macro-cased name lexes as `_macro_case_identifier`, since the marker may also
        // be the declarator and the name a trailing annotation, so later markers and the pointee may be named by it too,
        // as `FOO` in `int *CC FOO[3]`. It is not valid right after `*`, where it would take the operand of an
        // expression reading such as `foo(width * HEIGHT)`.
        _parameter_pointer_declarator: ($) => {
          const modifier = pointerDeclaratorModifier(
            $,
            $._conditional_macro_specifier,
            alias(sym('_proved_pointer_macro_call'), $.call_expression)
          );
          return prec.right(
            seq(
              ...pointerDeclaratorHead($),
              repeat(modifier),
              choice(
                field('declarator', $._parameter_declarator),
                seq(
                  alias(sym('_nullability_qualifier'), $.type_qualifier),
                  repeat(modifier),
                  field('declarator', sym('_grouped_parameter_declarator'))
                ),
                seq(
                  choice(
                    $.macro_specifier,
                    knownMacroSpecifier($),
                    alias($._leading_macro_call_expression, $.call_expression)
                  ),
                  repeat(
                    choice(
                      modifier,
                      $.macro_specifier,
                      knownMacroSpecifier($),
                      alias($._macro_case_macro_specifier, $.macro_specifier),
                      alias($._later_macro_call_expression, $.call_expression)
                    )
                  ),
                  field('declarator', choice($._parameter_declarator, $._macro_case_parameter_declarator))
                )
              )
            )
          );
        },

        _proved_pointer_macro_call: ($) =>
          leadingMacroCallRule(
            $,
            0,
            alias(choice(sym('_known_annotation_call'), sym('_trailing_macro_attribute_name')), $.identifier)
          ),

        // A first leading marker with arguments, as in `const void *__sized_by(n) buffer`, outranks the reading of its
        // name and arguments as a function declarator whose following name is a trailing annotation (-1), whatever the
        // arguments are; system headers write this marker, while a function-typed parameter returning a pointer and
        // annotated after its parameter list is rare.
        _leading_macro_call_expression: ($) => leadingMacroCallRule($, 2, $.identifier),

        // A later one, as `FOO(int)` in `int *CC FOO(int) UNUSED`, ranks below that reading.
        _later_macro_call_expression: ($) =>
          leadingMacroCallRule($, -2, choice($.identifier, alias($._macro_case_identifier, $.identifier))),

        _macro_case_macro_specifier: ($) =>
          prec.dynamic(-2, field('name', alias($._macro_case_identifier, $.identifier))),

        // The declarator forms that start with a name, split as `_declarator` is.
        _macro_case_parameter_declarator: ($) =>
          choice(
            alias($._macro_case_attributed_declarator, $.attributed_declarator),
            $._macro_case_unattributed_declarator
          ),

        _macro_case_unattributed_declarator: ($) =>
          choice(
            alias($._macro_case_identifier, $.identifier),
            alias($._macro_case_array_declarator, $.array_declarator),
            alias($._macro_case_function_declarator, $.function_declarator)
          ),

        _macro_case_attributed_declarator: ($) =>
          seq($._macro_case_unattributed_declarator, repeat1($.attribute_declaration)),

        _macro_case_array_declarator: ($) =>
          prec(
            1,
            seq(
              field('declarator', $._macro_case_parameter_declarator),
              '[',
              repeat(choice($.type_qualifier, 'static')),
              field('size', optional(choice($.expression, '*'))),
              ']'
            )
          ),

        _macro_case_function_declarator: ($) =>
          prec.right(
            2,
            seq(
              field('declarator', $._macro_case_parameter_declarator),
              field('parameters', $.parameter_list),
              optional($.gnu_asm_expression),
              repeat($.attribute_specifier)
            )
          ),

        _braced_macro_declarator: ($) => alias(sym('_braced_macro_function_declarator'), $.function_declarator),
        _braced_macro_function_declarator: ($) =>
          prec.right(
            seq(
              field('declarator', $.identifier),
              field('parameters', alias(sym('_declaration_macro_attribute_arguments'), $.parameter_list)),
              optional(choice($.gnu_asm_expression, $._gnu_object_attributes))
            )
          ),

        _field_declarator: ($) =>
          choice(alias($.attributed_field_declarator, $.attributed_declarator), $._unattributed_field_declarator),

        _unattributed_field_declarator: ($) =>
          choice(
            alias($.pointer_field_declarator, $.pointer_declarator),
            alias($.function_field_declarator, $.function_declarator),
            alias($.array_field_declarator, $.array_declarator),
            alias($.parenthesized_field_declarator, $.parenthesized_declarator),
            $._field_identifier,
            alias(sym('_contextual_type_name'), sym('field_identifier'))
          ),

        _type_declarator: ($) =>
          choice(alias($.attributed_type_declarator, $.attributed_declarator), $._unattributed_type_declarator),

        _unattributed_type_declarator: ($) =>
          choice(
            alias($.pointer_type_declarator, $.pointer_declarator),
            alias($.function_type_declarator, $.function_declarator),
            alias($.array_type_declarator, $.array_declarator),
            alias($.parenthesized_type_declarator, $.parenthesized_declarator),
            $._type_identifier,
            alias('thread_local', sym('type_identifier')),
            prec.dynamic(
              2 * PREC.PAREN_DECLARATOR,
              alias(choice('signed', 'unsigned', 'long', 'short'), $.primitive_type)
            ),
            prec.dynamic(2 * PREC.PAREN_DECLARATOR, alias(sym('_sized_primitive_type'), sym('type_identifier'))),
            alias(choice(sym('_other_primitive_type'), sym('_contextual_type_name')), sym('type_identifier'))
          ),

        _abstract_declarator: ($) =>
          choice(
            $.abstract_pointer_declarator,
            $.abstract_function_declarator,
            $.abstract_array_declarator,
            $.abstract_parenthesized_declarator
          ),

        parenthesized_declarator: ($) =>
          prec.dynamic(PREC.PAREN_DECLARATOR, parenthesizedDeclaratorRule($, $._declarator)),
        parenthesized_field_declarator: ($) =>
          prec.dynamic(PREC.PAREN_DECLARATOR, parenthesizedDeclaratorRule($, $._field_declarator)),
        parenthesized_type_declarator: ($) =>
          prec.dynamic(PREC.PAREN_DECLARATOR, parenthesizedDeclaratorRule($, $._type_declarator)),
        abstract_parenthesized_declarator: ($) => prec(1, parenthesizedDeclaratorRule($, $._abstract_declarator)),

        attributed_declarator: ($) => seq($._unattributed_declarator, repeat1($.attribute_declaration)),

        _gnu_attributed_declarator: ($) =>
          choice(
            seq($._trailing_macro_object_declarator, choice($._gnu_object_attributes, $._bare_first_object_attributes)),
            seq(alias(sym('_grouped_object_declarator'), $.parenthesized_declarator), sym('_known_object_attributes'))
          ),
        _grouped_object_declarator: ($) =>
          seq(
            '(',
            repeat(knownMacroSpecifier($)),
            field(
              'declarator',
              choice(
                objectIdentifier($),
                $.array_declarator,
                $.attributed_declarator,
                alias(sym('_grouped_object_declarator'), $.parenthesized_declarator)
              )
            ),
            optional(modifierSequence(knownMacroSpecifier($), $.attribute_declaration)),
            ')'
          ),
        _known_object_attributes: ($) => gnuObjectAttributes($, 'known'),
        _gnu_function_pointer: ($) =>
          seq(
            field('declarator', alias($._initialized_parenthesized_declarator, $.parenthesized_declarator)),
            field('parameters', $.parameter_list)
          ),
        _gnu_object_attributes: ($) => gnuObjectAttributes($, 'ordinary'),
        _bare_first_object_attributes: ($) => gnuObjectAttributes($, 'bare'),
        attributed_field_declarator: ($) => seq($._unattributed_field_declarator, repeat1($.attribute_declaration)),
        attributed_type_declarator: ($) => seq($._unattributed_type_declarator, repeat1($.attribute_declaration)),

        pointer_declarator: ($) => pointerDeclaratorRule($, $._declarator),
        pointer_field_declarator: ($) => prec.dynamic(1, pointerDeclaratorRule($, $._field_declarator)),
        pointer_type_declarator: ($) => prec.dynamic(1, pointerDeclaratorRule($, $._type_declarator)),
        abstract_pointer_declarator: ($) =>
          prec.dynamic(
            1,
            prec.right(
              seq(
                optional(prec.dynamic(2, $.ms_call_modifier)),
                '*',
                repeat(
                  pointerDeclaratorModifier(
                    $,
                    knownMacroSpecifier($),
                    alias(sym('_proved_pointer_macro_call'), $.call_expression)
                  )
                ),
                field('declarator', optional($._abstract_declarator))
              )
            )
          ),

        function_declarator: ($) =>
          prec.right(
            1,
            seq(
              field('declarator', $._declarator),
              field('parameters', $.parameter_list),
              optional($.gnu_asm_expression),
              repeat(
                choice(
                  $.attribute_specifier,
                  alias($._function_macro_specifier, $.macro_specifier),
                  alias($.preproc_call_expression, $.call_expression)
                )
              )
            )
          ),

        _function_declaration_declarator: ($) =>
          prec.right(
            1,
            seq(
              field('declarator', $._declarator),
              field('parameters', $.parameter_list),
              optional($.gnu_asm_expression),
              repeat($.attribute_specifier)
            )
          ),

        // Outranks the shift into a `function_declarator` (precedence 1) that an identifier after `(*callback)(int)` would
        // otherwise take, so a trailing marker belongs to the parameter whatever its spelling.
        _parameter_function_declarator: ($) => parameterFunctionDeclaratorRule($, $._declarator),

        function_field_declarator: ($) =>
          prec(1, seq(field('declarator', $._field_declarator), field('parameters', $.parameter_list))),
        function_type_declarator: ($) =>
          prec(1, seq(field('declarator', $._type_declarator), field('parameters', $.parameter_list))),
        abstract_function_declarator: ($) =>
          prec(1, seq(field('declarator', optional($._abstract_declarator)), field('parameters', $.parameter_list))),

        _old_style_function_declarator: ($) =>
          seq(
            field('declarator', $._declarator),
            field('parameters', alias($._old_style_parameter_list, $.parameter_list))
          ),

        array_declarator: ($) => arrayDeclaratorRule($, $._declarator),
        array_field_declarator: ($) =>
          prec(
            1,
            seq(
              field('declarator', $._field_declarator),
              '[',
              repeat(choice($.type_qualifier, 'static')),
              field('size', optional(choice($.expression, '*'))),
              ']'
            )
          ),
        array_type_declarator: ($) =>
          prec(
            1,
            seq(
              field('declarator', $._type_declarator),
              '[',
              repeat(choice($.type_qualifier, 'static')),
              field('size', optional(choice($.expression, '*'))),
              ']'
            )
          ),
        abstract_array_declarator: ($) =>
          prec(
            1,
            seq(
              field('declarator', optional($._abstract_declarator)),
              '[',
              repeat(choice($.type_qualifier, 'static')),
              field('size', optional(choice($.expression, '*'))),
              ']'
            )
          ),

        init_declarator: ($) =>
          choice(
            initDeclaratorRule($, alias($._initialized_declarator, $._declarator)),
            prec.dynamic(PREC.ATTRIBUTED_INITIALIZER, sym('_gnu_attributed_init_declarator'))
          ),
        _gnu_attributed_init_declarator: ($) =>
          initDeclaratorRule(
            $,
            choice(
              alias(sym('_gnu_attributed_declarator'), $.attributed_declarator),
              alias(sym('_annotated_object_before_initializer'), $.attributed_declarator)
            )
          ),
        _annotated_object_before_initializer: ($) =>
          seq(
            $._trailing_macro_object_declarator,
            choice($.gnu_asm_expression, gnuObjectAttributes($, 'before-initializer'))
          ),
        _inferred_init_declarator: ($) =>
          initDeclaratorRule(
            $,
            choice(
              objectIdentifier($),
              alias(sym('_grouped_object_declarator'), $.parenthesized_declarator),
              alias(sym('_inferred_attributed_object_declarator'), $.attributed_declarator)
            )
          ),
        _inferred_attributed_object_declarator: ($) =>
          seq(
            choice(
              $._trailing_macro_object_declarator,
              alias(sym('_grouped_object_declarator'), $.parenthesized_declarator)
            ),
            choice(
              $._bare_first_object_attributes,
              gnuObjectAttributes($, 'before-initializer'),
              seq(
                choice(
                  knownMacroSpecifier($),
                  $.attribute_specifier,
                  $.attribute_declaration,
                  $.gnu_asm_expression,
                  alias(sym('_object_macro_attribute'), $.attribute_specifier)
                ),
                repeat($._object_suffix_element)
              )
            )
          ),
        _object_suffix_element: ($) =>
          choice(
            $.attribute_specifier,
            $.attribute_declaration,
            bareObjectAnnotation($),
            $.gnu_asm_expression,
            alias(sym('_object_macro_attribute'), $.attribute_specifier)
          ),
        _object_macro_attribute: ($) =>
          seq(
            optional(choice(sym('_post_type_function_attribute_suffix'), sym('_braced_function_attribute_start'))),
            macroCallArguments(
              $,
              'name',
              choice($.identifier, alias(sym('_trailing_macro_attribute_name'), $.identifier)),
              choice(sym('_preproc_macro_name'), sym('_proved_preproc_macro_name'))
            )
          ),
        _guarded_init_declarator: ($) =>
          initDeclaratorRule($, alias(sym('_guarded_initialized_declarator'), $._declarator)),
        _guarded_initialized_declarator: ($) => $._declaration_declarator,

        _braced_macro_init_declarator: ($) =>
          prec.dynamic(1, initDeclaratorRule($, alias(sym('_braced_macro_declarator'), $._declarator))),

        _initialized_declarator: ($) =>
          choice(
            $._declarator,
            alias($._initialized_parenthesized_declarator, $.parenthesized_declarator),
            alias($._initialized_pointer_declarator, $.pointer_declarator)
          ),

        _initialized_parenthesized_declarator: ($) =>
          parenthesizedDeclaratorRule($, alias($._initialized_parenthesized_content, $._declarator)),

        _initialized_parenthesized_content: ($) =>
          choice(
            alias($._initialized_pointer_declarator, $.pointer_declarator),
            alias($._initialized_parenthesized_declarator, $.parenthesized_declarator)
          ),

        _initialized_pointer_declarator: ($) =>
          pointerDeclaratorRule($, alias($._initialized_declarator, $._declarator)),

        compound_statement: ($) => seq('{', repeat($._block_item), '}'),

        storage_class_specifier: () =>
          choice(
            'extern',
            'static',
            'auto',
            'register',
            'constexpr',
            'inline',
            '__inline',
            '__inline__',
            '__forceinline',
            'thread_local',
            '_Thread_local',
            '__thread'
          ),

        type_qualifier: ($) =>
          choice(
            'const',
            'volatile',
            'restrict',
            '__restrict__',
            '__extension__',
            '_Atomic',
            '_Noreturn',
            'noreturn',
            sym('_nullability_qualifier'),
            $.alignas_qualifier
          ),

        _nullability_qualifier: () => choice('_Nonnull', '_Nullable', '_Null_unspecified', '_Nullable_result'),

        alignas_qualifier: ($) => seq(choice('alignas', '_Alignas'), '(', choice($.expression, $.type_descriptor), ')'),

        type_specifier: ($) => typeSpecifier($, $.sized_type_specifier, $._sized_bit_int_specifier),

        _type_name_specifier: ($) => typeSpecifier($, $._sized_type_name, $._sized_bit_int_type_name),

        _non_identifier_type_specifier: ($) =>
          nonIdentifierTypeSpecifier($, $.sized_type_specifier, $._sized_bit_int_specifier),

        _sized_type_name: ($) => sizedTypeSpecifier($.primitive_type, true, $._sized_type_identifier, false),

        _sized_bit_int_type_name: ($) => sizedTypeSpecifier($.bit_int_specifier, false, undefined, false),

        typeof_specifier: ($) =>
          seq(choice(...typeofKeywords), '(', choice($.type_descriptor, $.expression, $.comma_expression), ')'),
        atomic_type_specifier: ($) => seq('_Atomic', '(', field('type', $.type_descriptor), ')'),

        bit_int_specifier: ($) =>
          seq(choice('_BitInt', alias(sym('_known_bit_int'), sym('type_identifier'))), '(', $.expression, ')'),

        sized_type_specifier: ($) => sizedTypeSpecifier($.primitive_type, true, $._sized_type_identifier),

        _sized_type_identifier: ($) => prec.dynamic(-3, $._type_identifier),

        _sized_bit_int_specifier: ($) => sizedTypeSpecifier($.bit_int_specifier),

        _attributed_sized_base: () =>
          prec.dynamic(2 - 2 * PREC.PAREN_DECLARATOR, alias(sym('_sized_primitive_type'), sym('primitive_type'))),

        _sized_primitive_type: () =>
          token(
            choice(
              ...primitiveTypeKeywords.filter((word) => !['void', 'bool', '_Bool'].includes(word)).map(splicedWord)
            )
          ),

        primitive_type: ($) =>
          choice(
            alias(sym('_sized_primitive_type'), $.primitive_type),
            alias(sym('_other_primitive_type'), $.primitive_type),
            alias(sym('_contextual_type_name'), $.primitive_type)
          ),

        _other_primitive_type: () => token(choice(...['void', 'bool', '_Bool'].map(splicedWord))),

        _contextual_type_name: () =>
          token(
            choice(
              ...[
                'size_t',
                'ssize_t',
                'ptrdiff_t',
                'intptr_t',
                'uintptr_t',
                'charptr_t',
                'nullptr_t',
                'max_align_t',
                ...[8, 16, 32, 64].map((n) => `int${n}_t`),
                ...[8, 16, 32, 64].map((n) => `uint${n}_t`),
                ...[8, 16, 32, 64].map((n) => `char${n}_t`),
              ].map(splicedWord)
            )
          ),

        enum_specifier: ($) =>
          seq(
            'enum',
            repeat(choice($.attribute_specifier, $.attribute_declaration)),
            choice(
              seq(
                field('name', $._type_identifier),
                optional($._enum_underlying_type),
                field('body', optional($.enumerator_list))
              ),
              seq(optional($._enum_underlying_type), field('body', $.enumerator_list))
            ),
            optional($.attribute_specifier)
          ),

        _enum_underlying_type: ($) =>
          prec.right(
            seq(
              ':',
              repeat($.type_qualifier),
              field(
                'underlying_type',
                choice(
                  $.primitive_type,
                  alias($._sized_type_name, $.sized_type_specifier),
                  $.typeof_specifier,
                  $._type_identifier
                )
              ),
              repeat($.type_qualifier)
            )
          ),

        enumerator_list: ($) =>
          seq(
            '{',
            repeat(
              choice(
                seq($.enumerator, ','),
                $._enumerator_macro,
                alias(sym('preproc_if_in_enumerator_list'), sym('preproc_if')),
                alias(sym('preproc_ifdef_in_enumerator_list'), sym('preproc_ifdef')),
                seq($.preproc_call, ','),
                prec(1, $.preproc_call)
              )
            ),
            optional(
              seq(
                choice(
                  $.enumerator,
                  alias(sym('preproc_if_in_enumerator_list_no_comma'), sym('preproc_if')),
                  alias(sym('preproc_ifdef_in_enumerator_list_no_comma'), sym('preproc_ifdef'))
                ),
                optional($._enumerator_directives)
              )
            ),
            '}'
          ),

        struct_specifier: ($) =>
          prec.right(
            seq(
              'struct',
              repeat(choice($.attribute_specifier, $.attribute_declaration, $.ms_declspec_modifier)),
              choice(
                seq(field('name', $._type_identifier), field('body', optional($.field_declaration_list))),
                field('body', $.field_declaration_list)
              ),
              optional($.attribute_specifier)
            )
          ),

        union_specifier: ($) =>
          prec.right(
            seq(
              'union',
              repeat(choice($.attribute_specifier, $.attribute_declaration, $.ms_declspec_modifier)),
              choice(
                seq(field('name', $._type_identifier), field('body', optional($.field_declaration_list))),
                field('body', $.field_declaration_list)
              ),
              optional($.attribute_specifier)
            )
          ),

        field_declaration_list: ($) => seq('{', repeat($._field_declaration_list_item), '}'),

        _field_declaration_list_item: ($) =>
          choice(
            $.field_declaration,
            prec.dynamic(-1, $.macro_specifier),
            $.preproc_def,
            $.preproc_function_def,
            $.preproc_call,
            alias(sym('preproc_if_in_field_declaration_list'), sym('preproc_if')),
            alias(sym('preproc_ifdef_in_field_declaration_list'), sym('preproc_ifdef'))
          ),

        field_declaration: ($) =>
          seq(
            choice(
              seq($._field_declaration_specifiers, optional($._field_declaration_declarator)),
              seq(
                repeat(
                  choice(
                    $._non_macro_declaration_modifiers,
                    alias(sym('_defined_parameter_annotation'), $.macro_specifier)
                  )
                ),
                sym('_bare_post_type_markers'),
                $._field_declaration_declarator
              )
            ),
            ';'
          ),
        _field_declaration_declarator: ($) => {
          const bitfield = seq($.bitfield_clause, repeat($.attribute_specifier));
          return commaSep1(choice(seq(annotatedDeclarationItem($, $._field_declarator), optional(bitfield)), bitfield));
        },

        bitfield_clause: ($) => seq(':', $.expression),

        _enumerator_macro: ($) => seq(alias($._enumerator_macro_call, $.call_expression), optional(',')),

        _enumerator_macro_call: ($) =>
          seq(
            field('function', $.identifier),
            field('arguments', alias($._macro_attribute_argument_list, $.argument_list))
          ),

        enumerator: ($) => seq(field('name', $.identifier), optional(seq('=', field('value', $.expression)))),

        variadic_parameter: () => '...',

        parameter_list: ($) =>
          seq('(', choice(commaSep(choice($.parameter_declaration, $.variadic_parameter)), $.compound_statement), ')'),
        _old_style_parameter_list: ($) =>
          seq('(', commaSep1(choice($.identifier, alias(VA_ARG_KEYWORDS, $.identifier), $.variadic_parameter)), ')'),

        _annotated_parameter_declarator: ($) =>
          seq(
            field('declarator', choice($._parameter_declarator, $._macro_case_parameter_declarator)),
            repeat(
              choice(
                $.attribute_specifier,
                alias($._trailing_macro_specifier, $.macro_specifier),
                alias(choice($._trailing_macro_call_expression, sym('_proved_pointer_macro_call')), $.call_expression)
              )
            )
          ),
        parameter_declaration: ($) => parameterDeclaration($, false),
        _named_parameter_declaration: ($) => parameterDeclaration($, true),

        attributed_statement: ($) =>
          seq(repeat1($.attribute_declaration), alias($._attributed_body_statement, $.statement)),

        _attributed_body_statement: ($) => $._unattributed_non_case_statement,

        statement: ($) => choice($.case_statement, alias($._non_case_statement, $.statement)),

        _non_case_statement: ($) => choice($.attributed_statement, $._unattributed_non_case_statement),

        _unattributed_non_case_statement: ($) => choice($.labeled_statement, $._unlabeled_non_case_statement),

        _unlabeled_non_case_statement: ($) =>
          choice(
            $.compound_statement,
            $.expression_statement,
            $.if_statement,
            $.defer_statement,
            $.switch_statement,
            $.do_statement,
            $.while_statement,
            $.for_statement,
            $.return_statement,
            $.break_statement,
            $.continue_statement,
            $.goto_statement,
            $.seh_try_statement,
            $.seh_leave_statement
          ),

        _top_level_statement: ($) =>
          choice(
            $.case_statement,
            $.attributed_statement,
            $.labeled_statement,
            $.compound_statement,
            alias($._top_level_expression_statement, $.expression_statement),
            $.if_statement,
            $.defer_statement,
            $.switch_statement,
            $.do_statement,
            $.while_statement,
            $.for_statement,
            $.return_statement,
            $.break_statement,
            $.continue_statement,
            $.goto_statement
          ),

        labeled_statement: ($) =>
          seq(
            field('label', $._statement_identifier),
            ':',
            choice(alias($._statement_declaration, $.declaration), $.statement)
          ),

        // This is missing binary expressions, others were kept so that macro code can be parsed better and code examples
        _top_level_expression_statement: ($) => seq(optional($._expression_not_binary), ';'),

        expression_statement: ($) => seq(optional(choice($.expression, $.comma_expression)), ';'),

        if_statement: ($) =>
          prec.right(
            seq(
              'if',
              field('condition', $.parenthesized_expression),
              field('consequence', $._single_statement),
              optional(field('alternative', $.else_clause))
            )
          ),

        defer_statement: ($) => seq('_Defer', field('body', $._single_statement)),

        else_clause: ($) => seq('else', $._single_statement),

        switch_statement: ($) =>
          seq('switch', field('condition', $.parenthesized_expression), field('body', $._single_statement)),

        _single_statement: ($) => choice($.compound_statement, alias($._single_noncompound_statement, $.statement)),

        _single_noncompound_statement: ($) =>
          choice(alias($._single_case_statement, $.case_statement), alias($._single_non_case_statement, $.statement)),

        _single_non_case_statement: ($) =>
          choice(
            $._single_unattributed_non_case_statement,
            alias($._single_attributed_statement, $.attributed_statement)
          ),

        _single_unattributed_non_case_statement: ($) =>
          choice(
            $.expression_statement,
            $.switch_statement,
            $.return_statement,
            $.break_statement,
            $.continue_statement,
            $.goto_statement,
            $.seh_try_statement,
            $.seh_leave_statement,
            alias($._single_labeled_statement, $.labeled_statement),
            $.if_statement,
            $.defer_statement,
            $.while_statement,
            $.do_statement,
            $.for_statement
          ),

        _single_case_statement: ($) =>
          prec.dynamic(
            1,
            prec.right(
              seq(
                repeat($.attribute_declaration),
                choice(
                  seq('case', field('value', $.expression), optional(seq('...', field('end_value', $.expression)))),
                  'default'
                ),
                ':',
                optional($._single_case_body)
              )
            )
          ),
        _single_case_body: ($) =>
          prec.dynamic(
            1,
            choice(
              $._single_statement,
              alias($._statement_declaration, $.declaration),
              alias($._statement_type_definition, $.type_definition),
              alias(sym('preproc_if_in_single_case'), sym('preproc_if')),
              alias(sym('preproc_ifdef_in_single_case'), sym('preproc_ifdef'))
            )
          ),
        _single_labeled_statement: ($) =>
          seq(
            field('label', $._statement_identifier),
            ':',
            choice($._single_statement, alias($._statement_declaration, $.declaration))
          ),
        _single_attributed_statement: ($) =>
          seq(
            repeat1($.attribute_declaration),
            choice($.compound_statement, alias($._single_attributed_body_statement, $.statement))
          ),

        _single_attributed_body_statement: ($) => $._single_unattributed_non_case_statement,

        case_statement: ($) =>
          prec.dynamic(
            1,
            seq(
              repeat($.attribute_declaration),
              choice(
                seq('case', field('value', $.expression), optional(seq('...', field('end_value', $.expression)))),
                'default'
              ),
              ':',
              repeat($._case_statement_item),
              optional(alias($._case_label_tail, $.statement))
            )
          ),

        _case_statement_item: ($) =>
          prec.dynamic(
            1,
            choice(
              alias($._case_body_statement, $.statement),
              alias($._statement_declaration, $.declaration),
              alias($._statement_type_definition, $.type_definition)
            )
          ),

        _case_body_statement: ($) =>
          choice(
            alias($._case_body_unattributed_statement, $.statement),
            alias($._case_body_attributed_statement, $.attributed_statement)
          ),
        _case_body_unattributed_statement: ($) =>
          choice($._unlabeled_non_case_statement, alias($._case_body_labeled_statement, $.labeled_statement)),
        _case_body_labeled_statement: ($) =>
          seq(
            field('label', $._statement_identifier),
            ':',
            choice(alias($._statement_declaration, $.declaration), alias($._case_body_statement, $.statement))
          ),
        _case_body_attributed_statement: ($) =>
          prec(1, seq(repeat1($.attribute_declaration), alias($._case_body_unattributed_statement, $.statement))),
        _case_label_tail: ($) =>
          prec.dynamic(
            1,
            choice(
              alias($._case_label_chain, $.labeled_statement),
              alias($._case_label_attributes, $.attributed_statement)
            )
          ),
        _case_label_attributes: ($) =>
          seq(repeat1($.attribute_declaration), alias($._case_label_chain_statement, $.statement)),
        _case_label_chain_statement: ($) => alias($._case_label_chain, $.labeled_statement),
        _case_label_chain: ($) =>
          seq(field('label', $._statement_identifier), ':', alias($._case_label_statement, $.statement)),
        _case_label_statement: ($) => choice($.case_statement, alias($._case_label_tail, $.statement)),

        while_statement: ($) =>
          seq('while', field('condition', $.parenthesized_expression), field('body', $._single_statement)),

        do_statement: ($) =>
          seq('do', field('body', $._single_statement), 'while', field('condition', $.parenthesized_expression), ';'),

        for_statement: ($) => seq('for', '(', $._for_statement_body, ')', field('body', $._single_statement)),
        _for_statement_body: ($) =>
          seq(
            choice(
              field('initializer', alias($._statement_declaration, $.declaration)),
              field('initializer', alias($._for_empty_declaration, $.declaration)),
              seq(field('initializer', optional(choice($.expression, $.comma_expression))), ';')
            ),
            field('condition', optional(choice($.expression, $.comma_expression))),
            ';',
            field('update', optional(choice($.expression, $.comma_expression)))
          ),

        _for_empty_declaration: ($) => prec.dynamic(-1, seq($._statement_declaration_specifiers, ';')),

        return_statement: ($) => seq('return', optional(choice($.expression, $.comma_expression)), ';'),

        break_statement: () => seq('break', ';'),

        continue_statement: () => seq('continue', ';'),

        goto_statement: ($) =>
          seq(
            'goto',
            choice(
              field('label', $._statement_identifier),
              seq('*', field('label', choice($.expression, $.comma_expression)))
            ),
            ';'
          ),

        seh_try_statement: ($) =>
          seq('__try', field('body', $.compound_statement), choice($.seh_except_clause, $.seh_finally_clause)),

        seh_except_clause: ($) =>
          seq('__except', field('filter', $.parenthesized_expression), field('body', $.compound_statement)),

        seh_finally_clause: ($) => seq('__finally', field('body', $.compound_statement)),

        seh_leave_statement: () => seq('__leave', ';'),

        expression: ($) => choice($._expression_not_binary, $.binary_expression),

        _expression_not_binary: ($) =>
          choice(
            $.conditional_expression,
            $.assignment_expression,
            $.unary_expression,
            $.update_expression,
            $.cast_expression,
            $.pointer_expression,
            $.sizeof_expression,
            $.countof_expression,
            $.alignof_expression,
            $.offsetof_expression,
            $.va_arg_expression,
            $.generic_expression,
            $.subscript_expression,
            $.call_expression,
            $.field_expression,
            $.compound_literal_expression,
            $.identifier,
            alias('thread_local', $.identifier),
            alias(VA_ARG_KEYWORDS, $.identifier),
            $.number_literal,
            $._string,
            $.true,
            $.false,
            $.null,
            $.char_literal,
            $.parenthesized_expression,
            $.gnu_asm_expression,
            $.extension_expression,
            $.builtin_available_expression
          ),

        _string: ($) => prec.left(choice($.string_literal, $.raw_string_literal, $.concatenated_string)),

        raw_string_literal: () =>
          seq(
            token(
              seq(
                optional(seq(choice('L', 'U', 'u', seq('u', repeat(LINE_SPLICE), '8')), repeat(LINE_SPLICE))),
                'R',
                repeat(LINE_SPLICE),
                '"'
              )
            ),
            sym('_gnu_raw_string_body'),
            '"'
          ),

        comma_expression: ($) =>
          seq(field('left', $.expression), ',', field('right', choice($.expression, $.comma_expression))),

        conditional_expression: ($) =>
          prec.right(
            PREC.CONDITIONAL,
            seq(
              field('condition', $.expression),
              '?',
              optional(field('consequence', choice($.expression, $.comma_expression))),
              ':',
              field('alternative', $.expression)
            )
          ),

        _assignment_left_expression: ($) =>
          choice(
            alias(VA_ARG_KEYWORDS, $.identifier),
            $.identifier,
            $.call_expression,
            $.field_expression,
            $.pointer_expression,
            $.subscript_expression,
            $.parenthesized_expression
          ),

        assignment_expression: ($) =>
          prec.right(
            PREC.ASSIGNMENT,
            seq(
              field('left', $._assignment_left_expression),
              field('operator', choice('=', '*=', '/=', '%=', '+=', '-=', '<<=', '>>=', '&=', '^=', '|=')),
              field('right', $.expression)
            )
          ),

        pointer_expression: ($) =>
          prec.left(PREC.CAST, seq(field('operator', choice('*', '&')), field('argument', $.expression))),

        unary_expression: ($) =>
          prec.left(PREC.UNARY, seq(field('operator', choice('!', '~', '-', '+')), field('argument', $.expression))),

        binary_expression: ($) => {
          return choice(
            ...BINARY_OPERATORS.map(([operator, precedence]) => {
              const body = seq(field('left', $.expression), field('operator', operator), field('right', $.expression));
              return prec.left(precedence, operator === '&&' ? prec.dynamic(1, body) : body);
            })
          );
        },

        update_expression: ($) => {
          const argument = field('argument', $.expression);
          const operator = field('operator', choice('--', '++'));
          return choice(prec.right(PREC.UNARY, seq(operator, argument)), prec.left(PREC.CALL, seq(argument, operator)));
        },

        cast_expression: ($) =>
          prec(PREC.CAST, seq('(', field('type', $.type_descriptor), ')', field('value', $.expression))),

        type_descriptor: ($) =>
          seq(
            repeat(choice($.type_qualifier, $.attribute_specifier)),
            field('type', alias($._type_name_specifier, $.type_specifier)),
            repeat(choice($.type_qualifier, $.attribute_specifier)),
            field('declarator', optional($._abstract_declarator))
          ),

        sizeof_expression: ($) =>
          prec.dynamic(
            2,
            prec(
              PREC.SIZEOF,
              seq(
                'sizeof',
                choice(field('value', prec.dynamic(3, $.expression)), seq('(', field('type', $.type_descriptor), ')'))
              )
            )
          ),

        countof_expression: ($) =>
          prec(
            PREC.SIZEOF,
            seq(
              '_Countof',
              choice(
                field('value', prec.dynamic(3, $.expression)),
                prec.dynamic(2, seq('(', field('type', $.type_descriptor), ')'))
              )
            )
          ),

        alignof_expression: ($) =>
          prec.dynamic(
            2,
            prec(
              PREC.SIZEOF,
              seq(
                choice('__alignof__', '__alignof', '_alignof', 'alignof', '_Alignof'),
                seq('(', field('type', $.type_descriptor), ')')
              )
            )
          ),

        offsetof_expression: ($) =>
          prec(
            PREC.OFFSETOF,
            seq('offsetof', seq('(', field('type', $.type_descriptor), ',', field('member', $._field_identifier), ')'))
          ),

        va_arg_expression: ($) =>
          prec.dynamic(
            1,
            seq(VA_ARG_KEYWORDS, '(', field('value', $.expression), ',', field('type', $.type_descriptor), ')')
          ),

        generic_expression: ($) =>
          prec(
            PREC.CALL,
            seq('_Generic', '(', $.expression, ',', commaSep1(seq($.type_descriptor, ':', $.expression)), ')')
          ),

        subscript_expression: ($) =>
          prec(PREC.SUBSCRIPT, seq(field('argument', $.expression), '[', field('index', $.expression), ']')),

        call_expression: ($) =>
          prec(PREC.CALL, seq(field('function', $.expression), field('arguments', $.argument_list))),

        builtin_available_expression: ($) =>
          seq('__builtin_available', '(', commaSep1(choice($.platform_version, '*')), ')'),

        platform_version: ($) => seq(field('platform', $.identifier), field('version', $.version_number)),

        version_number: () => {
          const digits = String.raw`\d(?:${SPLICES}\d)*`;
          return token(prec(-1, new RegExp(String.raw`${digits}(?:${SPLICES}\.${SPLICES}${digits}){0,2}`)));
        },

        gnu_asm_expression: ($) =>
          prec(
            PREC.CALL,
            seq(
              choice('asm', '__asm__', '__asm'),
              repeat($.gnu_asm_qualifier),
              '(',
              field('assembly_code', choice($._asm_string_part, alias($._asm_string_sequence, $.concatenated_string))),
              optional(
                seq(
                  field('output_operands', $.gnu_asm_output_operand_list),
                  optional(
                    seq(
                      field('input_operands', $.gnu_asm_input_operand_list),
                      optional(
                        seq(
                          field('clobbers', $.gnu_asm_clobber_list),
                          optional(field('goto_labels', $.gnu_asm_goto_list))
                        )
                      )
                    )
                  )
                )
              ),
              ')'
            )
          ),

        _asm_string_part: ($) =>
          choice(
            $.string_literal,
            $.raw_string_literal,
            $.identifier,
            alias($._asm_string_macro_call, $.call_expression)
          ),
        _asm_string_macro_call: ($) => macroCallArguments($, 'function', $.identifier, sym('_preproc_macro_name')),
        _proved_preproc_macro_name: ($) => alias(sym('_trailing_macro_attribute_name'), $.identifier),
        _preproc_macro_name: ($) => $.identifier,
        _preproc_macro_arguments: ($) =>
          prec.dynamic(
            DECLARATOR_FALLBACK_PRECEDENCE,
            macroAttributeArgumentList(alias($._preproc_macro_argument, $.preproc_arg))
          ),
        _preproc_macro_argument: ($) => repeat1($._preproc_macro_piece),
        _preproc_macro_piece: ($) =>
          choice(
            $.identifier,
            $.string_literal,
            $.raw_string_literal,
            $.char_literal,
            alias($._preproc_number, $.number_literal),
            sym('_preproc_macro_punctuation'),
            '/',
            '\\',
            seq('(', repeat(choice($._preproc_macro_piece, ',')), ')')
          ),
        _asm_string_sequence: ($) => seq($._asm_string_part, repeat1($._asm_string_part)),

        gnu_asm_qualifier: () => choice('volatile', '__volatile__', 'inline', 'goto'),

        gnu_asm_output_operand_list: ($) => seq(':', commaSep(field('operand', $.gnu_asm_output_operand))),

        gnu_asm_output_operand: ($) =>
          seq(
            optional(seq('[', field('symbol', $.identifier), ']')),
            field('constraint', choice($.string_literal, $.raw_string_literal)),
            '(',
            field('value', $.expression),
            ')'
          ),

        gnu_asm_input_operand_list: ($) => seq(':', commaSep(field('operand', $.gnu_asm_input_operand))),

        gnu_asm_input_operand: ($) =>
          seq(
            optional(seq('[', field('symbol', $.identifier), ']')),
            field('constraint', choice($.string_literal, $.raw_string_literal)),
            '(',
            field('value', $.expression),
            ')'
          ),

        gnu_asm_clobber_list: ($) => seq(':', commaSep(field('register', $._string))),

        gnu_asm_goto_list: ($) => seq(':', commaSep(field('label', $.identifier))),

        extension_expression: ($) => seq('__extension__', $.expression),

        argument_list: ($) =>
          seq(
            '(',
            optional(
              seq(
                commaSep1(
                  choice($.expression, $.compound_statement, $.initializer_pair, prec.dynamic(-1, $.initializer_list))
                ),
                optional(',')
              )
            ),
            ')'
          ),

        field_expression: ($) =>
          seq(
            prec(PREC.FIELD, seq(field('argument', $.expression), field('operator', choice('.', '->')))),
            field('field', $._field_identifier)
          ),

        compound_literal_expression: ($) =>
          seq(
            '(',
            repeat(
              field('storage_class', alias($._compound_literal_storage_class_specifier, $.storage_class_specifier))
            ),
            field('type', $.type_descriptor),
            ')',
            field('value', $.initializer_list)
          ),

        _compound_literal_storage_class_specifier: () =>
          choice('static', 'constexpr', 'register', 'thread_local', '_Thread_local', '__thread'),

        parenthesized_expression: ($) => seq('(', choice($.expression, $.comma_expression, $.compound_statement), ')'),

        initializer_list: ($) => seq('{', optional($._initializer_sequence), '}'),

        _initializer_sequence: ($) =>
          choice(
            seq(
              $._initializer_element,
              optional(choice(seq(',', optional($._initializer_sequence)), $._initializer_directives))
            ),
            $._initializer_directives
          ),

        _initializer_directives: ($) =>
          seq(
            $._initializer_directive,
            optional(choice($._initializer_sequence, seq(',', optional($._initializer_sequence))))
          ),

        _initializer_directive: ($) =>
          choice(
            alias(sym('preproc_if_in_initializer_list'), sym('preproc_if')),
            alias(sym('preproc_ifdef_in_initializer_list'), sym('preproc_ifdef')),
            $.preproc_def,
            $.preproc_function_def,
            $.preproc_include,
            $.preproc_call
          ),

        _initializer_element: ($) => choice($.initializer_pair, $.expression, $.initializer_list),

        _initializer_branch: ($) => choice(seq(',', optional($._initializer_sequence)), $._initializer_sequence),

        ...preprocIf('_in_initializer_list', () => sym('_initializer_branch'), 0, false),

        initializer_pair: ($) =>
          choice(
            seq(
              field(
                'designator',
                repeat1(choice($.subscript_designator, $.field_designator, $.subscript_range_designator))
              ),
              '=',
              field('value', choice($.expression, $.initializer_list))
            ),
            seq(field('designator', $._field_identifier), ':', field('value', choice($.expression, $.initializer_list)))
          ),

        subscript_designator: ($) => seq('[', $.expression, ']'),

        subscript_range_designator: ($) =>
          seq('[', field('start', $.expression), '...', field('end', $.expression), ']'),

        field_designator: ($) => seq('.', $._field_identifier),

        number_literal: () => {
          const join = repeat(LINE_SPLICE);
          const hex = /[0-9a-fA-F]/;
          const decimal = /[0-9]/;
          const digits = (/** @type {RegExp} */ digit) =>
            seq(digit, repeat(seq(join, optional(seq("'", join)), digit)));
          const hexDigits = digits(hex),
            decimalDigits = digits(decimal);
          const hexPrefix = seq('0', join, /[xX]/, join);
          return token(
            seq(
              optional(seq(/[-+]/, join)),
              choice(
                seq(
                  choice(decimalDigits, seq('0', join, /[bB]/, join, decimalDigits), seq(hexPrefix, hexDigits)),
                  optional(seq(join, '.', optional(seq(join, hexDigits))))
                ),
                seq('.', join, decimalDigits),
                seq(hexPrefix, '.', join, hexDigits)
              ),
              optional(seq(join, /[eEpP]/, optional(seq(join, optional(seq(/[-+]/, join)), hexDigits)))),
              repeat(seq(join, /[uUlLwWfFbBdD]/))
            )
          );
        },

        char_literal: ($) =>
          seq(
            choice("L'", "u'", "U'", "u8'", "'"),
            repeat1(
              choice($.escape_sequence, $.invalid_escape_sequence, alias(token.immediate(/[^\\\n']/), sym('character')))
            ),
            "'"
          ),

        // Identifier is added to parse macros that are strings, like PRIu64.
        concatenated_string: ($) =>
          prec.right(
            seq(
              choice(
                seq($.identifier, choice($.string_literal, $.raw_string_literal)),
                seq(choice($.string_literal, $.raw_string_literal), choice($.string_literal, $.raw_string_literal)),
                seq(choice($.string_literal, $.raw_string_literal), $.identifier)
              ),
              repeat(choice($.string_literal, $.raw_string_literal, $.identifier))
            )
          ),

        string_literal: ($) =>
          seq(
            choice('L"', 'u"', 'U"', 'u8"', '"'),
            repeat(
              choice(
                alias(token.immediate(prec(1, /[^\\"\n]+/)), sym('string_content')),
                $.escape_sequence,
                $.invalid_escape_sequence
              )
            ),
            '"'
          ),

        escape_sequence: () => {
          const join = repeat(LINE_SPLICE);
          const hex = /[0-9a-fA-F]/;
          const octal = /[0-7]/;
          const hexDigit = seq(join, hex);
          const octalDigit = seq(join, octal);
          return token(
            prec(
              1,
              seq(
                '\\',
                choice(
                  /\r\n?|\n\r?/,
                  seq(
                    join,
                    choice(
                      /['"?\\abefnrtvE({%]/,
                      '[',
                      seq(/[xu]/, join, '{', repeat1(hexDigit), join, '}'),
                      seq('o', join, '{', repeat1(octalDigit), join, '}'),
                      seq('N', join, '{', repeat1(seq(join, /[^}\r\n]/)), join, '}'),
                      seq(octal, optional(octalDigit), optional(octalDigit)),
                      seq('x', repeat1(hexDigit)),
                      seq('u', ...Array.from({ length: 4 }, () => hexDigit)),
                      seq('U', ...Array.from({ length: 8 }, () => hexDigit))
                    )
                  )
                )
              )
            )
          );
        },

        invalid_escape_sequence: () => token(seq('\\', choice(/[^\r\n]/, /u[0-9a-fA-F]{1,3}/, /U[0-9a-fA-F]{1,7}/))),

        system_lib_string: () => token(seq('<', repeat(choice(/[^>\r\n]/, LINE_SPLICE, String.raw`\>`)), '>')),

        true: () => 'true',
        false: () => 'false',
        null: () => choice('NULL', 'nullptr'),

        // Names spelled like macros, or reserved for the implementation (C11 7.1.3) and so never a parameter's own name,
        // other than keywords (see `assertMacroCaseIdentifierSpellsNoKeyword`). Declared before `identifier` so that rule
        // order, not precedence, settles names both match in full; keywords lex through `identifier`, the word token.
        _macro_case_identifier: () => MACRO_CASE_IDENTIFIER,
        identifier: () =>
          new RegExp(
            String.raw`(?:\p{XID_Start}|\$|_|${UCN}|${C17_IDENTIFIER_START.source})(?:${SPLICES}(?:\p{XID_Continue}|\$|${UCN}|${C17_IDENTIFIER_CONTINUE.source}))*`,
            'u'
          ),
        _type_identifier: ($) => alias(choice($.identifier, VA_ARG_KEYWORDS), sym('type_identifier')),
        _field_identifier: ($) => alias(choice($.identifier, VA_ARG_KEYWORDS), sym('field_identifier')),
        _statement_identifier: ($) => alias(choice($.identifier, VA_ARG_KEYWORDS), sym('statement_identifier')),

        _empty_declaration: ($) =>
          choice(
            seq(
              repeat($.ms_declspec_modifier),
              choice($.macro_specifier, $._leading_conditional_macro_specifier),
              repeat(choice($.ms_declspec_modifier, $.macro_specifier, $._leading_conditional_macro_specifier)),
              $.type_specifier,
              repeat($.type_qualifier),
              ';'
            ),
            $._statement_empty_declaration
          ),

        _statement_empty_declaration: ($) =>
          seq(
            repeat(
              choice(
                $.ms_declspec_modifier,
                prec.dynamic(-1, $.storage_class_specifier),
                prec.dynamic(-1, $.type_qualifier)
              )
            ),
            $.type_specifier,
            repeat(choice($.type_qualifier, prec.dynamic(-1, $.storage_class_specifier))),
            ';'
          ),

        macro_specifier: ($) => prec.dynamic(-2, field('name', reserved('marker', $.identifier))),

        _function_macro_specifier: ($) => field('name', reserved('marker', $.identifier)),

        _defined_empty_macro: ($) => field('name', alias(sym('_known_empty_macro'), $.identifier)),
        _defined_parameter_annotation: ($) =>
          prec.dynamic(8, field('name', alias(sym('_known_parameter_annotation'), $.identifier))),
        _trailing_macro_specifier: ($) =>
          choice(
            sym('_defined_parameter_annotation'),
            sym('_defined_empty_macro'),
            trailingAnnotationRule($, (name) => field('name', name))
          ),

        _trailing_macro_call_expression: ($) =>
          trailingAnnotationRule($, (name) =>
            seq(field('function', name), field('arguments', alias($._parameter_macro_argument_list, $.argument_list)))
          ),

        _conditional_macro_specifier: () => alias(sym('_marker_preproc_ifdef'), sym('preproc_ifdef')),
        _leading_conditional_macro_specifier: () => alias(sym('_leading_marker_preproc_ifdef'), sym('preproc_ifdef')),

        _field_qualifier_directive: ($) =>
          conditionalMacroRule($, sym('_field_qualifier_ifdef'), sym('_field_qualifier_ifndef'), $.type_qualifier),

        _marker_preproc_ifdef: ($) =>
          conditionalMacroRule($, sym('_conditional_marker_ifdef'), sym('_conditional_marker_ifndef')),
        _leading_marker_preproc_ifdef: ($) =>
          conditionalMacroRule($, sym('_leading_conditional_marker_ifdef'), sym('_leading_conditional_marker_ifndef')),

        macro_type_specifier: ($) =>
          prec.dynamic(
            -1,
            seq(
              field('name', choice($.identifier, alias(VA_ARG_KEYWORDS, $.identifier))),
              choice(
                seq('(', field('type', $.type_descriptor), ')'),
                field('arguments', alias($._raw_string_macro_type_arguments, $.argument_list))
              )
            )
          ),

        _variadic_macro_type_specifier: ($) =>
          prec.dynamic(
            -2,
            seq(
              field('name', choice($.identifier, alias(VA_ARG_KEYWORDS, $.identifier))),
              '(',
              field('type', $.type_descriptor),
              repeat1(seq(',', optional(macroAttributeArgument($)))),
              ')'
            )
          ),

        _raw_string_macro_type_arguments: ($) =>
          seq('(', $._raw_string_type_argument, optional($._raw_string_type_tail), ')'),

        _raw_string_type_argument: ($) =>
          choice($.raw_string_literal, alias($._parenthesized_raw_string_type_argument, $.parenthesized_expression)),

        _parenthesized_raw_string_type_argument: ($) =>
          seq('(', $._raw_string_type_argument, optional($._raw_string_type_tail), ')'),

        // The opaque tail scanner stops before a balanced group's first brace, so those arguments are parsed here.
        _raw_string_type_tail: ($) =>
          choice(
            alias(sym('_raw_macro_type_tail'), $.preproc_arg),
            repeat1(
              seq(
                ',',
                optional(
                  choice(macroAttributeArgument($), alias(sym('_named_parameter_declaration'), $.parameter_declaration))
                )
              )
            )
          ),

        _preproc_number: () =>
          new RegExp(
            String.raw`(?:\d|\.${SPLICES}\d)(?:${SPLICES}(?:[\p{XID_Continue}.]|[eEpP]${SPLICES}[+-]|'${SPLICES}[_a-zA-Z0-9]|${UCN}))*`,
            'u'
          ),

        comment: () => token(choice(LINE_COMMENT, BLOCK_COMMENT)),
      },
    })
  ),
  {
    PREC,
    preprocIf,
    preprocessor,
    commaSep,
    commaSep1,
    declarationSpecifiers,
    assertMacroCaseIdentifierSpellsNoKeyword,
  }
);

/**
 * Throws when `_macro_case_identifier` matches a keyword of the grammar in full, since it would take the keyword's place
 * wherever both are valid. Returns the grammar unchanged.
 * @template T
 * @param {T} grammar
 * @returns {T}
 */
function assertMacroCaseIdentifierSpellsNoKeyword(grammar) {
  const whole = new RegExp(`^(?:${MACRO_CASE_IDENTIFIER.source})$`);
  for (const keyword of keywordStrings(grammar)) {
    if (whole.test(keyword)) {
      throw new Error(`_macro_case_identifier spells the keyword ${keyword}; add it to MACRO_CASE_KEYWORDS`);
    }
  }
  return grammar;
}

/**
 * Yields the string literals of a grammar outside `token(...)`, which are the candidates for keywords.
 * @param {unknown} node
 * @returns {Generator<string>}
 */
function* keywordStrings(node) {
  if (!node || typeof node !== 'object') return;
  const record = /** @type {Record<string, unknown>} */ (node);
  if (record.type === 'TOKEN' || record.type === 'IMMEDIATE_TOKEN') return;
  if (record.type === 'STRING' && typeof record.value === 'string') yield record.value;
  for (const child of Object.values(record)) yield* keywordStrings(child);
}

/**
 * Ranks a trailing parameter annotation against a leading marker (-2) that reads `int *A B` the other way: an
 * annotation named like a macro (`char **argv UNUSED`) outranks it, and any other name ranks below it
 * (`int *CC pointer`), since macro definitions are unknown.
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'identifier' | '_macro_case_identifier'>} $
 * @param {(name: import('./types/treeSitterDsl').Rule) => import('./types/treeSitterDsl').Rule} annotation
 */
function trailingAnnotationRule($, annotation) {
  return choice(
    prec.dynamic(-1, annotation(alias($._macro_case_identifier, $.identifier))),
    prec.dynamic(-3, annotation(reserved('marker', $.identifier)))
  );
}

/**
 * A leading marker with arguments in a parameter's pointer declarator.
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'_parameter_macro_argument_list' | 'argument_list'>} $
 * @param {number} precedence
 * @param {import('./types/treeSitterDsl').Rule} name
 */
function leadingMacroCallRule($, precedence, name) {
  return prec.dynamic(
    precedence,
    seq(field('function', name), field('arguments', alias($._parameter_macro_argument_list, $.argument_list)))
  );
}

/**
 * Excludes the same words after phase-2 line splicing, including when recursion continues an identifier prefix.
 * @param {string[]} words
 * @param {string} first
 * @param {string} rest
 * @param {boolean} continuation Whether a preceding identifier character permits splices before this suffix.
 * @returns {string}
 */
function identifierExcept(words, first, rest, continuation = false) {
  /** @type {Map<string, string[]>} */
  const byFirst = new Map();
  let excludesEmpty = false;
  for (const word of words) {
    if (word === '') {
      excludesEmpty = true;
      continue;
    }
    const character = word.charAt(0);
    byFirst.set(character, [...(byFirst.get(character) ?? []), word.slice(1)]);
  }
  const others = first
    .split('')
    .filter((character) => !byFirst.has(character))
    .join('');
  const prefix = continuation ? SPLICES : '';
  const alternatives = [`${prefix}[${others}](?:${SPLICES}[${rest}])*`];
  for (const [character, rests] of byFirst)
    alternatives.push(`${prefix}${character}${identifierExcept(rests, rest, rest, true)}`);
  return `(?:${alternatives.join('|')})${excludesEmpty ? '' : '?'}`;
}

/**
 * Build declaration specifiers, optionally retaining real types after a braced group guard.
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'macro_specifier' | '_declaration_specifiers' | '_declaration_modifiers' | 'type_specifier' | '_non_macro_declaration_modifiers'>} $
 * @param {boolean} [braced=false] Enable the guard for declaration owners; parameter and annotation readers keep it off.
 */
function declarationSpecifiers($, braced = false) {
  const specifiers = seq(
    repeat($._declaration_modifiers),
    ...(braced ? [sym('_braced_function_attribute_start')] : []),
    field('type', $.type_specifier),
    repeat(modifierWithTrailingMarkers($._non_macro_declaration_modifiers, knownMacroSpecifier($)))
  );
  return braced ? choice($._declaration_specifiers, specifiers) : specifiers;
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'comment' | 'pragma_operator' | 'preproc_arg'>} $
 * @param {import('./types/treeSitterDsl').Rule} directive
 * @param {import('./types/treeSitterDsl').Rule} argument
 */
function preprocCall($, directive, argument) {
  return seq(
    field('directive', directive),
    repeat(choice($.comment, $.pragma_operator)),
    optional(seq(field('argument', alias(argument, $.preproc_arg)), repeat(choice($.comment, $.pragma_operator)))),
    sym('_preproc_newline')
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'identifier' | 'macro_specifier' | 'type_qualifier'>} $
 * @param {import('./types/treeSitterDsl').Rule} ifdef
 * @param {import('./types/treeSitterDsl').Rule} ifndef
 * @param {import('./types/treeSitterDsl').Rule} [body]
 */
function conditionalMacroRule($, ifdef, ifndef, body = choice($.type_qualifier, $.macro_specifier)) {
  return seq(
    choice(alias(ifdef, '#ifdef'), alias(ifndef, '#ifndef')),
    field('name', $.identifier),
    body,
    preprocessor('endif')
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'ms_call_modifier'>} $
 * @param {import('./types/treeSitterDsl').Rule} declarator
 */
function parenthesizedDeclaratorRule($, declarator) {
  const parenthesized = seq('(', optional($.ms_call_modifier), field('declarator', declarator), ')');
  return choice(parenthesized, prec(2, seq($.ms_call_modifier, parenthesized)));
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'type_qualifier' | 'expression'>} $
 * @param {import('./types/treeSitterDsl').Rule} declarator
 */
function arrayDeclaratorRule($, declarator) {
  return prec(
    1,
    seq(
      field('declarator', declarator),
      '[',
      repeat(choice($.type_qualifier, 'static')),
      field('size', optional(choice($.expression, '*'))),
      ']'
    )
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'parameter_list' | 'gnu_asm_expression' | 'attribute_specifier'>} $
 * @param {import('./types/treeSitterDsl').Rule} declarator
 */
function parameterFunctionDeclaratorRule($, declarator) {
  return prec.right(
    2,
    seq(
      field('declarator', declarator),
      field('parameters', $.parameter_list),
      optional($.gnu_asm_expression),
      repeat($.attribute_specifier)
    )
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'ms_based_modifier' | 'ms_call_modifier' | 'attribute_declaration' | 'ms_pointer_modifier' | 'type_qualifier' | 'attribute_specifier' | 'macro_specifier' | '_conditional_macro_specifier'>} $
 * @param {import('./types/treeSitterDsl').Rule} declarator
 */
function pointerDeclaratorRule($, declarator) {
  return prec.right(
    seq(
      ...pointerDeclaratorHead($),
      repeat(pointerDeclaratorModifier($, $.macro_specifier, knownMacroSpecifier($), $._conditional_macro_specifier)),
      field('declarator', declarator)
    )
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'ms_based_modifier' | 'ms_call_modifier'>} $
 */
function pointerDeclaratorHead($) {
  return [optional($.ms_based_modifier), optional(prec.dynamic(2, $.ms_call_modifier)), '*'];
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'type_qualifier' | 'attribute_specifier' | 'attribute_declaration' | 'ms_pointer_modifier' | 'ms_call_modifier'>} $
 * @param {...import('./types/treeSitterDsl').Rule} markers
 */
function pointerDeclaratorModifier($, ...markers) {
  return choice(
    $.attribute_declaration,
    $.ms_pointer_modifier,
    $.type_qualifier,
    $.attribute_specifier,
    prec(-1, $.ms_call_modifier),
    ...markers
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'_guarded_type_specifiers' | '_marked_macro_type_specifiers' | '_macro_declaration_specifiers'>} $
 * @param {import('./types/treeSitterDsl').Rule} ordinary
 */
function functionDefinitionSpecifiers($, ordinary) {
  return choice(
    ordinary,
    seq(repeat(sym('_declaration_modifiers')), sym('_bare_post_type_markers')),
    $._guarded_type_specifiers,
    $._marked_macro_type_specifiers,
    $._macro_declaration_specifiers
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'ms_call_modifier' | '_old_style_declarator' | '_declarator' | 'declaration' | 'compound_statement'>} $
 * @param {import('./types/treeSitterDsl').Rule} specifiers
 * @param {boolean} oldStyle
 */
function functionDefinitionRule($, specifiers, oldStyle) {
  return seq(
    optional($.ms_call_modifier),
    specifiers,
    ...(oldStyle ? [] : [optional($.ms_call_modifier)]),
    choice(
      seq(
        optional(choice(sym('_post_type_function_attribute_start'), sym('_braced_function_attribute_start'))),
        field('declarator', oldStyle ? alias($._old_style_declarator, $._declarator) : $._declarator)
      ),
      seq(
        sym('_braced_function_attribute_start'),
        field('declarator', alias(sym('_braced_macro_declarator'), $._declarator))
      )
    ),
    ...(oldStyle ? [repeat1($.declaration)] : []),
    field('body', $.compound_statement)
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'storage_class_specifier' | 'ms_call_modifier' | '_declaration_declarators' | '_declaration_declarator' | '_declarator' | 'gnu_asm_expression' | 'init_declarator' | 'type_qualifier' | 'identifier' | 'macro_specifier'>} $
 * @param {import('./types/treeSitterDsl').Rule} specifiers
 * @param {import('./types/treeSitterDsl').Rule} modifiers
 * @param {boolean} allowInferredType
 * @param {import('./types/treeSitterDsl').Rule} [declarator]
 * @param {{guard?: import('./types/treeSitterDsl').Rule, bareMarkerInitializer?: boolean}} options
 */
function declarationRule(
  $,
  specifiers,
  modifiers,
  allowInferredType = true,
  declarator,
  { guard, bareMarkerInitializer = false } = {}
) {
  // The default declarator list is one shared rule so that each declaration form reuses its parse states.
  const items =
    declarator === undefined && guard === undefined && !bareMarkerInitializer
      ? $._declaration_declarators
      : declarationDeclarators($, declarator, guard, bareMarkerInitializer);
  const inferred = seq(repeat(modifiers), alias('auto', $.storage_class_specifier), repeat(modifiers));
  return choice(
    seq(
      prec.dynamic(
        1,
        allowInferredType ? choice(specifiers, prec.dynamic(DECLARATOR_FALLBACK_PRECEDENCE, inferred)) : specifiers
      ),
      items,
      ';'
    ),
    ...(allowInferredType
      ? [
          seq(
            choice(
              repeat(modifiers),
              seq(sym('_braced_macro_type_start'), repeat(sym('_non_macro_declaration_modifiers')))
            ),
            sym('_proved_inferred_auto'),
            alias('auto', $.storage_class_specifier),
            repeat(choice(sym('_declaration_modifiers'), knownMacroSpecifier($))),
            field('declarator', alias(sym('_inferred_init_declarator'), $.init_declarator)),
            optional(seq(',', $._declaration_declarators)),
            ';'
          ),
          seq(repeat1($.type_qualifier), commaSep1(field('declarator', choice($.identifier, $.init_declarator))), ';'),
        ]
      : [])
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'ms_call_modifier' | '_declaration_declarator' | '_declarator' | 'gnu_asm_expression' | 'init_declarator'>} $
 * @param {import('./types/treeSitterDsl').Rule} [declarator]
 * @param {import('./types/treeSitterDsl').Rule} [guard]
 * @param {boolean} [bareMarkerInitializer]
 */
function declarationDeclarators(
  $,
  declarator = $._declaration_declarator,
  guard = choice(sym('_post_type_function_attribute_start'), sym('_braced_function_attribute_start')),
  bareMarkerInitializer = false
) {
  const initialized = choice(
    bareMarkerInitializer
      ? seq(optional(guard), $.init_declarator)
      : choice($.init_declarator, seq(guard, alias(sym('_guarded_init_declarator'), $.init_declarator))),
    seq(sym('_braced_function_attribute_start'), alias(sym('_braced_macro_init_declarator'), $.init_declarator))
  );
  const item = choice(
    seq(optional($.ms_call_modifier), optional(guard), declarator, optional($.gnu_asm_expression)),
    seq(sym('_braced_function_attribute_start'), alias(sym('_braced_macro_declarator'), $._declarator)),
    initialized
  );
  return bareMarkerInitializer
    ? seq(field('declarator', initialized), repeat(seq(',', field('declarator', item))))
    : commaSep1(field('declarator', item));
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'initializer_list' | 'expression'>} $
 * @param {import('./types/treeSitterDsl').Rule} declarator
 */
function initDeclaratorRule($, declarator) {
  return seq(field('declarator', declarator), '=', field('value', choice($.initializer_list, $.expression)));
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'macro_specifier' | 'attribute_specifier' | 'attribute_declaration'>} $
 * @param {import('./types/treeSitterDsl').Rule} declarator
 */
function annotatedDeclarationItem($, declarator) {
  return seq(
    field('declarator', declarator),
    optional(modifierSequence(choice(knownMacroSpecifier($), $.attribute_specifier), $.attribute_declaration))
  );
}

/**
 * @param {import('./types/treeSitterDsl').Rule} first
 * @param {import('./types/treeSitterDsl').Rule} other
 */
function modifierSequence(first, other) {
  return seq(first, repeat(choice(first, other)));
}

/**
 * @param {import('./types/treeSitterDsl').Rule} ordinary
 * @param {import('./types/treeSitterDsl').Rule} known
 */
function modifierWithTrailingMarkers(ordinary, known) {
  return choice(ordinary, prec.right(1, seq(ordinary, repeat1(known))));
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'_declaration_specifiers' | '_non_macro_declaration_modifiers' | 'macro_specifier' | 'type_qualifier' | 'attribute_specifier' | 'attribute_declaration' | 'array_declarator' | '_macro_case_macro_specifier' | '_abstract_declarator'>} $
 * @param {boolean} requireName
 */
function parameterDeclaration($, requireName) {
  const annotation = alias(sym('_defined_parameter_annotation'), $.macro_specifier);
  const grouped = sym('_grouped_parameter_declarator');
  const namedGroup = prec.dynamic(2 - PREC.PAREN_DECLARATOR, field('declarator', grouped));
  const abstract = field('declarator', $._abstract_declarator);
  const trailing = repeat(choice($.attribute_specifier, knownMacroSpecifier($)));
  const attributes = choice($.attribute_specifier, $.attribute_declaration);
  const annotated = choice(
    sym('_annotated_parameter_declarator'),
    seq(
      field('declarator', alias(sym('_grouped_parameter_name'), sym('parenthesized_declarator'))),
      repeat(attributes),
      modifierSequence(knownMacroSpecifier($), attributes)
    )
  );
  const modifiers = repeat(
    choice($.type_qualifier, $.attribute_specifier, $.attribute_declaration, knownMacroSpecifier($))
  );
  return choice(
    seq(
      $._declaration_specifiers,
      knownMacroSpecifier($),
      modifiers,
      prec.dynamic(2 - PREC.PAREN_DECLARATOR, field('declarator', choice(grouped, $.array_declarator))),
      trailing
    ),
    seq(
      repeat(choice($._non_macro_declaration_modifiers, annotation)),
      field('type', sym('_bare_annotation_type')),
      choice(alias($._macro_case_macro_specifier, $.macro_specifier), annotation),
      modifiers,
      requireName ? choice(annotated, namedGroup) : optional(choice(annotated, abstract, namedGroup))
    ),
    seq(
      $._declaration_specifiers,
      repeat(choice($.type_qualifier, $.attribute_specifier, annotation)),
      requireName ? annotated : optional(choice(annotated, seq(abstract, trailing)))
    )
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'macro_specifier' | '_leading_conditional_macro_specifier' | 'type_qualifier' | '_type_definition_type' | '_non_identifier_type_specifier' | '_type_definition_declarators' | '_type_declarator' | 'attribute_specifier'>} $
 * @param {import('./types/treeSitterDsl').Rule} modifiers
 * @param {boolean} allowPrefixMarkers
 */
function typeDefinitionRule($, modifiers, allowPrefixMarkers) {
  return seq(
    optional(prec.dynamic(1, '__extension__')),
    ...(allowPrefixMarkers ? [repeat(choice($.macro_specifier, $._leading_conditional_macro_specifier))] : []),
    choice(
      seq(
        repeat($.type_qualifier),
        'typedef',
        choice(
          $._type_definition_type,
          seq(repeat($.type_qualifier), sym('_bare_post_type_markers'), repeat($.type_qualifier))
        )
      ),
      seq(
        repeat(modifiers),
        field('type', $._non_identifier_type_specifier),
        repeat(sym('_typedef_annotation')),
        'typedef',
        repeat(choice(sym('_typedef_annotation'), $._non_identifier_type_specifier))
      )
    ),
    $._type_definition_declarators,
    ';'
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'attributed_declarator' | 'pointer_declarator' | 'array_declarator' | 'parenthesized_declarator' | 'identifier'>} $
 * @param {import('./types/treeSitterDsl').Rule} functionDeclarator
 */
function declarationDeclaratorRule($, functionDeclarator) {
  return choice(
    alias(sym('_gnu_attributed_declarator'), $.attributed_declarator),
    objectDeclaratorRule($),
    functionDeclarator
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'attributed_declarator' | 'pointer_declarator' | 'array_declarator' | 'parenthesized_declarator' | 'identifier'>} $
 * @param {import('./types/treeSitterDsl').Rule} [pointer]
 */
function objectDeclaratorRule($, pointer = $.pointer_declarator) {
  return choice($.attributed_declarator, pointer, $.array_declarator, $.parenthesized_declarator, objectIdentifier($));
}

/** @param {import('./types/treeSitterDsl').GrammarSymbols<'identifier'>} $ */
function objectIdentifier($) {
  return choice(
    reserved('objectName', $.identifier),
    alias(sym('_contextual_type_name'), $.identifier),
    alias(VA_ARG_KEYWORDS, $.identifier)
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'_trailing_macro_attribute_specifier' | '_object_suffix_element' | 'attribute_specifier' | 'attribute_declaration' | 'macro_specifier' | 'gnu_asm_expression'>} $
 * @param {'ordinary' | 'known' | 'bare' | 'before-initializer'} form
 */
function gnuObjectAttributes($, form) {
  const macro = alias($._trailing_macro_attribute_specifier, $.attribute_specifier);
  const bare = bareObjectAnnotation($);
  const grouped = choice(macro, $.gnu_asm_expression);
  const anchored = seq(choice($.attribute_specifier, $.attribute_declaration), repeat($._object_suffix_element));
  const afterBare = seq(bare, repeat(choice(bare, grouped)));
  const guardedBare = seq(sym('_bare_object_suffix_start'), afterBare);
  if (form === 'before-initializer') return prec.dynamic(DECLARATOR_FALLBACK_PRECEDENCE, guardedBare);
  if (form === 'bare') return prec.right(seq(guardedBare, anchored));
  const tail = choice(seq(optional(afterBare), anchored), prec.dynamic(DECLARATOR_FALLBACK_PRECEDENCE, afterBare));
  const afterCall = seq(macro, repeat(grouped), optional(tail));
  const afterAssembler = choice(tail, afterCall);
  if (form === 'known') {
    const continuation = choice(
      anchored,
      afterCall,
      seq($.gnu_asm_expression, optional(afterAssembler)),
      seq(guardedBare, optional(anchored))
    );
    return prec.right(seq(repeat1(knownMacroSpecifier($)), optional(continuation)));
  }
  return prec.right(
    choice(anchored, sym('_known_object_attributes'), afterCall, seq($.gnu_asm_expression, afterAssembler))
  );
}

/** @param {import('./types/treeSitterDsl').GrammarSymbols<'macro_specifier'>} $ */
function bareObjectAnnotation($) {
  return choice(alias(sym('_function_macro_specifier'), $.macro_specifier), knownMacroSpecifier($));
}

/** @param {import('./types/treeSitterDsl').GrammarSymbols<'macro_specifier'>} $ */
function knownMacroSpecifier($) {
  return alias(choice(sym('_defined_parameter_annotation'), sym('_defined_empty_macro')), $.macro_specifier);
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'argument_list'>} $
 * @param {'function' | 'name'} callee
 * @param {import('./types/treeSitterDsl').Rule} name
 * @param {import('./types/treeSitterDsl').Rule} preprocName
 */
function macroCallArguments($, callee, name, preprocName) {
  return choice(
    seq(field(callee, name), field('arguments', alias(sym('_declaration_macro_attribute_arguments'), $.argument_list))),
    seq(field(callee, preprocName), field('arguments', alias(sym('_preproc_macro_arguments'), $.argument_list)))
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'identifier' | 'argument_list' | '_macro_attribute_argument_list'>} $
 * @param {'leading' | 'braced-leading' | 'post-type' | 'continuation' | 'post-type-continuation'} context
 */
function macroAttributeRule($, context) {
  const name = field('name', $.identifier);
  const ordinary = seq(name, field('arguments', alias($._macro_attribute_argument_list, $.argument_list)));
  const braced = seq(
    sym('_braced_function_attribute_start'),
    name,
    field('arguments', alias(sym('_declaration_macro_attribute_arguments'), $.argument_list))
  );
  if (context === 'braced-leading') return prec.dynamic(-2, braced);
  const guarded =
    context === 'continuation'
      ? ordinary
      : seq(
          sym(
            context === 'leading'
              ? '_function_attribute_start'
              : context === 'post-type'
                ? '_post_type_function_attribute_start'
                : '_post_type_function_attribute_suffix'
          ),
          ordinary
        );
  return prec.dynamic(-2, choice(guarded, braced));
}

/** @param {import('./types/treeSitterDsl').Rule} argument */
function macroAttributeArgumentList(argument) {
  return seq('(', optional(argument), repeat(seq(',', optional(argument))), ')');
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'expression' | 'parameter_declaration' | 'type_descriptor' | '_preproc_number' | 'number_literal' | 'compound_statement' | 'initializer_pair' | 'initializer_list'>} $
 * @param {import('./types/treeSitterDsl').Rule | false} [type] The type argument form, or `false` for none.
 */
function macroAttributeArgument($, type = prec.dynamic(-1, $.type_descriptor)) {
  return choice(
    $.expression,
    ...(type ? [type] : []),
    alias($._preproc_number, $.number_literal),
    $.compound_statement,
    $.initializer_pair,
    prec.dynamic(-1, $.initializer_list)
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'struct_specifier' | 'union_specifier' | 'enum_specifier' | 'typeof_specifier' | 'bit_int_specifier' | 'atomic_type_specifier' | 'primitive_type' | 'macro_type_specifier' | '_type_identifier'>} $
 * @param {import('./types/treeSitterDsl').RuleOrLiteral} sized
 * @param {import('./types/treeSitterDsl').RuleOrLiteral} bitInt
 */
function typeSpecifier($, sized, bitInt) {
  return choice(
    nonIdentifierTypeSpecifier($, sized, bitInt),
    $.macro_type_specifier,
    $._type_identifier,
    prec.dynamic(-1, alias('thread_local', sym('type_identifier')))
  );
}

/**
 * @param {import('./types/treeSitterDsl').GrammarSymbols<'struct_specifier' | 'union_specifier' | 'enum_specifier' | 'typeof_specifier' | 'bit_int_specifier' | 'atomic_type_specifier' | 'primitive_type'>} $
 * @param {import('./types/treeSitterDsl').RuleOrLiteral} sized
 * @param {import('./types/treeSitterDsl').RuleOrLiteral} bitInt
 */
function nonIdentifierTypeSpecifier($, sized, bitInt) {
  return choice(
    $.struct_specifier,
    $.union_specifier,
    $.enum_specifier,
    $.typeof_specifier,
    $.bit_int_specifier,
    $.atomic_type_specifier,
    alias(sized, sym('sized_type_specifier')),
    alias(bitInt, sym('sized_type_specifier')),
    $.primitive_type
  );
}

function sizeModifier() {
  return choice('signed', 'unsigned', 'long', 'short', '_Complex', '_Imaginary', '__complex__');
}

/**
 * @param {import('./types/treeSitterDsl').RuleOrLiteral} knownType
 * @param {boolean} allowImplicitType
 * @param {import('./types/treeSitterDsl').RuleOrLiteral} [opaqueType]
 * @param {boolean} allowStorage
 */
function sizedTypeSpecifier(knownType, allowImplicitType = false, opaqueType, allowStorage = true) {
  const modifier = sizeModifier();
  const qualifiers = allowStorage
    ? choice(sym('type_qualifier'), sym('storage_class_specifier'))
    : sym('type_qualifier');
  const attribute = prec.dynamic(2, sym('attribute_specifier'));
  const interleaved = repeat(choice(attribute, qualifiers));
  const nextModifier = choice(
    seq(repeat(qualifiers), modifier),
    seq(repeat(qualifiers), attribute, interleaved, prec.dynamic(1 - PREC.PAREN_DECLARATOR, modifier))
  );
  const modifiers = repeat(nextModifier);
  const plainModifiers = repeat(seq(repeat(qualifiers), modifier));
  const provenType = prec.dynamic(2 - PREC.PAREN_DECLARATOR, alias(sym('_known_type_word'), sym('type_identifier')));
  const knownTail = seq(repeat(qualifiers), field('type', choice(knownType, provenType)), modifiers);
  const attributedType = opaqueType ? choice(sym('_attributed_sized_base'), provenType) : knownType;
  const attributedTail = seq(interleaved, field('type', attributedType), modifiers);
  return choice(
    seq(field('type', knownType), repeat1(nextModifier)),
    seq(modifier, plainModifiers, allowImplicitType ? optional(knownTail) : knownTail),
    seq(
      modifier,
      plainModifiers,
      repeat(qualifiers),
      attribute,
      interleaved,
      choice(
        seq(field('type', attributedType), modifiers),
        seq(
          prec.dynamic(1 - PREC.PAREN_DECLARATOR, modifier),
          modifiers,
          allowImplicitType ? optional(attributedTail) : attributedTail
        )
      )
    ),
    ...(opaqueType === undefined
      ? []
      : [
          seq(field('type', opaqueType), modifier, modifiers),
          seq(modifier, plainModifiers, repeat(qualifiers), field('type', opaqueType), modifiers),
        ])
  );
}

/**
 *
 * @param {string} suffix
 *
 * @param {import('./types/treeSitterDsl').RuleBuilder<string>} content
 *
 * @param {number} precedence
 * @param {boolean} repeatContent
 *
 * @returns {import('./types/treeSitterDsl').RuleBuilders<string, string>}
 */
function preprocIf(suffix, content, precedence = 0, repeatContent = true) {
  function alternativeBlock() {
    return choice(
      ...['preproc_else', 'preproc_elif', 'preproc_elifdef'].map((name) =>
        suffix ? alias(sym(name + suffix), sym(name)) : sym(name)
      )
    );
  }

  return {
    ['preproc_if' + suffix]: ($) =>
      prec(
        precedence,
        seq(
          preprocessor('if'),
          field('condition', sym('_preproc_expression')),
          alias(token(/\r\n?|\n\r?/), '\n'),
          repeatContent ? repeat(content($)) : optional(content($)),
          field('alternative', optional(alternativeBlock())),
          preprocessor('endif')
        )
      ),

    ['preproc_ifdef' + suffix]: ($) =>
      prec(
        precedence,
        seq(
          choice(preprocessor('ifdef'), preprocessor('ifndef')),
          field('name', sym('identifier')),
          repeatContent ? repeat(content($)) : optional(content($)),
          field('alternative', optional(alternativeBlock())),
          preprocessor('endif')
        )
      ),

    ['preproc_else' + suffix]: ($) =>
      prec(precedence, seq(preprocessor('else'), repeatContent ? repeat(content($)) : optional(content($)))),

    ['preproc_elif' + suffix]: ($) =>
      prec(
        precedence,
        seq(
          preprocessor('elif'),
          field('condition', sym('_preproc_expression')),
          alias(token(/\r\n?|\n\r?/), '\n'),
          repeatContent ? repeat(content($)) : optional(content($)),
          field('alternative', optional(alternativeBlock()))
        )
      ),

    ['preproc_elifdef' + suffix]: ($) =>
      prec(
        precedence,
        seq(
          choice(preprocessor('elifdef'), preprocessor('elifndef')),
          field('name', sym('identifier')),
          repeatContent ? repeat(content($)) : optional(content($)),
          field('alternative', optional(alternativeBlock()))
        )
      ),
  };
}

/**
 * Creates a preprocessing directive token.
 *
 * @param {string} command
 *
 * @returns {import('./types/treeSitterDsl').AliasRule}
 */
function preprocessor(command) {
  return alias(sym('_preproc_' + command), '#' + command);
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {import('./types/treeSitterDsl').Rule} rule
 *
 * @returns {import('./types/treeSitterDsl').ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {import('./types/treeSitterDsl').Rule} rule
 *
 * @returns {import('./types/treeSitterDsl').SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

/** The literal also supplies keyword spellings for the generated scanner table.
 * @param {string} word
 */
function splicedWord(word) {
  return choice(word, seq(word[0] ?? '', ...Array.from(word.slice(1), (ch) => seq(repeat(LINE_SPLICE), ch))));
}

/**
 * @template {import('./types/treeSitterDsl').GrammarSchema<string>} Schema
 * @param {Schema} schema
 * @returns {Schema & import('./types/treeSitterDsl').GrammarSchema<import('./src/grammarRuleNames').GrammarRuleName>}
 */
function prepareCGrammar(schema) {
  assertMacroCaseIdentifierSpellsNoKeyword(schema);
  const rules = schema.grammar.rules;
  /** @type {Record<string, import('./types/treeSitterDsl').Rule>} */
  const spellings = {};
  for (const [name, rule] of Object.entries(rules)) rules[name] = spliceSyntaxLiterals(rule, spellings);
  const start = rules.translation_unit;
  if (!start) throw new Error('Expected the C translation unit start rule');
  schema.grammar.rules = { translation_unit: start, ...spellings, ...rules };
  return schema;
}

/**
 * @param {import('./types/treeSitterDsl').Rule} rule
 * @param {Record<string, import('./types/treeSitterDsl').Rule>} rules
 * @param {boolean} aliased
 * @returns {import('./types/treeSitterDsl').Rule}
 */
function spliceSyntaxLiterals(rule, rules, aliased = false) {
  if (rule.type === 'STRING' && /^(?:[A-Za-z_][A-Za-z_0-9]+|(?:[LuU]|u8)["']|[.><=+&|!*/%:^-]{2,})$/.test(rule.value)) {
    const word = rule.value;
    const suffix = /^\w+$/.test(word)
      ? word
      : Array.from(word, (ch) => (ch.codePointAt(0) ?? 0).toString(16)).join('_');
    const name = '_spliced_' + suffix;
    if (!rules[name]) rules[name] = token(splicedLiteralPattern(word));
    return choice(rule, aliased ? sym(name) : alias(sym(name), word));
  }
  if (rule.type === 'TOKEN' || rule.type === 'IMMEDIATE_TOKEN') return rule;
  if ('members' in rule)
    return { ...rule, members: rule.members.map((child) => spliceSyntaxLiterals(child, rules, aliased)) };
  if ('content' in rule)
    return { ...rule, content: spliceSyntaxLiterals(rule.content, rules, aliased || rule.type === 'ALIAS') };
  return rule;
}

/** @param {string} word */
function splicedLiteralPattern(word) {
  const chars = Array.from(word, (ch) => String.raw`\x` + (ch.codePointAt(0) ?? 0).toString(16).padStart(2, '0'));
  const splice = '(?:' + LINE_SPLICE.source + ')';
  const spellings = chars.slice(1).map((_, offset) => {
    const i = offset + 1;
    return chars.slice(0, i).join('') + splice + '+' + chars.slice(i).join(splice + '*');
  });
  return new RegExp(spellings.join('|'));
}
