/**
 * @file C grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

// @ts-check

// Tree-sitter injects its DSL before loading this CommonJS grammar.
const { grammar, alias, choice, conditionalList, field, optional, prec, repeat, repeat1, reserved, seq, sym, token } =
  /** @type {typeof globalThis & import('@willbooster/web-tree-sitter/dsl').DSL} */ (globalThis);

// oxlint-disable-next-line unicorn/prefer-module -- Tree-sitter loads this grammar as CommonJS.
const { primitiveTypeKeywords } = require('./src/grammarKeywords.cjs');

const FUNCTION_DEFINITION_DECLARATORS = [
  'function_declarator',
  '_function_declaration_declarator',
  '_function_declarator_with_directives',
  '_old_style_function_declarator',
  '_implicit_function_declarator',
  '_implicit_function_declarator_with_directives',
  '_braced_macro_function_declarator',
  '_wrapped_parameter_declarator',
];
const SIZED_TYPE_MODIFIERS = ['signed', 'unsigned', 'long', 'short', '_Complex', '_Imaginary', '__complex__'];
const TYPEOF_KEYWORDS = ['typeof', 'typeof_unqual', '__typeof__', '__typeof', '__typeof_unqual', '__typeof_unqual__'];
const TYPE_QUALIFIER_KEYWORDS = [
  'const',
  '__const',
  '__const__',
  'volatile',
  '__volatile',
  '__volatile__',
  'restrict',
  '__restrict__',
  '_Atomic',
  '_Noreturn',
  'noreturn',
  '_Nonnull',
  '_Nullable',
  '_Null_unspecified',
  '_Nullable_result',
];

const GNU_ATTRIBUTE_KEYWORDS = ['__attribute__', '__attribute'];
const MS_CALL_MODIFIERS = ['__cdecl', '__clrcall', '__stdcall', '__fastcall', '__thiscall', '__vectorcall'];
const MS_POINTER_MODIFIERS = {
  restrict: '__restrict',
  unsigned: '__uptr',
  signed: '__sptr',
  unaligned: ['_unaligned', '__unaligned'],
  size: ['__ptr32', '__ptr64'],
};
const POINTER_MODIFIER_KEYWORDS = [
  ...TYPE_QUALIFIER_KEYWORDS,
  ...GNU_ATTRIBUTE_KEYWORDS,
  ...MS_CALL_MODIFIERS,
  ...Object.values(MS_POINTER_MODIFIERS).flat(),
];

const C17_IDENTIFIER_START =
  /[\u{A8}\u{AA}\u{AD}\u{AF}\u{B2}-\u{B5}\u{B7}-\u{BA}\u{BC}-\u{BE}\u{C0}-\u{D6}\u{D8}-\u{F6}\u{F8}-\u{FF}\u{100}-\u{2FF}\u{370}-\u{167F}\u{1681}-\u{180D}\u{180F}-\u{1DBF}\u{1E00}-\u{1FFF}\u{200B}-\u{200D}\u{202A}-\u{202E}\u{203F}-\u{2040}\u{2054}\u{2060}-\u{206F}\u{2070}-\u{20CF}\u{2100}-\u{218F}\u{2460}-\u{24FF}\u{2776}-\u{2793}\u{2C00}-\u{2DFF}\u{2E80}-\u{2FFF}\u{3004}-\u{3007}\u{3021}-\u{302F}\u{3031}-\u{303F}\u{3040}-\u{D7FF}\u{F900}-\u{FD3D}\u{FD40}-\u{FDCF}\u{FDF0}-\u{FE1F}\u{FE30}-\u{FE44}\u{FE47}-\u{FFFD}\u{10000}-\u{1FFFD}\u{20000}-\u{2FFFD}\u{30000}-\u{3FFFD}\u{40000}-\u{4FFFD}\u{50000}-\u{5FFFD}\u{60000}-\u{6FFFD}\u{70000}-\u{7FFFD}\u{80000}-\u{8FFFD}\u{90000}-\u{9FFFD}\u{A0000}-\u{AFFFD}\u{B0000}-\u{BFFFD}\u{C0000}-\u{CFFFD}\u{D0000}-\u{DFFFD}\u{E0000}-\u{EFFFD}]/u;
const C17_IDENTIFIER_CONTINUE =
  /[\u{A8}\u{AA}\u{AD}\u{AF}\u{B2}-\u{B5}\u{B7}-\u{BA}\u{BC}-\u{BE}\u{C0}-\u{D6}\u{D8}-\u{F6}\u{F8}-\u{FF}\u{100}-\u{167F}\u{1681}-\u{180D}\u{180F}-\u{1FFF}\u{200B}-\u{200D}\u{202A}-\u{202E}\u{203F}-\u{2040}\u{2054}\u{2060}-\u{206F}\u{2070}-\u{218F}\u{2460}-\u{24FF}\u{2776}-\u{2793}\u{2C00}-\u{2DFF}\u{2E80}-\u{2FFF}\u{3004}-\u{3007}\u{3021}-\u{302F}\u{3031}-\u{303F}\u{3040}-\u{D7FF}\u{F900}-\u{FD3D}\u{FD40}-\u{FDCF}\u{FDF0}-\u{FE44}\u{FE47}-\u{FFFD}\u{10000}-\u{1FFFD}\u{20000}-\u{2FFFD}\u{30000}-\u{3FFFD}\u{40000}-\u{4FFFD}\u{50000}-\u{5FFFD}\u{60000}-\u{6FFFD}\u{70000}-\u{7FFFD}\u{80000}-\u{8FFFD}\u{90000}-\u{9FFFD}\u{A0000}-\u{AFFFD}\u{B0000}-\u{BFFFD}\u{C0000}-\u{CFFFD}\u{D0000}-\u{DFFFD}\u{E0000}-\u{EFFFD}]/u;

const PREC = {
  PAREN_DECLARATOR: -10,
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
// Prefer the visible typedef in IN(1) OUT WORD, but cancel that preference if it requires
// treating an ordinary name as a marker, as in IN(1) off_t WORD.
const ANNOTATED_TYPE_PRECEDENCE = 20;
// `STEP(x)` also reads as a macro type whose declarator is on the next line, as in `STEP(x)\n done(x);`.
const MACRO_LINE_PRECEDENCE = 100;
const TRAILING_ANNOTATION_PRECEDENCE = 20;
const TYPE_ARGUMENT_PRECEDENCE = PREC.PAREN_DECLARATOR;
const MACRO_CALL_ARGUMENT_PRECEDENCE = 2 - TYPE_ARGUMENT_PRECEDENCE;

const GUARDED_OPERATORS = ['&&', '||', '|'];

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

const LINE_SPLICE = /\\(?:\r\n?|\n\r?)/;
const UCN = String.raw`\\u[0-9a-fA-F]{4}|\\U[0-9a-fA-F]{8}`;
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
  ...primitiveTypeKeywords.filter((keyword) => keyword.startsWith('__')),
  ...POINTER_MODIFIER_KEYWORDS.filter((keyword) => keyword.startsWith('__')),
  'NULL',
  '__alignof',
  '__alignof__',
  '__asm',
  '__asm__',
  '__based',
  '__builtin_available',
  '__builtin_va_arg',
  '__complex__',
  '__declspec',
  '__except',
  '__extension__',
  '__finally',
  '__forceinline',
  '__inline',
  '__inline__',
  '__leave',
  '__thread',
  '__try',
  '__typeof',
  '__typeof__',
  '__typeof_unqual',
  '__typeof_unqual__',
];
const extendedTypeKeywords = primitiveTypeKeywords.filter((name) => name.startsWith('_') || name === 'bool');
const coreTypeKeywords = primitiveTypeKeywords.filter((name) => !extendedTypeKeywords.includes(name));
const UPPER_CASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const IDENTIFIER_CHARACTERS = `${UPPER_CASE}abcdefghijklmnopqrstuvwxyz0123456789_`;
const MACRO_CASE_IDENTIFIER = new RegExp(
  `${identifierExcept(
    ['', ...MACRO_CASE_KEYWORDS.filter((keyword) => !keyword.startsWith('__'))],
    `${UPPER_CASE}_`,
    `${UPPER_CASE}0123456789_`
  )}|__${identifierExcept(
    MACRO_CASE_KEYWORDS.filter((keyword) => keyword.startsWith('__')).map((keyword) => keyword.slice(2)),
    IDENTIFIER_CHARACTERS,
    IDENTIFIER_CHARACTERS
  )}`
);

// oxlint-disable-next-line unicorn/prefer-module -- This package is CommonJS, so tree-sitter loads grammar.js as CommonJS.
module.exports = Object.assign(
  prepareCGrammar(
    grammar({
      name: 'c',
      nameRoles: {
        identifiers: ['identifier', 'type_identifier', 'preproc_arg'],
        fileRoles: [
          'callableSuffix',
          'literalAttribute',
          'objectMacro',
          'suffixObjectMacro',
          'functionMacro',
          'terminatedMacro',
        ],
        fileRoleGroups: { callableSuffix: ['objectMacro', 'suffixObjectMacro', 'literalAttribute', 'functionMacro'] },
        guardedUses: [
          '_function_body_macro',
          '_visible_group_value',
          '_visible_cast_type',
          '_joined_suffix_callee',
          '_literal_suffix_callee',
          '_empty_suffix_callee',
          '_literal_parameter_attribute_name',
          '_visible_return_name',
          '_literal_attribute_name',
          '_literal_attribute_tail',
          '_visible_annotation_name',
          '_known_post_type_name',
          '_table_marker_name',
          '_table_function_name',
          '_table_terminated_name',
        ],
        requiredUses: [
          '_known_suffix_marker',
          '_known_parameter_marker',
          '_known_parameter_initial',
          '_confirmed_type',
          '_confirmed_parameter_macro_case_type',
          '_known_header_macro_name',
          '_terminated_header_macro_name',
        ],
        uses: {
          callableSuffix: ['_joined_suffix_callee'],
          literalAttribute: [
            '_literal_suffix_callee',
            '_literal_parameter_attribute_name',
            '_literal_attribute_name',
            '_literal_attribute_tail',
          ],
          type: [
            '_type_name_descriptor',
            '_visible_cast_type',
            '_confirmed_type',
            '_confirmed_parameter_macro_case_type',
            '_parameter_annotation_type',
            '_parameter_macro_case_type',
            'type_specifier',
            '_annotation_type_specifier',
          ],
          suffixObjectMacro: ['_known_suffix_marker', '_function_body_macro'],
          objectMacro: [
            '_empty_suffix_callee',
            '_table_marker_name',
            '_known_parameter_marker',
            '_known_parameter_initial',
          ],
          functionMacro: [
            '_visible_return_name',
            '_table_function_name',
            '_visible_annotation_name',
            '_known_header_macro_name',
            '_known_post_type_name',
          ],
          terminatedMacro: ['_table_terminated_name', '_terminated_header_macro_name'],
          value: [
            '_sizeof_name',
            '_visible_group_value',
            'expression',
            'macro_specifier',
            '_header_macro_name',
            '_header_split_name',
            '_header_raw_name',
            '_header_run_name',
            '_implicit_function_name',
            '_declarator',
            '_macro_case_unattributed_declarator',
            '_macro_case_macro_specifier',
            '_parameter_declarator',
            '_macro_type_name',
          ],
        },
        bindings: [
          { rule: '_literal_attribute_def', field: 'name', role: 'literalAttribute' },
          { rule: '_role_typedef_item', role: 'type', field: 'declarator*' },
          // Recovery can read an unknown header type as a declarator before its comma or semicolon is reached.
          { rule: '_declaration_declarator', role: 'value', field: 'declarator*', onlyWhenBound: true },
          ...[
            'function_definition',
            '_conditional_function_definition',
            '_old_style_function_definition',
            '_statement_function_definition',
            '_macro_return_definition',
            '_header_explicit_function_definition',
          ].map((rule) => ({ rule, role: 'value', field: 'declarator*' })),
          ...FUNCTION_DEFINITION_DECLARATORS.map((rule) => ({
            rule,
            role: 'value',
            field: 'declarator*',
            nextScope: '{',
          })),
          { rule: 'enumerator', role: 'value', field: 'name' },
          { rule: '_empty_preproc_def', field: 'name', role: 'objectMacro' },
          { rule: '_valued_preproc_def', field: 'name', role: 'suffixObjectMacro' },
          { rule: '_preproc_undef_directive', field: 'argument', fileScope: true },
          { rule: '_ordinary_preproc_function_def', role: 'functionMacro', field: 'name' },
          { rule: '_terminated_preproc_function_def', role: 'terminatedMacro', field: 'name' },
          { rule: '_value_initializer_name', role: 'value', field: 'declarator*' },
          ...['parameter_declaration', '_macro_attribute_parameter'].map((rule) => ({
            rule,
            role: 'value',
            field: 'declarator*',
          })),
          { rule: '_exported_function', role: 'value', field: 'declarator*' },
          { rule: '_ordinary_item', role: 'value', field: 'declarator*' },
          { rule: '_macro_declaration_declarator', role: 'value', field: 'declarator*' },
        ],
        scopes: [
          // C declares the enumerators of an enum defined in a member type in the enclosing scope.
          {
            open: ['{', '_conditional_body_start', '_shared_if_start'],
            close: ['}', '_scoped_conditional_body', '_open_if_block'],
            transparentIn: ['enumerator_list', 'field_declaration_list'],
          },
          {
            open: ['_conditional_signatures_start', '_braced_signatures_start'],
            owner: '_shared_signature_definition',
          },
          { open: '_old_style_declarations_start', owner: '_implicit_old_style_body' },
          { open: '_typed_old_style_declarations_start', owner: '_typed_old_style_body' },
          { open: 'for', owner: 'for_statement' },
          { open: 'if', close: ['if_statement', '_open_if_header', '_header_if_keyword'] },
          { open: 'while', owner: 'while_statement' },
          { open: 'switch', owner: 'switch_statement' },
          {
            open: ['#if', '#ifdef', '#ifndef'],
            close: '#endif',
            reset: ['#elif', '#elifdef', '#elifndef'],
            otherwise: ['#else'],
          },
          {
            open: '(',
            close: ')',
            transparentIn: ['_role_for_header', '_shared_signature_parameters', '_shared_old_style_parameters'],
            nextScope: '{',
            nextScopeIn: ['parameter_list', '_macro_parameter_list', '_old_style_parameter_list'],
            nextScopeAt: {
              rule: [
                ...FUNCTION_DEFINITION_DECLARATORS,
                'parenthesized_declarator',
                'array_declarator',
                'pointer_declarator',
                'attributed_declarator',
                '_gnu_attributed_declarator',
              ],
              scopeField: 'parameters',
              innerField: 'declarator',
            },
          },
        ],
      },

      conflicts: () => [
        [sym('type_specifier'), sym('_sizeof_name')],
        [sym('_header_token_group'), sym('_operator_argument')],
        [sym('preproc_if_in_typedef'), sym('_parameter_if')],
        [sym('preproc_ifdef_in_typedef'), sym('_parameter_if')],
        [sym('_parameter_declaration_specifiers'), sym('_parameter_post_type_marker'), sym('type_descriptor')],
        [
          sym('_literal_attribute_name'),
          sym('_visible_annotation_name'),
          sym('_leading_macro_call_expression'),
          sym('type_specifier'),
          sym('_macro_type_name'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_later_macro_call_expression'),
        ],
        [
          sym('_confirmed_parameter_macro_case_type'),
          sym('_parameter_macro_case_type'),
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_later_macro_call_expression'),
        ],
        [
          sym('_confirmed_parameter_macro_case_type'),
          sym('_parameter_macro_case_type'),
          sym('_known_parameter_marker'),
          sym('_macro_case_macro_specifier'),
        ],
        [sym('_marked_parameter_specifiers'), sym('_marked_parameter_abstract_specifiers'), sym('_typed_sizing_run')],
        [sym('_known_parameter_initial'), sym('_sized_type_identifier'), sym('macro_specifier')],
        [
          sym('_confirmed_type'),
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_later_macro_call_expression'),
        ],
        [sym('_confirmed_type'), sym('_known_parameter_initial'), sym('macro_specifier')],
        [
          sym('_confirmed_parameter_macro_case_type'),
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_later_macro_call_expression'),
        ],
        [
          sym('_confirmed_parameter_macro_case_type'),
          sym('_known_parameter_marker'),
          sym('_macro_case_macro_specifier'),
        ],
        [sym('_parameter_annotation_type'), sym('_known_parameter_initial'), sym('macro_specifier')],
        [sym('_parameter_macro_case_type'), sym('_known_parameter_marker'), sym('_macro_case_macro_specifier')],
        [
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_later_macro_call_expression'),
          sym('_macro_case_macro_specifier'),
        ],
        [
          sym('_marked_parameter_specifiers'),
          sym('_marked_parameter_abstract_specifiers'),
          sym('type_specifier'),
          sym('_typed_sizing_run'),
        ],
        [
          sym('_declaration_modifiers'),
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_parameter_specifiers'),
          sym('type_descriptor'),
        ],
        [
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_parameter_specifiers'),
          sym('_sized_type_gap_item'),
        ],
        [
          sym('_known_parameter_call'),
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_parameter_specifiers'),
        ],
        [sym('_marked_parameter_abstract_specifiers'), sym('_parameter_modifier_group')],
        [
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_parameter_specifiers'),
          sym('_parameter_modifier_group'),
        ],
        [
          sym('_known_parameter_initial'),
          sym('_parameter_post_type_marker'),
          sym('macro_specifier'),
          sym('type_specifier'),
        ],
        [
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_parameter_specifiers'),
          sym('_parameter_post_type_marker'),
          sym('type_specifier'),
        ],
        [
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_parameter_specifiers'),
          sym('_parameter_declaration_specifiers'),
          sym('_parameter_modifier_group'),
        ],
        [
          sym('_confirmed_type'),
          sym('_declarator'),
          sym('_known_parameter_initial'),
          sym('_parameter_annotation_type'),
          sym('_parameter_declarator'),
          sym('_parameter_post_type_marker'),
          sym('_parameter_suffix_plain'),
          sym('macro_specifier'),
          sym('type_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_declarator'),
          sym('_parameter_annotation_type'),
          sym('_parameter_declarator'),
          sym('_parameter_post_type_marker'),
          sym('_parameter_suffix_plain'),
          sym('type_specifier'),
        ],
        [sym('_marked_parameter_abstract_specifiers'), sym('_marked_parameter_specifiers'), sym('type_specifier')],
        [
          sym('_declaration_modifiers'),
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_parameter_specifiers'),
          sym('_parameter_modifier_group'),
        ],
        [sym('_marked_parameter_abstract_specifiers')],
        [sym('_marked_parameter_abstract_specifiers'), sym('_marked_parameter_specifiers')],
        [
          sym('_declaration_modifiers'),
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_parameter_specifiers'),
        ],
        [
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_parameter_specifiers'),
          sym('_parameter_declaration_specifiers'),
        ],
        [sym('_parameter_annotation_marker'), sym('_parameter_post_type_marker')],
        [sym('_parameter_declaration_specifiers'), sym('_parameter_post_type_marker')],
        [sym('_parameter_post_type_marker'), sym('macro_specifier'), sym('type_specifier')],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_known_parameter_initial'),
          sym('_parameter_post_type_marker'),
          sym('type_specifier'),
          sym('macro_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_parameter_post_type_marker'),
          sym('type_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_known_parameter_initial'),
          sym('_parameter_suffix_plain'),
          sym('type_specifier'),
          sym('macro_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_known_parameter_initial'),
          sym('_declarator'),
          sym('_parameter_suffix_plain'),
          sym('attributed_declarator'),
          sym('type_specifier'),
          sym('macro_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_parameter_suffix_plain'),
          sym('type_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_declarator'),
          sym('_parameter_suffix_plain'),
          sym('attributed_declarator'),
          sym('type_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_known_parameter_initial'),
          sym('_declarator'),
          sym('attributed_declarator'),
          sym('type_specifier'),
          sym('macro_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_declarator'),
          sym('attributed_declarator'),
          sym('type_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_known_parameter_initial'),
          sym('type_specifier'),
          sym('expression'),
          sym('macro_specifier'),
        ],
        [sym('_confirmed_type'), sym('_parameter_annotation_type'), sym('type_specifier'), sym('expression')],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_known_parameter_initial'),
          sym('macro_specifier'),
        ],
        [
          sym('_confirmed_type'),
          sym('_parameter_annotation_type'),
          sym('_known_parameter_initial'),
          sym('type_specifier'),
          sym('macro_specifier'),
        ],
        [sym('_confirmed_type'), sym('_parameter_annotation_type'), sym('type_specifier')],
        [
          sym('_literal_attribute_name'),
          sym('_header_macro_name'),
          sym('type_specifier'),
          sym('expression'),
          sym('_empty_type_macro'),
          sym('_macro_type_name'),
        ],
        [sym('_known_table_group'), sym('expression_statement')],
        [sym('_marked_parameter_specifiers')],
        [sym('_typed_sizing_run')],
        [sym('_sized_type_gap_item'), sym('_typedef_modifier')],
        [sym('_sized_type_gap_item'), sym('_typedef_gap_item')],
        [sym('_sizing_run')],
        [
          sym('_literal_attribute_name'),
          sym('_table_terminated_name'),
          sym('_table_function_name'),
          sym('_header_macro_name'),
          sym('type_specifier'),
          sym('expression'),
          sym('_empty_type_macro'),
          sym('_macro_type_name'),
        ],
        [sym('preproc_else_in_logical_suffix'), sym('binary_expression')],
        [sym('_preproc_group_in_logical_suffix'), sym('binary_expression')],
        [sym('expression_statement'), sym('binary_expression'), sym('initializer_pair')],
        [sym('binary_expression'), sym('initializer_pair')],
        [sym('enumerator'), sym('binary_expression')],
        [sym('binary_expression'), sym('_initializer_element')],
        [sym('_standalone_header_marker'), sym('_table_marker_name'), sym('expression'), sym('macro_specifier')],
        [sym('_initializer_value'), sym('binary_expression')],
        [sym('comma_expression'), sym('binary_expression')],
        [sym('_guarded_value'), sym('binary_expression')],
        [sym('expression_statement'), sym('binary_expression'), sym('_initializer_element')],
        [sym('binary_expression'), sym('_call_argument_list')],
        [sym('expression'), sym('macro_specifier')],
        [sym('binary_expression'), sym('extension_expression')],
        [sym('_table_marker_name'), sym('expression'), sym('macro_specifier')],
        [sym('_header_keyword_evidence'), sym('_header_other_group'), sym('_header_token_call')],
        [sym('_header_token_group'), sym('_header_token_call'), sym('expression')],
        [sym('_specifier_annotation_call'), sym('macro_specifier')],
        [
          sym('_statement_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
        ],
        [sym('_declaration_modifiers'), sym('_statement_empty_declaration')],
        [
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_empty_declaration'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_empty_declaration'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('declaration'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_empty_declaration'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_empty_declaration'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
        ],
        [sym('type_specifier'), sym('_typed_sizing_run'), sym('_conditional_call_operand')],
        [sym('_typed_sizing_run'), sym('_conditional_call_operand')],
        [sym('_typed_sizing_run'), sym('_explicit_macro_type_argument')],
        [
          sym('_header_token_group'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('_typed_sizing_run'),
        ],
        [sym('type_specifier'), sym('_typed_sizing_run'), sym('field_declaration')],
        [sym('_header_token_group'), sym('type_specifier'), sym('_typed_sizing_run')],
        [sym('_header_token_group'), sym('_typed_sizing_run')],
        [sym('_known_annotation_type_specifier'), sym('_typed_sizing_run')],
        [sym('_known_annotation_type_specifier'), sym('type_specifier'), sym('_typed_sizing_run')],
        [sym('_annotation_type_specifier'), sym('_typed_sizing_run')],
        [sym('_evidenced_attribute_specs'), sym('type_specifier'), sym('_typed_sizing_run')],
        [sym('_annotation_type_specifier'), sym('_typedef_base'), sym('type_specifier'), sym('_typed_sizing_run')],
        [sym('_annotation_type_specifier'), sym('type_specifier'), sym('_typed_sizing_run')],
        [
          sym('_annotation_type_specifier'),
          sym('_known_annotation_type_specifier'),
          sym('type_specifier'),
          sym('_typed_sizing_run'),
        ],
        [sym('type_specifier'), sym('_typed_sizing_run')],
        [sym('_typedef_base'), sym('type_specifier'), sym('_typed_sizing_run')],
        [
          sym('_evidenced_attribute_specs'),
          sym('_annotation_type_specifier'),
          sym('_typedef_base'),
          sym('type_specifier'),
          sym('_typed_sizing_run'),
        ],
        [sym('_typedef_base'), sym('_typed_sizing_run')],
        [
          sym('_evidenced_attribute_specs'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('_typed_sizing_run'),
        ],
        [sym('sized_type_specifier'), sym('_typed_sizing_run')],
        [sym('_parenthesized_type_specifier'), sym('_typed_sizing_run')],
        [sym('_parenthesized_type_specifier'), sym('type_specifier'), sym('_typed_sizing_run')],
        [sym('_header_token_keyword'), sym('_enum_start')],
        [sym('_header_extra_token_keyword'), sym('_typedef_size'), sym('_sizing_run')],
        [sym('_header_extra_token_keyword'), sym('_sizing_run')],
        [sym('_typedef_size'), sym('_sizing_run')],
        [sym('_preproc_group_in_declarator_suffix'), sym('_preproc_group_in_function_body')],
        [sym('_preproc_branch_in_enumerator_list'), sym('_preproc_branch_in_enumerator_list_no_comma')],
        [sym('_declarator_suffix_directive'), sym('_preproc_group_in_function_body')],
        [sym('_preproc_group_in_enumerator_directives'), sym('_preproc_group_in_declarator_suffix')],
        [sym('_preproc_group_in_raw_macro_group'), sym('_preproc_group_in_statement')],
        [sym('_preproc_group_in_raw_macro_group'), sym('_preproc_group_in_call_argument')],
        [sym('_header_call_or_markers_ifdef'), sym('_preproc_group_in_table'), sym('_header_preproc_item')],
        [sym('_preproc_group_in_table'), sym('_preproc_group_in_header')],
        [sym('_preproc_group_in_declarator_suffix'), sym('_declaration_modifiers')],
        [sym('_preproc_group_in_declarator_suffix'), sym('_preproc_group_in_function_signature')],
        [sym('_preproc_group_in_statement'), sym('_preproc_group_in_initializer_list')],
        [
          sym('_preproc_group_in_raw_macro_group'),
          sym('_preproc_group_in_statement'),
          sym('_preproc_group_in_initializer_list'),
        ],
        [sym('_preproc_group_in_enumerator_list'), sym('_preproc_group_in_enumerator_list_no_comma')],
        [sym('_preproc_group_in_table'), sym('_header_marker_group'), sym('_header_preproc_item')],
        [sym('_preproc_group_in_table'), sym('_header_preproc_item')],
        [sym('_function_rest'), sym('_initialized_declarator')],
        [sym('_header_extra_token_keyword'), sym('_case_label')],
        [
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('attributed_statement'),
          sym('_case_label'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('attributed_statement'),
          sym('_case_label'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('attributed_statement'),
          sym('_case_label'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('attributed_statement'),
          sym('_case_label'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_file_attributed_statement'),
          sym('_case_label'),
        ],
        [
          sym('_parameter_pointer_with_directive'),
          sym('_parameter_pointer_declarator'),
          sym('abstract_pointer_declarator'),
          sym('_macro_pointer_chain'),
        ],
        [
          sym('_parameter_pointer_declarator'),
          sym('_abstract_pointer_annotations'),
          sym('abstract_pointer_declarator'),
          sym('_macro_pointer_chain'),
        ],
        [
          sym('_parameter_pointer_with_directive'),
          sym('_parameter_pointer_declarator'),
          sym('_abstract_pointer_annotations'),
          sym('abstract_pointer_declarator'),
          sym('_macro_pointer_chain'),
        ],
        [sym('_parameter_declaration_specifiers'), sym('type_descriptor')],
        [sym('_sized_type_gap_item'), sym('_enum_underlying_type')],
        [sym('_sized_type_gap_item'), sym('field_declaration')],
        [sym('_marked_declaration_specifiers'), sym('_explicit_macro_type_argument')],
        [
          sym('_declarator'),
          sym('_parameter_declarator'),
          sym('_parameter_suffix_plain'),
          sym('attributed_declarator'),
          sym('macro_specifier'),
        ],
        [sym('_parameter_pointer_with_directive'), sym('_abstract_pointer_annotations')],
        [sym('_parameter_pointer_group'), sym('_abstract_pointer_annotation_group')],
        [
          sym('_parameter_pointer_declarator'),
          sym('_abstract_pointer_annotations'),
          sym('abstract_pointer_declarator'),
        ],
        [
          sym('_parameter_pointer_with_directive'),
          sym('_parameter_pointer_declarator'),
          sym('_abstract_pointer_annotations'),
          sym('abstract_pointer_declarator'),
        ],
        [sym('_parameter_pointer_groups'), sym('_pointer_macros')],
        [sym('_parameter_pointer_macros'), sym('_pointer_macros')],
        [sym('_parameter_pointer_macros')],
        [sym('_parameter_pointer_groups')],
        [sym('_declarator'), sym('_parameter_suffix_plain'), sym('attributed_declarator'), sym('macro_specifier')],
        [sym('_field_declarator'), sym('attributed_field_declarator'), sym('macro_specifier')],
        [sym('_abstract_pointer_annotations')],
        [sym('_abstract_pointer_annotations'), sym('abstract_pointer_declarator')],
        [
          sym('_type_declarator'),
          sym('attributed_type_declarator'),
          sym('array_type_declarator'),
          sym('macro_specifier'),
        ],
        [sym('_pointer_macros')],
        [sym('_pointer_head')],
        [sym('_function_declaration_declarator'), sym('_initialized_function_declarator')],
        [sym('_function_gnu_suffix'), sym('function_declarator')],
        [sym('_stub_declarator'), sym('function_declarator')],
        [sym('_wrapped_function_name'), sym('_declarator')],
        [sym('_joined_suffix_callee'), sym('_visible_annotation_name'), sym('_declarator')],
        [sym('_exported_function'), sym('_declarator')],
        [sym('_header_bracket_base'), sym('_annotation_type_specifier'), sym('type_specifier'), sym('expression')],
        [
          sym('_header_extra_token_keyword'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('expression'),
        ],
        [sym('_header_extra_token_keyword'), sym('storage_class_specifier'), sym('type_specifier'), sym('expression')],
        [sym('_standalone_header_marker'), sym('_table_marker_name'), sym('macro_specifier')],
        [sym('_standalone_header_marker'), sym('type_specifier'), sym('macro_specifier')],
        [
          sym('_standalone_header_marker'),
          sym('_table_marker_name'),
          sym('_confirmed_type'),
          sym('type_specifier'),
          sym('macro_specifier'),
        ],
        [
          sym('_standalone_header_marker'),
          sym('_confirmed_type'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('expression'),
          sym('macro_specifier'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_case_body_attributed_statement'),
          sym('_case_label_attributes'),
        ],
        [
          sym('declaration'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
        ],
        [sym('_annotation_type_specifier'), sym('type_specifier'), sym('expression'), sym('macro_specifier')],
        [
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_empty_declaration'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_table_marker_name'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('expression'),
          sym('macro_specifier'),
        ],
        [sym('_annotation_type_specifier'), sym('type_specifier'), sym('expression')],
        [sym('_evidenced_attribute_specs'), sym('_declaration_modifiers'), sym('_empty_declaration')],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_empty_declaration'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [sym('_table_marker_name'), sym('_confirmed_type'), sym('type_specifier'), sym('macro_specifier')],
        [
          sym('_confirmed_type'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('expression'),
          sym('macro_specifier'),
        ],
        [sym('_confirmed_type'), sym('_annotation_type_specifier'), sym('type_specifier'), sym('expression')],
        [sym('_typedef_after_size'), sym('_typedef_specifiers')],
        [sym('_typedef_annotation'), sym('_typedef_base_marker')],
        [sym('_literal_attribute_name'), sym('_modifier_call'), sym('macro_specifier')],
        [sym('_macro_attribute_argument_list'), sym('parameter_list')],
        [sym('_typedef_marker')],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_declaration_modifiers'),
          sym('_empty_declaration'),
        ],
        [sym('_evidenced_attribute_specs'), sym('type_definition'), sym('_declaration_modifiers')],
        [sym('_evidenced_attribute_specs'), sym('_declaration_modifiers')],
        [sym('_literal_attribute_name'), sym('_table_marker_name')],
        [sym('_literal_attribute_name'), sym('_table_marker_name'), sym('macro_specifier')],
        [sym('_conditional_call_operand'), sym('field_designator')],
        [sym('_header_other_group'), sym('field_designator')],
        [sym('_header_token_group'), sym('field_designator')],
        [sym('_evidenced_attribute_specs'), sym('type_specifier')],
        [
          sym('_literal_attribute_name'),
          sym('_confirmed_type'),
          sym('_visible_return_name'),
          sym('_modifier_call'),
          sym('type_specifier'),
          sym('_macro_type_name'),
        ],
        [sym('_confirmed_type'), sym('type_specifier'), sym('macro_type_specifier')],
        [sym('_literal_attribute_name'), sym('macro_specifier')],
        [sym('_literal_attribute_name'), sym('_modifier_call')],
        [sym('_modifier_call'), sym('_typedef_specifiers'), sym('_macro_type_name')],
        [sym('_evidenced_attribute_specs'), sym('_guarded_type_specifiers')],
        [
          sym('declaration'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('declaration'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
        ],
        [
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_header_object_declaration'),
        ],
        [
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_header_object_declaration'),
        ],
        [
          sym('declaration'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('declaration'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_empty_declaration'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [sym('type_definition'), sym('_macro_declaration_specifiers'), sym('_declaration_modifiers')],
        [
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [sym('type_definition'), sym('_macro_declaration_specifiers'), sym('_guarded_type_specifiers')],
        [
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
        ],
        [
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
        ],
        [
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('declaration'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('declaration'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_empty_declaration'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_declaration_modifiers'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('function_definition'),
          sym('type_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [sym('_literal_attribute_name'), sym('_macro_type_name')],
        [
          sym('_literal_attribute_name'),
          sym('_known_header_macro_name'),
          sym('_terminated_header_macro_name'),
          sym('_header_run_name'),
          sym('_standalone_header_marker'),
          sym('_table_terminated_name'),
          sym('_table_function_name'),
          sym('_confirmed_type'),
          sym('_visible_return_name'),
          sym('_header_raw_name'),
          sym('_header_macro_name'),
          sym('_header_split_name'),
          sym('type_specifier'),
          sym('expression'),
          sym('_empty_type_macro'),
          sym('_macro_type_name'),
        ],
        [
          sym('_literal_attribute_name'),
          sym('_known_header_macro_name'),
          sym('_terminated_header_macro_name'),
          sym('_header_run_name'),
          sym('_header_raw_name'),
          sym('_header_macro_name'),
          sym('_header_split_name'),
          sym('type_specifier'),
          sym('expression'),
          sym('_macro_type_name'),
        ],
        [
          sym('_literal_attribute_name'),
          sym('_table_marker_name'),
          sym('_table_terminated_name'),
          sym('_table_function_name'),
          sym('_header_macro_name'),
          sym('type_specifier'),
          sym('expression'),
          sym('_empty_type_macro'),
          sym('_macro_type_name'),
        ],
        [sym('type_definition'), sym('_declaration_modifiers')],
        [sym('type_definition'), sym('_declaration_modifiers'), sym('_empty_declaration')],
        [
          sym('_literal_attribute_name'),
          sym('_known_header_macro_name'),
          sym('_terminated_header_macro_name'),
          sym('_header_run_name'),
          sym('_table_terminated_name'),
          sym('_table_function_name'),
          sym('_confirmed_type'),
          sym('_visible_return_name'),
          sym('_header_raw_name'),
          sym('_header_macro_name'),
          sym('_header_split_name'),
          sym('type_specifier'),
          sym('expression'),
          sym('_empty_type_macro'),
          sym('_macro_type_name'),
        ],
        [sym('_declaration_modifiers'), sym('_empty_declaration')],
        [sym('type_definition'), sym('_typedef_specifiers')],
        [sym('type_definition')],
        [
          sym('_literal_attribute_name'),
          sym('_known_header_macro_name'),
          sym('_visible_annotation_name'),
          sym('_leading_macro_call_expression'),
          sym('type_specifier'),
          sym('expression'),
          sym('_macro_type_name'),
        ],
        [sym('type_specifier'), sym('expression'), sym('_empty_type_macro'), sym('_macro_type_name')],
        [
          sym('_header_keyword_evidence'),
          sym('_header_bracket_base'),
          sym('type_specifier'),
          sym('expression'),
          sym('_empty_type_macro'),
          sym('_macro_type_name'),
        ],
        [sym('_parenthesized_type_specifier'), sym('type_specifier')],
        [sym('_annotation_type_specifier'), sym('_explicit_macro_type_argument')],
        [sym('_annotation_type_specifier'), sym('_typedef_base')],
        [sym('_annotation_type_specifier'), sym('_known_annotation_type_specifier')],
        [sym('_evidenced_attribute_specs'), sym('_evidenced_attribute_declarator'), sym('_typedef_base')],
        [sym('_evidenced_attribute_specs'), sym('_annotation_type_specifier'), sym('_typedef_base')],
        [sym('_evidenced_attribute_specs'), sym('_annotation_type_specifier')],
        [sym('_standalone_header_marker'), sym('macro_specifier')],
        [sym('_standalone_header_marker'), sym('_sized_type_identifier'), sym('macro_specifier')],
        [sym('_standalone_header_marker'), sym('_confirmed_type'), sym('type_specifier'), sym('macro_specifier')],
        [sym('_table_marker_name'), sym('macro_specifier')],
        [sym('_table_marker_name'), sym('_sized_type_identifier'), sym('macro_specifier')],
        [sym('_table_marker_name'), sym('type_specifier'), sym('macro_specifier')],
        [sym('_confirmed_type'), sym('type_specifier'), sym('macro_specifier')],
        [
          sym('_bare_marker_initializer_declaration'),
          sym('_declaration_modifiers'),
          sym('_marked_macro_type_specifiers'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_case_body_attributed_statement'),
          sym('_case_label_attributes'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_case_body_attributed_statement'),
          sym('_case_label_attributes'),
        ],
        [
          sym('_statement_declaration'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_statement_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
        ],
        [
          sym('_typedef_modifier'),
          sym('_statement_declaration_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [sym('_typedef_modifier'), sym('_statement_declaration_specifiers'), sym('extension_expression')],
        [
          sym('_typedef_modifier'),
          sym('_statement_declaration_specifiers'),
          sym('extension_expression'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [sym('_typedef_modifier'), sym('_statement_declaration_specifiers')],
        [sym('_typedef_modifier'), sym('_statement_declaration_specifiers'), sym('_statement_empty_declaration')],
        [
          sym('_typedef_modifier'),
          sym('_statement_declaration_specifiers'),
          sym('extension_expression'),
          sym('_statement_empty_declaration'),
        ],
        [
          sym('_statement_declaration'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_statement_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [sym('_typedef_modifier'), sym('_statement_declaration_modifiers')],
        [
          sym('_macro_declaration_specifiers'),
          sym('_typedef_modifier'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [sym('_macro_declaration_specifiers'), sym('_typedef_modifier'), sym('_statement_declaration_modifiers')],
        [sym('_typedef_modifier'), sym('extension_expression')],
        [
          sym('_typedef_modifier'),
          sym('_marked_declaration_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [sym('_typedef_modifier'), sym('_marked_declaration_specifiers'), sym('extension_expression')],
        [
          sym('_typedef_modifier'),
          sym('_marked_declaration_specifiers'),
          sym('extension_expression'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [sym('_typedef_modifier'), sym('_marked_declaration_specifiers')],
        [sym('_typedef_modifier'), sym('_marked_declaration_specifiers'), sym('_statement_empty_declaration')],
        [
          sym('_typedef_modifier'),
          sym('_marked_declaration_specifiers'),
          sym('extension_expression'),
          sym('_statement_empty_declaration'),
        ],
        [sym('_typedef_modifier'), sym('_declaration_modifiers'), sym('_empty_declaration')],
        [sym('_typedef_modifier'), sym('_declaration_modifiers')],
        [sym('_evidenced_attribute_specs'), sym('_sized_type_gap_item')],
        [sym('_header_extra_token_keyword'), sym('_typedef_size')],
        [sym('_block_directive_item'), sym('_nonconditional_directive')],
        [sym('_block_directive_item'), sym('_initializer_directive')],
        [sym('_block_directive_item'), sym('_nonconditional_directive'), sym('_initializer_directive')],
        [sym('_evidenced_attribute_specs'), sym('_typedef_attribute')],
        [sym('sized_type_specifier')],
        [sym('_bare_post_type_markers'), sym('_typedef_base'), sym('type_specifier')],
        [
          sym('_evidenced_attribute_specs'),
          sym('_evidenced_attribute_declarator'),
          sym('_typedef_base'),
          sym('type_specifier'),
        ],
        [
          sym('_evidenced_attribute_specs'),
          sym('_evidenced_attribute_declarator'),
          sym('_bare_post_type_markers'),
          sym('_typedef_base'),
          sym('type_specifier'),
        ],
        [sym('_annotation_type_specifier'), sym('_typedef_base'), sym('type_specifier')],
        [sym('_typedef_base'), sym('type_specifier')],
        [
          sym('_evidenced_attribute_specs'),
          sym('_annotation_type_specifier'),
          sym('_typedef_base'),
          sym('type_specifier'),
        ],
        [sym('_header_extra_token_keyword'), sym('_typedef_keyword')],
        [sym('_typedef_keyword')],
        [sym('_type_declarator'), sym('array_type_declarator')],
        [sym('_type_declarator'), sym('attributed_type_declarator'), sym('array_type_declarator')],
        [sym('_typedef_name_call'), sym('function_type_declarator'), sym('macro_specifier')],
        [sym('_typedef_specifiers')],
        [sym('_typedef_specifiers'), sym('macro_type_specifier')],
        [sym('_typedef_specifiers'), sym('macro_specifier')],
        [sym('_typedef_sized_identifier')],
        [sym('declaration'), sym('union_specifier')],
        [sym('union_specifier')],
        [sym('declaration'), sym('struct_specifier')],
        [sym('struct_specifier')],
        [sym('_header_token_keyword'), sym('_anonymous_union')],
        [sym('_header_token_keyword'), sym('_anonymous_struct')],
        [sym('_known_suffix_macro'), sym('_known_suffix_name')],
        [
          sym('_table_marker_name'),
          sym('_table_function_name'),
          sym('_known_suffix_marker'),
          sym('_literal_suffix_callee'),
          sym('_joined_suffix_callee'),
          sym('_empty_suffix_callee'),
        ],
        [
          sym('_parameter_annotation_type'),
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_later_macro_call_expression'),
        ],
        [
          sym('_parameter_macro_case_type'),
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_later_macro_call_expression'),
        ],
        [sym('_implicit_function_name'), sym('_named_object_call')],
        [sym('_header_macro_name'), sym('_expression_operand_call'), sym('_macro_object_call')],
        [sym('_literal_parameter_attribute_name'), sym('_known_post_type_name')],
        [
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_trailing_macro_call_expression'),
        ],
        [
          sym('_known_parameter_initial'),
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_later_macro_call_expression'),
          sym('macro_specifier'),
        ],
        [
          sym('_known_parameter_marker'),
          sym('_literal_parameter_attribute_name'),
          sym('_known_post_type_name'),
          sym('_later_macro_call_expression'),
          sym('_macro_case_macro_specifier'),
        ],
        [sym('_visible_annotation_call'), sym('_known_parameter_group_call')],
        [
          sym('_literal_attribute_name'),
          sym('_known_header_macro_name'),
          sym('_visible_annotation_name'),
          sym('_declarator'),
          sym('_leading_macro_call_expression'),
          sym('type_specifier'),
          sym('_macro_type_name'),
        ],
        [sym('_known_parameter_initial'), sym('_literal_parameter_attribute_name'), sym('_known_post_type_name')],
        [sym('_known_parameter_marker'), sym('_literal_parameter_attribute_name'), sym('_known_post_type_name')],
        [
          sym('_literal_attribute_name'),
          sym('_known_header_macro_name'),
          sym('_visible_annotation_name'),
          sym('_leading_macro_call_expression'),
        ],
        [sym('_literal_parameter_attribute_name'), sym('_known_post_type_name'), sym('_later_macro_call_expression')],
        [sym('_literal_attribute_name'), sym('_known_header_macro_name'), sym('_visible_annotation_name')],
        [
          sym('_literal_attribute_name'),
          sym('_known_header_macro_name'),
          sym('_visible_annotation_name'),
          sym('_leading_macro_call_expression'),
          sym('type_specifier'),
          sym('_macro_type_name'),
        ],
        [sym('argument_list'), sym('_expression_operand_call')],
        [sym('expression'), sym('_expression_operand_call')],
        [sym('_standalone_header_marker'), sym('_confirmed_type'), sym('type_specifier')],
        [sym('_standalone_header_marker'), sym('_confirmed_type'), sym('type_specifier'), sym('expression')],
        [
          sym('_standalone_header_marker'),
          sym('_confirmed_type'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('macro_specifier'),
        ],
        [sym('_visible_return_name'), sym('type_specifier'), sym('expression'), sym('_macro_type_name')],
        [sym('_nested_return_operand'), sym('argument_list')],
        [
          sym('_visible_return_name'),
          sym('_header_token_group'),
          sym('_header_token_call'),
          sym('type_specifier'),
          sym('expression'),
          sym('_macro_type_name'),
        ],
        [sym('_literal_attribute_name'), sym('_declarator')],
        [sym('_literal_attribute_name'), sym('_declarator'), sym('macro_specifier')],
        [sym('_confirmed_type'), sym('_annotation_type_specifier'), sym('type_specifier'), sym('macro_specifier')],
        [
          sym('_evidenced_attribute_specs'),
          sym('_evidenced_attribute_declarator'),
          sym('_bare_post_type_markers'),
          sym('type_specifier'),
        ],
        [sym('_evidenced_attribute_specs'), sym('_annotation_type_specifier'), sym('type_specifier')],
        [sym('_evidenced_attribute_declarator'), sym('type_specifier')],
        [sym('_confirmed_type'), sym('type_specifier'), sym('expression')],
        [sym('_confirmed_type'), sym('type_specifier')],
        [
          sym('_confirmed_type'),
          sym('_macro_return_type'),
          sym('type_specifier'),
          sym('expression'),
          sym('va_arg_expression'),
          sym('macro_type_specifier'),
        ],
        [sym('_confirmed_type'), sym('_annotation_type_specifier'), sym('type_specifier')],
        [sym('_leading_known_table_name'), sym('_raw_known_table_name'), sym('_visible_table_call')],
        [sym('_known_suffix_marker'), sym('_table_marker_name')],
        [
          sym('_empty_suffix_callee'),
          sym('_joined_suffix_callee'),
          sym('_literal_suffix_callee'),
          sym('_table_function_name'),
          sym('_known_suffix_marker'),
        ],
        [sym('_after_empty_marker_call')],
        [sym('_table_marker_name'), sym('concatenated_string')],
        [sym('_table_marker_name'), sym('type_specifier')],
        [sym('_table_marker_name'), sym('type_specifier'), sym('expression')],
        [sym('_table_marker_name'), sym('_annotation_type_specifier'), sym('type_specifier'), sym('macro_specifier')],
        [sym('_table_marker_name'), sym('expression')],
        [sym('_known_table_group')],
        [sym('_table_terminated_name'), sym('_table_function_name')],
        [sym('_known_header_macro_name'), sym('_terminated_header_macro_name')],
        [sym('preproc_else_in_table'), sym('_header_marker_group'), sym('_header_preproc_item')],
        [sym('_header_annotations')],
        [sym('type_specifier'), sym('_conditional_call_operand')],
        [sym('expression'), sym('_conditional_call_operand')],
        [
          sym('_header_token_call'),
          sym('type_specifier'),
          sym('expression'),
          sym('_conditional_call_operand'),
          sym('_macro_type_name'),
        ],
        [sym('type_specifier'), sym('expression'), sym('_conditional_call_operand')],
        [sym('_sized_type_identifier'), sym('_conditional_call_operand')],
        [sym('_conditional_call_operand'), sym('concatenated_string')],
        [sym('_header_token_call'), sym('_conditional_call_operand')],
        [sym('_string'), sym('_conditional_call_operand')],
        [sym('_header_raw_piece'), sym('_conditional_call_operand')],
        [sym('_header_raw_piece'), sym('_string'), sym('_conditional_call_operand')],
        [sym('_header_raw_piece'), sym('_conditional_call_operand'), sym('concatenated_string')],
        [sym('_header_raw_piece'), sym('expression'), sym('_conditional_call_operand')],
        [sym('expression'), sym('_call_argument_list')],
        [sym('_declarator_suffix_directive'), sym('preproc_else_in_function_body')],
        [sym('preproc_else_in_declarator_suffix'), sym('preproc_else_in_function_body')],
        [sym('type_specifier'), sym('_shared_old_style_parameters')],
        [sym('parameter_list'), sym('_shared_old_style_parameters')],
        [sym('_visible_cast_type'), sym('expression')],
        [sym('_type_name_descriptor'), sym('_visible_group_value')],
        [sym('_grouped_macro_invocation'), sym('macro_type_specifier')],
        [sym('header_macro_invocation'), sym('_header_run_invocation')],
        [sym('_standalone_header_marker'), sym('concatenated_string')],
        [sym('_standalone_header_marker'), sym('expression')],
        [sym('_standalone_header_marker'), sym('type_specifier'), sym('expression')],
        [sym('_header_marker_group')],
        [
          sym('_standalone_header_marker'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('macro_specifier'),
        ],
        [sym('preproc_elif_in_table'), sym('preproc_elif_in_header')],
        [sym('preproc_elifdef_in_table'), sym('preproc_elifdef_in_header')],
        [sym('preproc_else_in_table'), sym('_header_preproc_item')],
        [sym('_header_preproc_item'), sym('_nonconditional_directive')],
        [sym('preproc_else_in_table'), sym('preproc_else_in_header')],
        [sym('_header_token_group'), sym('_parameter_macro_argument_list')],
        [sym('_evidenced_attribute_specs')],
        [sym('_header_call_or_markers_ifdef'), sym('_header_preproc_item')],
        [sym('_header_marker_group'), sym('_header_preproc_item')],
        [sym('_header_marker_group'), sym('_top_level_item')],
        [sym('_known_parameter_initial'), sym('type_specifier')],
        [sym('_known_parameter_initial'), sym('_trailing_macro_specifier')],
        [sym('_known_parameter_marker'), sym('_trailing_macro_specifier')],
        [
          sym('_header_keyword_evidence'),
          sym('_header_bracket_base'),
          sym('type_specifier'),
          sym('expression'),
          sym('_macro_type_name'),
        ],
        [sym('_header_bracket_base'), sym('type_specifier'), sym('expression')],
        [sym('_confirmed_parameter_macro_case_type'), sym('_parameter_macro_case_type')],
        [sym('_confirmed_type'), sym('_parameter_annotation_type')],
        [
          sym('_declarator'),
          sym('_parameter_declarator'),
          sym('_parameter_suffix_plain'),
          sym('attributed_declarator'),
        ],
        [sym('_known_parameter_initial'), sym('macro_specifier')],
        [sym('_known_parameter_initial'), sym('type_specifier'), sym('macro_specifier')],
        [sym('_known_parameter_marker'), sym('_macro_case_macro_specifier')],
        [sym('_header_named_parameter'), sym('_header_extra_token_keyword')],
        [sym('_header_terminated_invocation'), sym('_header_known_raw_call')],
        [sym('_header_run_name'), sym('_header_terminated_invocation'), sym('_header_known_raw_call')],
        [sym('_header_run_name'), sym('_header_known_raw_call')],
        [sym('_header_run_name'), sym('_header_terminated_invocation')],
        [sym('_known_header_macro_name'), sym('_terminated_header_macro_name'), sym('_header_run_name')],
        [sym('_header_variadic_arguments'), sym('_header_following_keyword_arguments')],
        [sym('_header_variadic_arguments'), sym('_header_following_keyword_arguments'), sym('argument_list')],
        [sym('_header_named_parameter'), sym('_explicit_macro_type_argument')],
        [sym('_header_variadic_arguments'), sym('_header_keyword_evidence')],
        [sym('_parameter_annotation_type'), sym('_marked_callback_name')],
        [
          sym('_declaration_modifiers'),
          sym('_marked_parameter_specifiers'),
          sym('_marked_parameter_abstract_specifiers'),
          sym('_marked_callback_name'),
        ],
        [sym('_parameter_post_type_marker')],
        [sym('preproc_if_in_enumerator_directives'), sym('_parameter_if')],
        [sym('_parameter_modifier_group'), sym('parameter_list')],
        [sym('preproc_ifdef_in_enumerator_directives'), sym('_parameter_if')],
        [sym('_declaration_directive'), sym('_nonconditional_directive')],
        [sym('_header_bracket_base'), sym('_header_token_call')],
        [sym('_header_bracket_base'), sym('_header_token_group'), sym('expression')],
        [sym('_header_bracket_base'), sym('_header_other_group'), sym('expression')],
        [
          sym('_header_keyword_evidence'),
          sym('_header_bracket_base'),
          sym('_header_other_group'),
          sym('_header_token_call'),
        ],
        [
          sym('_header_keyword_evidence'),
          sym('_header_bracket_base'),
          sym('_header_other_group'),
          sym('_header_token_call'),
          sym('expression'),
        ],
        [sym('_header_keyword_evidence'), sym('_header_bracket_base'), sym('expression')],
        [
          sym('_header_keyword_evidence'),
          sym('_header_bracket_base'),
          sym('_header_token_group'),
          sym('_header_token_call'),
          sym('type_specifier'),
          sym('expression'),
          sym('_macro_type_name'),
        ],
        [sym('_header_bracket_base'), sym('_header_other_group')],
        [sym('_header_other_group'), sym('attribute_declaration')],
        [sym('_header_raw_piece'), sym('attribute_declaration')],
        [sym('_header_bracket_base'), sym('expression')],
        [sym('_header_bracket_base'), sym('_header_token_group')],
        [sym('_header_bracket_base'), sym('_header_token_group'), sym('type_specifier'), sym('expression')],
        [sym('_header_bracket_base')],
        [sym('_header_following_piece'), sym('_header_other_group')],
        [sym('_header_following_keyword_arguments'), sym('_header_token_group'), sym('type_specifier')],
        [sym('_header_following_piece'), sym('_header_token_group')],
        [sym('_header_following_keyword_arguments'), sym('_header_token_group'), sym('_explicit_macro_type_argument')],
        [sym('_header_keyword_operand'), sym('_header_token_keyword')],
        [sym('_header_following_keyword_arguments'), sym('_header_token_group'), sym('argument_list')],
        [sym('_header_call_operand'), sym('comma_expression')],
        [sym('_header_call_operand'), sym('argument_list')],
        [sym('_header_following_keyword_arguments'), sym('_header_call_operand')],
        [sym('_header_following_keyword_arguments'), sym('argument_list')],
        [sym('_header_following_keyword_arguments'), sym('_explicit_macro_type_argument')],
        [sym('_parameter_declarator'), sym('_parameter_suffix_with_directive'), sym('_parameter_array_with_directive')],
        [sym('_parameter_suffix_with_directive'), sym('_parameter_array_with_directive')],
        [sym('_parameter_suffix_plain'), sym('macro_specifier')],
        [sym('_parameter_plain_attributed_suffix')],
        [sym('_parameter_attributed_with_directive'), sym('_parameter_declarator_with_directive')],
        [sym('_parameter_declarator'), sym('_parameter_suffix_plain'), sym('macro_specifier')],
        [sym('_declarator'), sym('_parameter_suffix_plain')],
        [sym('_parameter_declarator'), sym('_parameter_suffix_with_directive')],
        [sym('_declarator'), sym('_parameter_declarator'), sym('_parameter_suffix_plain')],
        [sym('_parameter_declarator'), sym('_parameter_suffix_plain')],
        [sym('_declarator'), sym('_parameter_suffix_plain'), sym('attributed_declarator')],
        [sym('_header_extra_token_keyword'), sym('gnu_asm_expression')],
        [sym('_header_following_piece'), sym('_header_brace_group')],
        [sym('_header_extra_token_keyword'), sym('seh_try_statement')],
        [sym('_header_extra_token_keyword'), sym('defer_statement')],
        [sym('_header_extra_token_keyword'), sym('type_qualifier'), sym('atomic_type_specifier'), sym('expression')],
        [sym('_header_extra_token_keyword'), sym('type_specifier'), sym('expression')],
        [sym('_header_extra_token_keyword'), sym('linkage_specification')],
        [sym('_header_extra_token_keyword'), sym('_statement_declaration')],
        [sym('_header_extra_token_keyword'), sym('_statement_declaration'), sym('storage_class_specifier')],
        [
          sym('_header_extra_token_keyword'),
          sym('type_specifier'),
          sym('expression'),
          sym('va_arg_expression'),
          sym('macro_type_specifier'),
        ],
        [sym('_header_other_group'), sym('_header_raw_piece'), sym('expression')],
        [sym('_header_other_group'), sym('_header_raw_piece'), sym('concatenated_string')],
        [sym('_header_other_group'), sym('_header_raw_piece'), sym('_string')],
        [sym('_header_keyword_evidence'), sym('_header_other_group')],
        [sym('_header_keyword_evidence'), sym('_header_following_piece'), sym('_header_other_group')],
        [sym('_header_keyword_evidence'), sym('_header_loose_delimiter'), sym('_header_brace_group')],
        [
          sym('_header_keyword_evidence'),
          sym('_header_loose_delimiter'),
          sym('_header_brace_group'),
          sym('compound_statement'),
        ],
        [sym('_header_token_group'), sym('_header_raw_piece'), sym('expression')],
        [sym('_header_token_group'), sym('_header_raw_piece'), sym('concatenated_string')],
        [sym('_header_token_group'), sym('_header_raw_piece'), sym('_string')],
        [sym('_header_keyword_evidence'), sym('_header_loose_delimiter')],
        [sym('_header_keyword_evidence'), sym('_header_loose_delimiter'), sym('compound_statement')],
        [
          sym('_header_keyword_evidence'),
          sym('_header_loose_delimiter'),
          sym('_header_brace_group'),
          sym('compound_statement'),
          sym('initializer_list'),
        ],
        [
          sym('_header_keyword_evidence'),
          sym('_header_loose_delimiter'),
          sym('compound_statement'),
          sym('initializer_list'),
        ],
        [sym('_header_keyword_evidence'), sym('_header_other_group'), sym('_header_loose_delimiter')],
        [
          sym('_header_keyword_evidence'),
          sym('_header_other_group'),
          sym('_header_loose_delimiter'),
          sym('_header_raw_piece'),
        ],
        [
          sym('_header_keyword_evidence'),
          sym('_header_other_group'),
          sym('_header_loose_delimiter'),
          sym('_header_raw_piece'),
          sym('subscript_designator'),
          sym('subscript_range_designator'),
        ],
        [
          sym('_header_keyword_evidence'),
          sym('_header_other_group'),
          sym('_header_loose_delimiter'),
          sym('subscript_designator'),
          sym('subscript_range_designator'),
        ],
        [sym('_header_other_group'), sym('_header_raw_piece')],
        [sym('_header_following_piece'), sym('_header_raw_piece')],
        [sym('_header_token_group'), sym('_header_raw_piece')],
        [sym('_header_keyword_evidence'), sym('_header_following_piece')],
        [sym('_header_keyword_evidence'), sym('_header_token_group')],
        [sym('_header_keyword_evidence'), sym('_header_following_piece'), sym('_header_token_group')],
        [sym('_header_other_group'), sym('_header_loose_delimiter'), sym('_header_raw_piece')],
        [sym('_parameter_attributed_with_directive')],
        [sym('_header_following_keyword_arguments'), sym('_header_token_group')],
        [sym('type_specifier'), sym('expression'), sym('_macro_type_name')],
        [
          sym('_header_token_group'),
          sym('_header_token_call'),
          sym('type_specifier'),
          sym('expression'),
          sym('_macro_type_name'),
        ],
        [sym('_annotation_type_specifier'), sym('_macro_attribute_suffix'), sym('_macro_type_name')],
        [
          sym('_macro_attribute_specifier'),
          sym('_braced_leading_macro_attribute_specifier'),
          sym('type_specifier'),
          sym('_macro_type_name'),
          sym('_variadic_macro_type_specifier'),
        ],
        [sym('_macro_attribute_specifier'), sym('type_specifier'), sym('_macro_type_name')],
        [sym('type_specifier'), sym('_macro_type_name'), sym('_variadic_macro_type_specifier')],
        [sym('_header_macro_name'), sym('type_specifier'), sym('_macro_type_name')],
        [sym('type_specifier'), sym('_macro_type_name')],
        [sym('_bare_initializer_type'), sym('type_specifier'), sym('_macro_type_name')],
        [sym('_header_other_group')],
        [sym('_header_loose_delimiter'), sym('_header_brace_group'), sym('compound_statement')],
        [sym('_header_loose_delimiter'), sym('_header_brace_group')],
        [sym('_header_loose_delimiter'), sym('initializer_list')],
        [sym('_header_loose_delimiter'), sym('compound_statement')],
        [
          sym('_header_loose_delimiter'),
          sym('_header_brace_group'),
          sym('compound_statement'),
          sym('initializer_list'),
        ],
        [sym('_header_loose_delimiter'), sym('compound_statement'), sym('initializer_list')],
        [sym('_header_other_group'), sym('_header_loose_delimiter'), sym('attribute_declaration')],
        [sym('_header_other_group'), sym('_header_loose_delimiter')],
        [
          sym('_header_other_group'),
          sym('_header_loose_delimiter'),
          sym('subscript_designator'),
          sym('subscript_range_designator'),
        ],
        [
          sym('_parameter_pointer_with_directive'),
          sym('_parameter_pointer_declarator'),
          sym('abstract_pointer_declarator'),
        ],
        [sym('_parameter_declarator'), sym('_parameter_declarator_with_directive')],
        [sym('_parameter_pointer_with_directive')],
        [sym('_parameter_pointer_with_directive'), sym('_parameter_pointer_declarator')],
        [sym('_header_token_group'), sym('initializer_pair')],
        [sym('_header_brace_group'), sym('compound_statement')],
        [sym('_header_raw_piece'), sym('expression')],
        [sym('_header_raw_piece'), sym('concatenated_string')],
        [sym('_header_raw_piece'), sym('_string')],
        [sym('_header_brace_group'), sym('compound_statement'), sym('initializer_list')],
        [sym('_header_extra_token_keyword'), sym('expression'), sym('va_arg_expression')],
        [sym('_header_token_group'), sym('_sized_type_identifier')],
        [sym('_header_extra_token_keyword'), sym('type_specifier'), sym('_compound_literal_storage_class_specifier')],
        [sym('_header_extra_token_keyword'), sym('_compound_literal_storage_class_specifier')],
        [sym('_header_extra_token_keyword'), sym('type_specifier')],
        [sym('_header_token_group'), sym('_sized_type_identifier'), sym('macro_specifier')],
        [sym('_header_token_group'), sym('type_specifier')],
        [sym('_header_token_group'), sym('_annotation_type_specifier'), sym('type_specifier'), sym('macro_specifier')],
        [sym('_header_token_group'), sym('_annotation_type_specifier'), sym('type_specifier')],
        [sym('_declarator'), sym('_macro_argument_declaration')],
        [sym('_parameter_declarator'), sym('_macro_argument_declaration')],
        [sym('_macro_argument_declaration'), sym('_explicit_macro_type_argument')],
        [
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_macro_argument_declaration'),
          sym('_explicit_macro_type_argument'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_macro_argument_declaration'),
          sym('_explicit_macro_type_argument'),
        ],
        [sym('_header_named_parameter'), sym('_macro_argument_declaration'), sym('_explicit_macro_type_argument')],
        [
          sym('_marked_declaration_specifiers'),
          sym('_macro_argument_declaration'),
          sym('_explicit_macro_type_argument'),
        ],
        [sym('_marked_declaration_specifiers'), sym('_macro_argument_declaration')],
        [sym('_header_token_group'), sym('_bare_post_type_markers'), sym('type_specifier')],
        [sym('_declarator'), sym('_parameter_suffix_plain'), sym('macro_specifier')],
        [sym('_gnu_suffix_body'), sym('function_declarator'), sym('_parameter_function_declarator')],
        [sym('_header_extra_token_keyword'), sym('null')],
        [sym('_header_extra_token_keyword'), sym('false')],
        [sym('_header_extra_token_keyword'), sym('true')],
        [sym('_header_extra_token_keyword'), sym('argument_list')],
        [sym('_header_extra_token_keyword'), sym('_extension_prefix')],
        [sym('_header_extra_token_keyword'), sym('builtin_available_expression')],
        [sym('_header_extra_token_keyword'), sym('bit_int_specifier')],
        [sym('_header_extra_token_keyword'), sym('typeof_specifier')],
        [sym('_header_extra_token_keyword'), sym('alignas_qualifier')],
        [sym('_header_extra_token_keyword'), sym('atomic_type_specifier'), sym('expression')],
        [sym('_header_extra_token_keyword'), sym('type_qualifier'), sym('expression')],
        [sym('_header_extra_token_keyword'), sym('type_qualifier')],
        [sym('_header_extra_token_keyword'), sym('storage_class_specifier'), sym('type_specifier')],
        [sym('_header_extra_token_keyword'), sym('ms_call_modifier'), sym('expression')],
        [sym('_header_extra_token_keyword'), sym('ms_call_modifier')],
        [sym('_header_extra_token_keyword'), sym('ms_declspec_modifier')],
        [sym('_header_extra_token_keyword'), sym('attribute_specifier'), sym('expression')],
        [sym('_header_extra_token_keyword'), sym('storage_class_specifier')],
        [sym('_header_extra_token_keyword'), sym('_sized_type_identifier')],
        [sym('_header_extra_token_keyword'), sym('_annotation_type_specifier'), sym('type_specifier')],
        [sym('_header_extra_token_keyword'), sym('expression')],
        [sym('_header_other_group'), sym('attribute')],
        [sym('_header_other_group'), sym('_header_token_call'), sym('attribute')],
        [sym('_guarded_macro_type_specifier'), sym('type_specifier')],
        [sym('_annotation_type_specifier'), sym('type_specifier'), sym('_explicit_macro_type_argument')],
        [sym('type_specifier'), sym('_explicit_macro_type_argument')],
        [
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_explicit_macro_type_argument'),
        ],
        [sym('_macro_declaration_specifiers'), sym('_declaration_modifiers'), sym('_explicit_macro_type_argument')],
        [sym('_header_token_group'), sym('type_specifier'), sym('macro_specifier')],
        [
          sym('_header_token_group'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('expression'),
          sym('macro_specifier'),
        ],
        [sym('_header_token_group'), sym('macro_specifier')],
        [
          sym('_header_token_group'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('_explicit_macro_type_argument'),
        ],
        [sym('_annotation_type_specifier'), sym('type_specifier')],
        [sym('_header_other_group'), sym('_string')],
        [sym('_header_other_group'), sym('_header_token_call')],
        [sym('_header_other_group'), sym('concatenated_string')],
        [sym('_header_other_group'), sym('_header_token_call'), sym('expression')],
        [sym('_header_other_group'), sym('expression')],
        [sym('_header_token_group'), sym('type_specifier'), sym('_explicit_macro_type_argument')],
        [sym('function_definition'), sym('_guarded_type_specifiers')],
        [sym('_parameter_declarator'), sym('type_specifier')],
        [sym('_declarator'), sym('_parameter_declarator')],
        [
          sym('function_definition'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [sym('_header_token_keyword'), sym('struct_specifier')],
        [sym('_header_token_keyword'), sym('union_specifier')],
        [sym('_header_macro_name'), sym('type_specifier'), sym('expression')],
        [sym('header_macro_invocation'), sym('_implicit_function_name')],
        [sym('_header_token_group'), sym('_header_token_call')],
        [sym('_header_token_group'), sym('type_specifier'), sym('expression')],
        [sym('_header_token_group'), sym('_string')],
        [sym('_header_token_group'), sym('concatenated_string')],
        [sym('_header_token_group'), sym('expression')],
        [sym('_header_token_group'), sym('_explicit_macro_type_argument')],
        [sym('_header_token_group'), sym('argument_list')],
        [sym('_macro_return_definition'), sym('_initialized_declarator')],
        [sym('_macro_return_type'), sym('macro_type_specifier')],
        [
          sym('_macro_return_type'),
          sym('type_specifier'),
          sym('expression'),
          sym('va_arg_expression'),
          sym('macro_type_specifier'),
        ],
        [sym('function_definition'), sym('_macro_declaration_specifiers'), sym('_declaration_modifiers')],
        [sym('parameter_declaration')],
        [sym('_declaration_declarator'), sym('_value_initializer_name')],
        [sym('_declarator'), sym('_declaration_declarator'), sym('_macro_declaration_declarator')],
        [sym('_declaration_declarator'), sym('_macro_declaration_declarator')],
        [sym('_ordinary_item'), sym('_guarded_initialized_declarator')],
        [sym('_macro_declaration_declarator'), sym('_value_initializer_name')],
        [sym('_function_declarator_with_directives'), sym('_ordinary_item')],
        [
          sym('_statement_declaration_modifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [sym('_declaration_modifiers'), sym('_statement_empty_declaration'), sym('_macro_object_declaration')],
        [
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_statement_empty_declaration'),
          sym('_macro_object_declaration'),
        ],
        [sym('_declarator'), sym('_suffix_pointer_group')],
        [sym('_declarator'), sym('_declaration_declarator')],
        [sym('_marked_declaration_specifiers'), sym('_statement_empty_declaration')],
        [sym('attribute_specifier'), sym('expression')],
        [sym('ms_call_modifier'), sym('expression')],
        [sym('expression'), sym('argument_list')],
        [sym('atomic_type_specifier'), sym('expression')],
        [sym('type_qualifier'), sym('atomic_type_specifier'), sym('expression')],
        [sym('type_qualifier'), sym('expression')],
        [sym('_macro_attribute_argument_list'), sym('expression')],
        [sym('abstract_pointer_declarator'), sym('_macro_pointer_chain')],
        [sym('type_descriptor'), sym('_explicit_macro_type_argument')],
        [sym('_gnu_suffix_body'), sym('function_declarator')],
        [sym('macro_specifier'), sym('_function_macro_specifier')],
        [sym('_declarator'), sym('_macro_declaration_declarator')],
        [sym('_bare_post_type_markers')],
        [sym('_macro_case_attributed_field_declarator')],
        [sym('_macro_case_field_declarator'), sym('_macro_case_macro_specifier')],
        [sym('type_specifier'), sym('field_declaration')],
        [sym('_parameter_declaration_specifiers')],
        [sym('_bare_post_type_markers'), sym('type_specifier')],
        [sym('_parameter_post_type_marker'), sym('type_specifier')],
        [
          sym('_statement_declaration'),
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_macro_only_declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [sym('_declarator'), sym('_braced_macro_function_declarator')],
        [sym('_declaration_modifiers'), sym('type_descriptor')],
        [sym('type_specifier'), sym('macro_specifier')],
        [sym('type_specifier'), sym('expression'), sym('macro_specifier')],
        [sym('storage_class_specifier'), sym('type_specifier'), sym('expression')],
        [sym('storage_class_specifier'), sym('type_specifier')],
        [sym('type_specifier'), sym('expression'), sym('va_arg_expression'), sym('macro_type_specifier')],
        [sym('type_specifier'), sym('expression')],
        [sym('_braced_macro_attribute_argument_list'), sym('_variadic_macro_type_specifier')],
        [sym('_annotation_type_specifier'), sym('macro_specifier')],
        [sym('_macro_attribute_specifier'), sym('_braced_leading_macro_attribute_specifier')],
        [sym('_bare_initializer_type'), sym('_annotation_type_specifier'), sym('type_specifier')],
        [
          sym('_bare_initializer_type'),
          sym('_annotation_type_specifier'),
          sym('type_specifier'),
          sym('macro_specifier'),
        ],
        [sym('_annotation_type_specifier'), sym('type_specifier'), sym('macro_specifier')],
        [
          sym('_macro_declaration_specifiers'),
          sym('_statement_declaration_modifiers'),
          sym('_case_body_attributed_statement'),
          sym('_case_label_attributes'),
        ],
        [sym('_statement_declaration'), sym('_macro_declaration_specifiers'), sym('_statement_declaration_modifiers')],
        [sym('_macro_declaration_specifiers'), sym('_statement_declaration_modifiers')],
        [sym('_bare_initializer_type'), sym('macro_specifier')],
        [sym('_bare_initializer_type'), sym('type_specifier'), sym('macro_specifier')],
        [sym('_bare_initializer_type'), sym('type_specifier'), sym('macro_type_specifier')],
        [sym('_bare_initializer_type'), sym('type_specifier')],
        [sym('_macro_declaration_specifiers'), sym('_guarded_type_specifiers')],
        [sym('_macro_declaration_specifiers'), sym('_guarded_type_specifiers'), sym('_marked_macro_type_specifiers')],
        [sym('_macro_only_declaration'), sym('_macro_declaration_specifiers'), sym('_guarded_type_specifiers')],
        [sym('_macro_declaration_specifiers'), sym('_declaration_modifiers'), sym('_marked_macro_type_specifiers')],
        [
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
          sym('_marked_macro_type_specifiers'),
        ],
        [sym('_declaration_modifiers'), sym('_marked_macro_type_specifiers')],
        [sym('declaration'), sym('_macro_declaration_specifiers'), sym('_declaration_modifiers')],
        [
          sym('declaration'),
          sym('_macro_declaration_specifiers'),
          sym('_declaration_modifiers'),
          sym('_guarded_type_specifiers'),
        ],
        [sym('type_specifier'), sym('macro_type_specifier'), sym('_variadic_macro_type_specifier')],
        [sym('_macro_declaration_specifiers')],
        [sym('declaration'), sym('_declaration_modifiers'), sym('_guarded_type_specifiers')],
        [sym('_declaration_modifiers'), sym('_guarded_type_specifiers')],
        [sym('_macro_declaration_specifiers'), sym('_declaration_modifiers'), sym('_guarded_type_specifiers')],
        [sym('_string'), sym('_raw_string_type_argument')],
        [
          sym('_declaration_specifiers'),
          sym('_marked_declaration_specifiers'),
          sym('_empty_declaration'),
          sym('_statement_empty_declaration'),
        ],
        [sym('_empty_declaration'), sym('_statement_empty_declaration')],
        [sym('_declaration_specifiers'), sym('_marked_declaration_specifiers'), sym('_statement_empty_declaration')],
        [sym('type_specifier'), sym('macro_type_specifier')],
        [sym('_compound_literal_storage_class_specifier'), sym('type_specifier')],
        [sym('_field_declaration_specifiers')],
        [sym('_sized_type_identifier'), sym('_enum_underlying_type')],
        [sym('_sized_type_identifier'), sym('macro_specifier')],
        [sym('declaration'), sym('_declaration_modifiers')],
        [sym('macro_specifier'), sym('_type_declarator')],
        [sym('macro_specifier'), sym('_field_declarator')],
        [sym('macro_specifier'), sym('_declarator')],
        [sym('macro_specifier'), sym('_declarator'), sym('attributed_declarator')],
        [sym('_macro_declaration_specifiers'), sym('_declaration_modifiers')],
        [sym('_preproc_include_token'), sym('preproc_argument_list')],
        [sym('compound_statement'), sym('initializer_list')],
        [sym('comma_expression'), sym('_initializer_element')],
        [sym('comma_expression'), sym('initializer_pair')],
        [sym('preproc_else_in_statement'), sym('preproc_else_in_initializer_list')],
        [sym('preproc_elif_in_statement'), sym('preproc_elif_in_initializer_list')],
        [sym('preproc_elifdef_in_statement'), sym('preproc_elifdef_in_initializer_list')],
        [sym('_old_style_parameter'), sym('_last_old_style_parameter'), sym('_declaration_modifiers')],
        [sym('parameter_list')],
        [sym('_implicit_parameter_list'), sym('_macro_parameter_list'), sym('type_specifier')],
        [sym('_macro_parameter_list'), sym('parameter_list')],
        [sym('_implicit_parameter_list'), sym('_macro_parameter_list')],
        [sym('_macro_parameter_list'), sym('type_specifier')],
        [sym('_header_token_group'), sym('_macro_attribute_argument_list')],
        [sym('_implicit_parameter_list'), sym('parameter_list')],
        [sym('va_arg_expression'), sym('expression')],
        [sym('_statement_declaration_modifiers'), sym('_statement_empty_declaration')],
        [sym('declaration'), sym('storage_class_specifier')],
        [sym('_statement_declaration'), sym('storage_class_specifier')],
        [sym('type_specifier'), sym('_declarator')],
        [sym('type_specifier'), sym('_declarator'), sym('macro_type_specifier')],
        [sym('type_qualifier'), sym('atomic_type_specifier')],
        [sym('case_statement')],
        [sym('enum_specifier')],
        [sym('preproc_else_in_enumerator_list'), sym('preproc_else_in_enumerator_list_no_comma')],
        [sym('preproc_elif_in_enumerator_list'), sym('preproc_elif_in_enumerator_list_no_comma')],
        [sym('preproc_elifdef_in_enumerator_list'), sym('preproc_elifdef_in_enumerator_list_no_comma')],
        [sym('type_specifier'), sym('_old_style_parameter_list')],
        [sym('parameter_list'), sym('_old_style_parameter_list')],
        [sym('function_declarator'), sym('_parameter_function_declarator')],
        [sym('_parameter_macro_argument_list')],
        [sym('_later_macro_call_expression'), sym('macro_specifier')],
        [sym('_later_macro_call_expression'), sym('_macro_case_macro_specifier')],
        [sym('_macro_case_attributed_declarator')],
        [sym('_macro_case_parameter_declarator'), sym('_macro_case_attributed_declarator')],
        [sym('_declarator'), sym('_leading_macro_call_expression'), sym('macro_specifier')],
        [sym('_parameter_declarator'), sym('macro_specifier')],
        [sym('pointer_declarator'), sym('_initialized_declarator')],
        [sym('type_specifier'), sym('_top_level_expression_statement')],
        [sym('attributed_declarator')],
        [sym('attributed_declarator'), sym('_declarator')],
        [sym('attributed_field_declarator')],
        [sym('attributed_field_declarator'), sym('_field_declarator')],
        [sym('attributed_type_declarator')],
        [sym('attributed_type_declarator'), sym('_type_declarator')],
        [sym('_declaration_modifiers'), sym('_field_declaration_list_item')],
        [sym('_marked_macro_type_specifiers')],
        [sym('_braced_leading_macro_attribute_specifier'), sym('_post_type_macro_attribute_specifier')],
        [sym('_annotation_type_specifier'), sym('_known_annotation_type_specifier'), sym('type_specifier')],
        [sym('_annotation_type_specifier'), sym('macro_type_specifier')],
        [sym('_known_annotation_type_specifier'), sym('type_specifier')],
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
        sym('_conditional_marker_ifdef'),
        sym('_conditional_marker_ifndef'),
        sym('_leading_conditional_marker_ifdef'),
        sym('_leading_conditional_marker_ifndef'),
        sym('_gnu_raw_string_body'),
        sym('_raw_macro_type_tail'),
        sym('_braced_function_attribute_start'),
        sym('_braced_macro_type_start'),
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
        sym('_unterminated_raw_arg'),
        sym('_raw_argument_boundary'),
        sym('_guarded_else_if'),
        sym('_guarded_else_ifdef'),
        sym('_guarded_else_ifndef'),
        sym('_gnu_suffix_start'),
        sym('_structural_gnu_suffix_start'),
        sym('_marked_pointer_start'),
        sym('_function_suffix_start'),
        sym('_function_annotation_start'),
        sym('_conditional_string_start'),
        sym('_operand_group_start'),
        sym('_block_marker_start'),
        sym('_old_style_declarations_start'),
        sym('_typed_old_style_declarations_start'),
        sym('_old_style_body_semicolon'),
        sym('_literal_attribute_arg'),
        sym('_terminated_preproc_arg'),
        sym('_preproc_undef'),
        sym('_line_marker_block_start'),
        sym('_header_marker_line'),
        sym('_table_row_name'),
        sym('_table_rows_context'),
        sym('_conditional_body_start'),
        sym('_conditional_signatures_start'),
        sym('_braced_signatures_start'),
        sym('conditional_body_open'),
        sym('_macro_words_open'),
        sym('_shared_parameters_start'),
        sym('_word_macro_context'),
        sym('_word_type_name'),
        sym('_value_group_open'),
        sym('_grouped_call_name'),
        sym('_parameter_wrapper_name'),
        sym('_wrapped_name'),
        sym('_shared_if_start'),
        sym('_separate_else_start'),
        sym('_alternative_else_start'),
        sym('_macro_line_end'),
        sym('_macro_body_start'),
        sym('_guarded_arm_end'),
        sym('_trailing_annotation_start'),
        sym('_specifier_annotation_start'),
        sym('_member_macro_start'),
        sym('_statement_arguments_open'),
        sym('_lone_operator'),
        sym('_type_name_cast_open'),
        sym('_type_name_operand_open'),
        sym('_sizeof_close'),
        sym('_macro_object_start'),
        sym('_initializer_macro_end'),
      ],

      // A merged state accepts the tokens of all its parts, and merging changes which reading wins a tie of the grammar.
      // No check proves an entry safe: compare the trees of real code before adding one. These, for example, change
      // correct trees: `_specifier_annotation_start`, `_trailing_annotation_start` and `_wrapped_name`. `_marked_pointer_start`
      // makes a conditional group that has an error swallow the rest of mingw-w64's `winnt.h`.
      // Merging `_table_row_name` hides functions inside an error in CPython's `_cursesmodule.c`.
      mergeableExternals: () => [
        sym('_post_type_function_attribute_start'),
        sym('_conditional_string_start'),
        sym('_operand_group_start'),
        sym('_block_marker_start'),
        sym('_alternative_else_start'),
        sym('_preproc_undef'),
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
        sym('_guarded_else_if'),
        sym('_guarded_else_ifdef'),
        sym('_guarded_else_ifndef'),
        sym('pragma_operator'),
        sym('_conditional_marker_ifdef'),
        sym('_conditional_marker_ifndef'),
        sym('_leading_conditional_marker_ifdef'),
        sym('_leading_conditional_marker_ifndef'),
        sym('_braced_macro_type_start'),
        sym('_line_marker_block_start'),
        sym('_header_marker_line'),
        sym('_table_rows_context'),
        sym('conditional_body_open'),
        sym('_macro_words_open'),
        sym('_word_macro_context'),
        sym('_value_group_open'),
        sym('_grouped_call_name'),
        sym('_parameter_wrapper_name'),
        sym('_guarded_arm_end'),
        sym('_member_macro_start'),
        sym('_macro_object_start'),
        sym('_statement_arguments_open'),
        sym('_word_type_name'),
        sym('_braced_signatures_start'),
        sym('_conditional_body_start'),
        sym('_preproc_define'),
        sym('_preproc_include'),
      ],

      extras: ($) => [
        sym('_word_macro_context'),
        sym('_table_rows_context'),
        sym('_directive_context'),
        sym('preproc_empty'),
        $.pragma_operator,
        /\s/,
        token(prec(1, /\\(?:\r\n?|\n\r?)/)),
        $.comment,
      ],

      inline: ($) => [
        sym('_call_operand'),
        $._unattributed_non_case_statement,
        $._single_unattributed_non_case_statement,
        $._unlabeled_non_case_statement,
        $._non_identifier_type_specifier,
        $._non_macro_declaration_modifiers,
        $._unattributed_declarator,
        $._unattributed_field_declarator,
        $._unattributed_type_declarator,
        $._direct_type_declarator,
        $._type_suffix_operand,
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
        $._header_statement,
        $._attributed_body_statement,
        $._single_non_case_statement,
        $._single_attributed_body_statement,
        $._case_body_statement,
        $._case_body_unattributed_statement,
        $._case_label_tail,
        $._case_label_statement,
        $._case_label_chain_statement,
        $.type_specifier,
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
        typeName: () => ['typedef'],
        marker: ($) => [
          'typedef',
          $._declarator_keyword,
          $._extended_type_keyword,
          $._primitive_alias,
          'struct',
          'enum',
          'union',
        ],
        declarator: ($) => [
          'typedef',
          $._declarator_keyword,
          $._extended_type_keyword,
          ...SIZED_TYPE_MODIFIERS,
          ...TYPEOF_KEYWORDS,
          '_Atomic',
          '_BitInt',
        ],
      },

      word: ($) => $.identifier,

      rules: {
        translation_unit: ($) => repeat($._top_level_item),

        header_macro_invocation: ($) =>
          choice(
            sym('_grouped_macro_invocation'),
            sym('_word_list_macro'),
            headerInvocation($, $._header_macro_name, -10),
            $._table_row_call
          ),
        _table_row_call: ($) =>
          seq(
            field('name', alias(sym('_table_row_name'), $.identifier)),
            field('arguments', choice($.argument_list, alias($._header_token_arguments, $.argument_list)))
          ),
        _header_annotations: ($) => {
          const marker = alias($._standalone_header_marker, $.macro_specifier);
          return seq(
            repeat1(seq(marker, sym('_header_marker_line'))),
            $.header_macro_invocation,
            optional(seq(repeat1($._top_level_item), marker, alias(token(/\r\n?|\n\r?/), '\n')))
          );
        },
        _header_line_invocation: ($) => seq($.header_macro_invocation, alias(token(/\r\n?|\n\r?/), '\n')),
        _literal_attribute_name: ($) => $.identifier,
        _known_header_macro_name: ($) => $.identifier,
        _terminated_header_macro_name: ($) => $.identifier,
        _header_run_name: ($) => choice($._known_header_macro_name, $._terminated_header_macro_name, $.identifier),
        _header_run_invocation: ($) =>
          choice(sym('_grouped_macro_invocation'), headerInvocation($, $._header_run_name, 1), $._table_row_call),
        _header_terminated_invocation: ($) => headerInvocation($, $._terminated_header_macro_name, 1),
        _header_variadic_statement: ($) => seq(alias($._header_variadic_call, $.call_expression), ';'),
        _header_empty_statement: () => prec.dynamic(35, ';'),
        _header_variadic_call: ($) =>
          seq(
            field('function', $._header_raw_name),
            field('arguments', alias($._header_variadic_arguments, $.argument_list))
          ),
        _header_named_parameter: ($) => {
          const modifier = choice(
            $.type_qualifier,
            $.attribute_declaration,
            alias('register', $.storage_class_specifier)
          );
          return prec.dynamic(
            -1,
            seq(
              repeat(modifier),
              field('type', $.type_specifier),
              repeat(modifier),
              field('declarator', $._parameter_declarator),
              repeat($.attribute_declaration)
            )
          );
        },
        _header_variadic_arguments: ($) => {
          const operand = choice($._header_call_operand, alias($._header_named_parameter, $.parameter_declaration));
          return seq(
            '(',
            repeat(seq(optional(operand), ',')),
            alias('...', $.preproc_arg),
            repeat(seq(',', optional(operand))),
            ')'
          );
        },
        _standalone_header_marker: ($) => field('name', $.identifier),
        _block_marker: ($) => seq(sym('_block_marker_start'), field('name', $.identifier)),
        _header_marker_else: ($) =>
          seq(
            preprocessor('else'),
            repeat1(seq(alias($._standalone_header_marker, $.macro_specifier), alias(token(/\r\n?|\n\r?/), '\n')))
          ),
        _header_call_or_markers_if: ($) =>
          seq(
            preprocessor('if'),
            field('condition', $._preproc_expression),
            alias(token(/\r\n?|\n\r?/), '\n'),
            repeat1($.header_macro_invocation),
            field('alternative', alias($._header_marker_else, sym('preproc_else'))),
            preprocessor('endif')
          ),
        _header_call_or_markers_ifdef: ($) =>
          seq(
            choice(preprocessor('ifdef'), preprocessor('ifndef')),
            field('name', $.identifier),
            repeat1($.header_macro_invocation),
            field('alternative', alias($._header_marker_else, sym('preproc_else'))),
            preprocessor('endif')
          ),
        ...preprocIf('_in_table', () =>
          choice(
            sym('_header_preproc_item'),
            sym('header_macro_invocation'),
            alias(sym('_standalone_header_marker'), sym('macro_specifier')),
            sym('_nonconditional_directive'),
            ...conditionalForms('table')
          )
        ),
        _table_end_call: ($) =>
          seq(
            field('name', choice($._terminated_header_macro_name, $._known_header_macro_name)),
            field('arguments', $.argument_list)
          ),
        _header_marker_group: ($) => {
          const marker = seq(
            repeat1(alias($._standalone_header_marker, $.macro_specifier)),
            alias(token(/\r\n?|\n\r?/), '\n')
          );
          const item = choice(marker, alias($._table_end_call, $.header_macro_invocation), $._nonconditional_directive);
          const group = choice(...conditionalForms('table'));
          return prec.dynamic(
            -2,
            seq(
              choice($._header_line_invocation, seq($.header_macro_invocation, repeat1($._nonconditional_directive))),
              marker,
              repeat(item),
              group,
              repeat(seq(repeat(choice(marker, $._nonconditional_directive)), group))
            )
          );
        },
        _leading_known_table_name: ($) => prec.dynamic(30, choice($._table_terminated_name, $._table_function_name)),
        _raw_known_table_name: ($) => prec.dynamic(-8, choice($._table_terminated_name, $._table_function_name)),
        _independent_known_table_invocation: ($) =>
          choice(
            seq(field('name', $._leading_known_table_name), field('arguments', $.argument_list)),
            seq(
              field('name', $._raw_known_table_name),
              field('arguments', alias($._header_token_arguments, $.argument_list))
            )
          ),
        _independent_known_table_call: ($) =>
          seq(
            alias($._independent_known_table_invocation, $.header_macro_invocation),
            repeat(choice($._known_call_suffix_directive, knownCallSuffixItem())),
            ';'
          ),
        _table_marker_name: ($) => field('name', $.identifier),
        _leading_empty_marker: ($) => prec.dynamic(30, $._table_marker_name),
        _after_empty_marker_call: ($) => {
          const marker = alias($._leading_empty_marker, $.macro_specifier);
          const directive = $._declaration_directive;
          const call = alias($._visible_table_call, $.header_macro_invocation);
          const terminated = seq(call, repeat(choice($._known_call_suffix_directive, knownCallSuffixItem())), ';');
          return prec.right(seq(marker, repeat(choice(marker, directive, terminated)), terminated));
        },
        _table_terminated_name: ($) => $.identifier,
        _table_function_name: ($) => $.identifier,
        _visible_table_call: ($) =>
          seq(
            field('name', choice($._table_terminated_name, $._table_function_name)),
            field('arguments', choice($.argument_list, alias($._header_token_arguments, $.argument_list)))
          ),
        // Without a group, `F() A int x;` would lose `A` to the table, and without a marker, nothing tells a group of a table
        // from a group of declarations.
        _known_table_group: ($) => {
          const marker = prec.dynamic(8, alias($._table_marker_name, $.macro_specifier));
          const call = alias($._visible_table_call, $.header_macro_invocation);
          const gap = $._nonconditional_directive;
          const ordinary = ordinaryHeaderItem($, $.expression_statement);
          const prefixOrdinary = ordinaryHeaderItem(
            $,
            alias(seq(choice($.expression, $.comma_expression), ';'), $.expression_statement)
          );
          const item = choice(marker, call, gap, ordinary);
          const group = choice(...conditionalForms('table'));
          return prec.dynamic(
            -2,
            seq(
              seq(call, optional(alias(token(/\r\n?|\n\r?/), '\n')), repeat(gap)),
              choice(
                seq(repeat(choice(call, gap, ordinary)), marker, repeat(item), group),
                seq(
                  repeat(choice(call, gap, prefixOrdinary)),
                  group,
                  repeat(choice(call, gap, ordinary, group)),
                  marker,
                  repeat(seq(repeat(choice(gap, ordinary, group)), choice(marker, call)))
                )
              ),
              repeat(seq(repeat(item), group))
            )
          );
        },
        _header_invocation_successor: ($) => {
          const between = repeat(choice($._nonconditional_directive, ...conditionalForms('header')));
          /** @param {import('@willbooster/web-tree-sitter/dsl').Rule} invocation */
          const item = (invocation) =>
            seq(alias(invocation, $.header_macro_invocation), optional(alias(token(/\r\n?|\n\r?/), '\n')), between);
          return prec.dynamic(
            30,
            choice(
              seq(
                repeat1(item($._header_run_invocation)),
                choice(
                  $.declaration,
                  alias(sym('_header_object_declaration'), $.declaration),
                  $.function_definition,
                  alias($._old_style_function_definition, $.function_definition),
                  alias($._conditional_function_definition, $.function_definition),
                  $.type_definition,
                  alias($._macro_modified_declaration, $.declaration),
                  alias($._conditional_declaration, $.declaration),
                  alias($._header_following_call_statement, $.expression_statement),
                  alias($._header_variadic_statement, $.expression_statement)
                )
              ),
              seq(
                repeat(item($._header_run_invocation)),
                item($._header_terminated_invocation),
                alias($._header_empty_statement, $.expression_statement)
              )
            )
          );
        },
        _confirmed_type: ($) => $._type_identifier,
        _confirmed_return_descriptor: ($) => field('type', $._confirmed_type),
        _literal_attribute_tail: ($) => prec(PREC.CALL, $.identifier),
        _evidenced_attribute_suffix: ($) =>
          prec.dynamic(40, seq(field('name', $._literal_attribute_tail), field('arguments', $.argument_list))),
        _evidenced_attribute_call: ($) =>
          prec.dynamic(40, seq(field('name', $._literal_attribute_name), field('arguments', $.argument_list))),
        _evidenced_attribute_specs: ($) => {
          const attr = alias($._evidenced_attribute_call, $.attribute_specifier);
          const modifier = choice(attr, $._non_macro_declaration_modifiers);
          const type = field('type', choice($.type_specifier, alias($._known_return_macro, $.macro_type_specifier)));
          const visibleType = field(
            'type',
            choice(
              $._non_identifier_type_specifier,
              $._confirmed_type,
              alias($._known_return_macro, $.macro_type_specifier)
            )
          );
          return choice(
            seq(
              choice(
                seq(repeat(choice($._non_macro_declaration_modifiers, $.macro_specifier)), attr),
                $.attribute_declaration,
                $.ms_declspec_modifier
              ),
              repeat(choice(modifier, $.macro_specifier, alias($._modifier_call, $.attribute_specifier))),
              choice(
                seq(visibleType, repeat(choice(modifier, $.macro_specifier))),
                seq(type, repeat(choice(modifier, alias($._leading_empty_marker, $.macro_specifier))))
              )
            ),
            seq(visibleType, repeat($._non_macro_declaration_modifiers), attr, repeat(modifier))
          );
        },
        _evidenced_attribute_declarator: ($) => {
          const attr = alias($._evidenced_attribute_suffix, $.attribute_specifier);
          const declarator = field('declarator', $._declarator);
          return choice(
            seq($._evidenced_attribute_specs, optional($.ms_call_modifier), declarator, repeat(attr)),
            seq(
              field(
                'type',
                choice(
                  $._non_identifier_type_specifier,
                  $._confirmed_type,
                  alias($._known_return_macro, $.macro_type_specifier)
                )
              ),
              field(
                'declarator',
                choice($._declarator, alias($._function_declaration_declarator, $.function_declarator))
              ),
              repeat1(attr)
            )
          );
        },
        _visible_return_name: ($) => $.identifier,
        _known_return_macro: ($) =>
          seq(
            field('name', $._visible_return_name),
            field(
              'arguments',
              choice(
                $.argument_list,
                alias($._header_token_arguments, $.argument_list),
                prec.dynamic(80, alias($._nested_return_operand, $.argument_list))
              )
            )
          ),
        _nested_return_call: ($) =>
          seq(
            field('function', $._visible_return_name),
            field(
              'arguments',
              choice(
                $.argument_list,
                alias($._header_token_arguments, $.argument_list),
                prec.dynamic(2, alias($._nested_return_operand, $.argument_list))
              )
            )
          ),
        _nested_return_operand: ($) => {
          const call = alias($._nested_return_call, $.call_expression);
          const operand = choice($.expression, $.type_descriptor);
          return seq('(', repeat(seq(operand, ',')), call, repeat(seq(',', choice(call, operand))), ')');
        },
        _evidenced_attribute_declaration: ($) => prec.dynamic(65, seq($._evidenced_attribute_declarator, ';')),
        _evidenced_attribute_definition: ($) =>
          prec.dynamic(65, seq($._evidenced_attribute_declarator, field('body', $.compound_statement))),
        _macro_return_type: ($) =>
          prec.dynamic(
            4,
            seq(
              field('name', choice($._macro_type_name, alias(VA_ARG_KEYWORDS, $.identifier))),
              choice(
                prec.dynamic(
                  58,
                  seq('(', field('type', alias($._confirmed_return_descriptor, $.type_descriptor)), ')')
                ),
                prec.dynamic(
                  58,
                  seq('(', field('type', alias($._explicit_macro_type_argument, $.type_descriptor)), ')')
                ),
                seq('(', field('type', $.type_descriptor), ')'),
                field('arguments', alias($._raw_string_macro_type_arguments, $.argument_list))
              )
            )
          ),
        _macro_return_declaration: ($) =>
          declarationRule(
            $,
            field('type', alias($._macro_return_type, $.macro_type_specifier)),
            $._declaration_modifiers,
            false
          ),
        // The macro contains the whole signature, as `YY_DECL` does in the scanners that flex generates.
        _macro_signature_definition: ($) =>
          prec.dynamic(-5, seq(field('declarator', $.identifier), field('body', $.compound_statement))),
        _macro_return_definition: ($) =>
          prec.dynamic(
            20,
            seq(
              field('type', alias($._macro_return_type, $.macro_type_specifier)),
              choice(field('declarator', $._declarator), $._function_declarator_with_directives),
              repeat(sym('_declaration_directive')),
              field('body', $.compound_statement)
            )
          ),
        _header_explicit_function_definition: ($) =>
          ordinaryFunctionDefinition($, $._braced_declaration_specifiers, sym('_function_declarator_with_directives')),
        _header_raw_name: ($) => prec.dynamic(8, $.identifier),
        _header_raw_statement: ($) =>
          prec.dynamic(12, seq(alias($._header_following_raw_call, $.call_expression), ';')),
        _header_known_raw_call: ($) =>
          seq(
            field('function', prec.dynamic(20, choice($._known_header_macro_name, $._terminated_header_macro_name))),
            field('arguments', alias($._header_token_arguments, $.argument_list))
          ),
        _header_following_call_statement: ($) =>
          seq(
            choice(
              $.call_expression,
              alias($._header_following_raw_call, $.call_expression),
              alias($._header_known_raw_call, $.call_expression)
            ),
            ';'
          ),
        _header_following_keyword_arguments: ($) =>
          seq(
            '(',
            choice(
              alias($.primitive_type, $.identifier),
              seq(
                repeat(seq(optional($._header_call_operand), ',')),
                $._header_keyword_operand,
                repeat(seq(',', optional($._header_call_operand)))
              )
            ),
            ')'
          ),
        _header_call_operand: ($) =>
          choice($.expression, alias($._explicit_macro_type_argument, $.type_descriptor), $._header_keyword_operand),
        _header_keyword_operand: ($) =>
          choice(alias(choice('struct', 'union', 'enum'), $.identifier), $._header_keyword_content),
        _header_keyword_content: ($) =>
          seq(repeat($._header_following_piece), $._header_keyword_evidence, repeat($._header_following_piece)),
        _header_keyword_evidence: ($) =>
          choice(
            alias(choice('sizeof', '_Generic'), $.identifier),
            alias('...', $.preproc_arg),
            alias($._header_extra_token_keyword, $.identifier),
            alias($._header_following_keyword_arguments, $.argument_list),
            seq($.identifier, alias($._header_following_keyword_arguments, $.argument_list)),
            seq(optional($._header_bracket_base), '[', choice($._header_keyword_content, '*'), ']'),
            seq('{', $._header_keyword_content, '}')
          ),
        _header_bracket_base: ($) =>
          seq(
            choice($.identifier, $.parenthesized_expression, alias($._header_token_group, $.argument_list)),
            repeat(
              choice(
                $._header_other_group,
                seq('[', $.expression, ']'),
                alias($._header_token_group, $.argument_list),
                seq(choice('.', '->'), $.identifier)
              )
            )
          ),
        _header_following_piece: ($) => choice($._header_raw_piece, alias($._header_extra_token_keyword, $.identifier)),
        _header_following_raw_call: ($) =>
          choice(
            seq(
              field('function', $._header_split_name),
              field('arguments', alias($._header_token_arguments, $.argument_list))
            ),
            seq(
              field('function', $._header_raw_name),
              field(
                'arguments',
                choice(
                  prec.dynamic(24, $.argument_list),
                  alias(prec.dynamic(-2, $._header_following_keyword_arguments), $.argument_list)
                )
              )
            )
          ),
        _header_macro_name: ($) => $.identifier,
        _header_split_name: ($) => prec.dynamic(-8, $.identifier),
        _header_wrapped_definition: ($) =>
          seq('(', alias($._header_explicit_function_definition, $.function_definition), ')'),
        _header_token_arguments: ($) => prec.dynamic(-4, $._header_token_group),
        // Shifting 'if' opens a name scope even in a token argument. Close it here, since this
        // reading never reduces an if_statement and the parser could not merge later calls otherwise.
        _header_if_keyword: () => 'if',
        _header_token_keyword: () =>
          prec.dynamic(
            20,
            choice(
              'break',
              'continue',
              'do',
              'else',
              'for',
              'goto',
              sym('_header_if_keyword'),
              'return',
              'switch',
              'while',
              'struct',
              'union',
              'enum'
            )
          ),
        // Filled from the completed grammar in prepareCGrammar.
        _header_extra_token_keyword: () => 'case',
        _header_token_group: ($) => macroAttributeArgumentList($._header_token_argument),
        _word_list_macro: ($) =>
          seq(field('name', $.identifier), field('arguments', alias(sym('_word_list_arguments'), $.argument_list))),
        _word_list_arguments: () => seq(alias(sym('_macro_words_open'), '('), repeat1(sym('_indexed_word_piece')), ')'),
        _word_list_macro_type: ($) =>
          seq(
            field('name', alias(sym('_word_type_name'), $.identifier)),
            field('arguments', alias(sym('_indexed_word_arguments'), $.argument_list))
          ),
        _indexed_word_arguments: () => seq('(', repeat1(choice(',', sym('_indexed_word_piece'))), ')'),
        _indexed_word_piece: ($) =>
          choice(
            sym('_indexed_macro_word'),
            alias('*', $.preproc_arg),
            alias(sym('_word_list_call'), $.call_expression)
          ),
        _indexed_macro_word: ($) =>
          choice(
            $.identifier,
            alias($._header_token_keyword, $.identifier),
            alias($._header_extra_token_keyword, $.identifier),
            alias($.primitive_type, $.identifier),
            alias(choice('sizeof', '_Generic'), $.identifier)
          ),
        _word_list_call: ($) => seq(field('function', sym('_indexed_macro_word')), field('arguments', $.argument_list)),
        _header_other_group: ($) =>
          seq('[', optional($._header_token_argument), repeat(seq(',', optional($._header_token_argument))), ']'),
        _header_loose_delimiter: () => prec.dynamic(-50, alias(choice('{', '}', '[', ']'), sym('preproc_arg'))),
        _header_brace_group: ($) => prec.dynamic(-40, seq('{', repeat($._header_raw_piece), '}')),
        ...preprocIf('_in_raw_macro_group', () => sym('_header_raw_piece'), -1),
        _header_raw_piece: ($) =>
          choice(
            $._nonconditional_directive,
            ...conditionalForms('raw_macro_group'),
            // oxlint-disable-next-line no-useless-escape -- The generator uses Rust regex character classes.
            alias(token(prec(-3, /[^\s{}()\[\]"'\/]+/)), $.preproc_arg),
            '/',
            $.string_literal,
            $.char_literal,
            $.raw_string_literal,
            seq('(', repeat($._header_raw_piece), ')'),
            seq('[', repeat($._header_raw_piece), ']'),
            $._header_brace_group
          ),
        _header_token_call: ($) =>
          seq(
            choice($.identifier, alias(choice($._header_token_keyword, 'sizeof', '_Generic'), $.identifier)),
            alias($._header_token_group, $.argument_list)
          ),
        _header_token_argument: ($) =>
          repeat1(
            choice(
              ...conditionalForms('call_argument'),
              $._header_token_call,
              $.field_designator,
              $._nonconditional_directive,
              $.identifier,
              $.number_literal,
              $.string_literal,
              $.char_literal,
              $.raw_string_literal,
              alias($.primitive_type, $.identifier),
              alias($._header_token_keyword, $.identifier),
              prec.dynamic(-20, alias($._header_extra_token_keyword, $.identifier)),
              prec(-1, alias(choice('sizeof', '_Generic'), $.identifier)),
              prec.dynamic(TYPE_ARGUMENT_PRECEDENCE - 1, alias(token(prec(-1, /\*+/)), $.preproc_arg)),
              // oxlint-disable-next-line no-useless-escape -- The generator uses Rust regex character classes.
              alias(token(prec(-2, /[!%&*+\-./:;<=>?\[\]^|~]+/)), $.preproc_arg),
              alias(sym('_lone_operator'), $.preproc_arg),
              alias(
                choice(
                  '.',
                  '...',
                  '->',
                  '++',
                  '--',
                  '<<',
                  '>>',
                  '<=',
                  '>=',
                  '==',
                  '!=',
                  '&&',
                  '||',
                  '*=',
                  '/=',
                  '%=',
                  '+=',
                  '-=',
                  '<<=',
                  '>>=',
                  '&=',
                  '^=',
                  '|=',
                  '##',
                  '<:',
                  ':>',
                  '<%',
                  '%>',
                  '%:',
                  '%:%:'
                ),
                $.preproc_arg
              ),
              alias($._header_token_group, $.argument_list),
              $._header_other_group,
              $._header_brace_group,
              $._header_loose_delimiter
            )
          ),

        _top_level_item: ($) => headerItem($, $._top_level_statement),

        // The `if` of an else clause that stands alone closed inside the conditional group before it.
        _block_item: ($) => choice($._block_code_item, $._block_directive_item, $._shared_if_body, $.else_clause),
        _shared_if_body: ($) =>
          prec.right(
            seq(
              choice(...conditionalForms('if_header')),
              sym('_shared_if_start'),
              alias(sym('_shared_block_tail'), $.compound_statement),
              optional($.else_clause)
            )
          ),
        ...preprocIf('_in_if_header', () => alias(sym('_open_if_header'), sym('if_statement')), 0, 'required'),
        _open_if_header: ($) =>
          seq(
            'if',
            field('condition', $.parenthesized_expression),
            field('consequence', alias(sym('_open_if_block'), $.compound_statement))
          ),
        _open_if_block: ($) => seq('{', repeat($._block_item)),
        _block_code_item: ($) =>
          choice(
            alias($._statement_function_definition, $.function_definition),
            $.linkage_specification,
            blockDeclaration(),
            $.statement,
            $._statement_empty_declaration
          ),

        _block_directive_item: ($) =>
          choice(
            seq(
              choice(...conditionalForms('statement')),
              repeat(seq(sym('_separate_else_start'), choice(...conditionalForms('if_alternative'))))
            ),
            $.preproc_include,
            $.preproc_def,
            $.preproc_function_def,
            $.preproc_call
          ),

        _header_preproc_item: ($) =>
          choice(prec(-1, $.ms_declspec_modifier), headerItem($, alias($._header_statement, $.statement))),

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

        _preproc_include_segment: ($) => prec.dynamic(-1, $._preproc_include_token),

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

        preproc_def: ($) => choice($._empty_preproc_def, $._valued_preproc_def),
        _empty_preproc_def: ($) => preprocObjectDefinition($, false),
        _valued_preproc_def: ($) => preprocObjectDefinition($, true),

        preproc_function_def: ($) =>
          choice($._literal_attribute_def, $._terminated_preproc_function_def, $._ordinary_preproc_function_def),
        _literal_attribute_def: ($) =>
          preprocFunctionDefinition($, alias(sym('_literal_attribute_arg'), $.preproc_arg), true),
        _ordinary_preproc_function_def: ($) => preprocFunctionDefinition($, $._macro_replacement),
        _terminated_preproc_function_def: ($) =>
          preprocFunctionDefinition($, alias(sym('_terminated_preproc_arg'), $.preproc_arg), true),

        _invalid_raw_argument: ($) =>
          seq(alias(sym('_unterminated_raw_arg'), $.preproc_arg), sym('_raw_argument_boundary'), token.immediate('"')),

        _macro_replacement: ($) => choice($.preproc_arg, sym('_invalid_raw_argument')),

        preproc_params: ($) =>
          seq(alias($._preproc_lparen, '('), commaSep(choice(seq($.identifier, optional('...')), '...')), ')'),

        _preproc_undef_directive: ($) =>
          seq(
            field('directive', alias(sym('_preproc_undef'), sym('preproc_directive'))),
            field('argument', alias($.identifier, $.preproc_arg)),
            sym('_preproc_newline')
          ),
        preproc_call: ($) =>
          choice(
            $._preproc_undef_directive,
            preprocCall(
              $,
              alias(sym('_preproc_pragma'), sym('preproc_directive')),
              choice($._preproc_directive_arg, $.preproc_arg)
            ),
            preprocCall($, sym('preproc_directive'), $._preproc_directive_arg)
          ),

        ...preprocIf('_in_header', () => sym('_header_preproc_item')),
        preproc_if_in_header: ($) =>
          choice(
            /** @type {import('@willbooster/web-tree-sitter/dsl').RuleBuilder<string>} */
            (preprocIf('_in_header', () => sym('_header_preproc_item')).preproc_if_in_header)($),
            $._header_call_or_markers_if
          ),
        preproc_ifdef_in_header: ($) =>
          choice(
            /** @type {import('@willbooster/web-tree-sitter/dsl').RuleBuilder<string>} */
            (preprocIf('_in_header', () => sym('_header_preproc_item')).preproc_ifdef_in_header)($),
            $._header_call_or_markers_ifdef
          ),
        ...preprocIf('', () => seq(sym('_single_case_body'), repeat(sym('_declaration_directive'))), 0, 'required'),
        ...preprocIf('_in_statement', () => choice(sym('_block_item'), sym('guarded_block'))),
        // A guarded `} else if (b) {` or `} {` closes the block before the group and opens one that the group leaves
        // unclosed, so the statements after it are apart from that block.
        guarded_block: ($) =>
          prec.right(
            seq(
              '}',
              optional(seq('else', optional(seq('if', field('condition', $.parenthesized_expression))))),
              '{',
              repeat($._block_item)
            )
          ),
        // `#ifdef X\n FLAG |\n#endif\n 0`
        _guarded_value: ($) =>
          seq(prefixDirective(), repeat(choice(prefixDirective(), emptyDirective())), field('right', $.expression)),
        ...preprocIf('_in_logical_prefix', () =>
          choice(
            seq(sym('expression'), field('operator', choice(...GUARDED_OPERATORS))),
            prefixDirective(),
            emptyDirective()
          )
        ),
        ...preprocIf('_in_logical_suffix', () =>
          choice(
            seq(field('operator', choice(...GUARDED_OPERATORS)), sym('expression')),
            suffixDirective(),
            emptyDirective()
          )
        ),
        _if_alternative_code: ($) => seq(choice($.else_clause, $._block_code_item), repeat($._block_item)),
        ...preprocIf('_in_empty_value', emptyDirective),
        // One rule for every place, so that the token after the groups decides what they follow.
        _empty_directives: ($) => seq(optional($._empty_directives), emptyDirective()),
        ...preprocIf(
          '_in_if_alternative',
          () =>
            choice(
              seq(repeat1(sym('_block_directive_item')), optional(sym('_if_alternative_code'))),
              sym('_if_alternative_code')
            ),
          0,
          false,
          (command) => alias(sym('_guarded_else_' + command), '#' + command)
        ),
        ...preprocIf('_in_single_case', () =>
          choice(
            alias(sym('_case_body_statement'), sym('statement')),
            blockDeclaration(),
            sym('_nonconditional_directive'),
            ...conditionalForms('single_case')
          )
        ),
        ...preprocIf('_in_field_declaration_list', () => sym('_field_declaration_list_item')),
        ...preprocIf('_in_enumerator_list', () => sym('_enumerator_list_item')),
        ...preprocIf('_in_enumerator_directives', () => sym('_declaration_directive')),
        ...preprocIf(
          '_in_declarator_suffix',
          () => choice(sym('_declarator_suffix_directive'), declaratorSuffixItem()),
          -1
        ),
        ...preprocIf(
          '_in_known_call_suffix',
          () => choice(sym('_known_call_suffix_directive'), knownCallSuffixItem()),
          -1
        ),
        _known_suffix_marker: ($) => $.identifier,
        _literal_suffix_callee: ($) => $.identifier,
        _joined_suffix_callee: ($) => $.identifier,
        _empty_suffix_callee: ($) => $.identifier,
        _known_suffix_macro: ($) => field('name', choice($._known_suffix_marker, $._table_marker_name)),
        _known_suffix_name: ($) =>
          prec.dynamic(
            70,
            choice(
              $._known_suffix_marker,
              $._empty_suffix_callee,
              $._table_function_name,
              $._literal_suffix_callee,
              $._joined_suffix_callee
            )
          ),
        _known_suffix_call: ($) =>
          prec.dynamic(
            8,
            seq(
              field('function', $._known_suffix_name),
              repeat($._declaration_directive),
              field('arguments', choice($.argument_list, alias($._header_token_arguments, $.argument_list)))
            )
          ),
        _known_call_suffix_directive: ($) =>
          choice($._nonconditional_directive, ...conditionalForms('known_call_suffix')),
        _declarator_suffix_directive: ($) =>
          choice($._nonconditional_directive, ...conditionalForms('declarator_suffix')),
        ...preprocIf(
          '_in_enumerator_list_no_comma',
          () =>
            choice(
              seq(
                repeat(sym('_enumerator_list_item')),
                choice(sym('enumerator'), ...conditionalForms('enumerator_list_no_comma')),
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
            prec.right(
              repeat1(
                choice($.preproc_call, seq($.preproc_include, optional(',')), $.preproc_def, $.preproc_function_def)
              )
            ),
            ...conditionalForms('enumerator_list')
          ),

        _declaration_directive: ($) =>
          choice(
            $.preproc_call,
            $.preproc_include,
            $.preproc_def,
            $.preproc_function_def,
            ...conditionalForms('enumerator_directives')
          ),

        _enumerator_directives: ($) => prec.right(repeat1($._declaration_directive)),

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
            commaSep(
              choice(
                $._preproc_expression,
                alias(sym('_preproc_dotted_argument'), $.preproc_arg),
                $.system_lib_string,
                $.string_literal,
                $.raw_string_literal
              )
            ),
            ')'
          ),

        _preproc_dotted_argument: ($) => prec(-1, seq($._preproc_expression, repeat1(seq('.', $.identifier)))),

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

        _function_body_macro: ($) => $.identifier,
        _stub_declarator: ($) => seq(field('declarator', $._declarator), field('parameters', $.parameter_list)),
        function_definition: ($) =>
          choice(
            prec.dynamic(
              -100,
              seq(
                $._braced_declaration_specifiers,
                field('declarator', alias(sym('_stub_declarator'), $.function_declarator)),
                field('body', sym('_function_body_macro'))
              )
            ),
            seq(repeat($._declaration_modifiers), sym('_shared_signature_definition')),
            seq(
              $._braced_declaration_specifiers,
              field('declarator', $._declaration_declarator),
              field('body', sym('_scoped_conditional_body'))
            ),
            ordinaryFunctionDefinition(
              $,
              $._braced_declaration_specifiers,
              sym('_function_declarator_with_directives')
            ),
            prec.dynamic(
              4,
              seq(
                choice(
                  optional($.storage_class_specifier),
                  seq(
                    choice($.storage_class_specifier, $.attribute_specifier),
                    repeat(choice($.storage_class_specifier, $.attribute_specifier))
                  )
                ),
                choice(
                  field('declarator', alias($._implicit_function_declarator, $.function_declarator)),
                  $._implicit_function_declarator_with_directives
                ),
                choice(field('body', $.compound_statement), $._implicit_old_style_body)
              )
            )
          ),
        _implicit_old_style_body: ($) =>
          seq(
            sym('_old_style_declarations_start'),
            repeat(seq(repeat(sym('_declaration_directive')), alias($._old_style_parameter, $.declaration))),
            repeat(sym('_declaration_directive')),
            alias($._last_old_style_parameter, $.declaration),
            repeat(sym('_declaration_directive')),
            field('body', $.compound_statement)
          ),
        _typed_old_style_body: ($) =>
          seq(
            sym('_typed_old_style_declarations_start'),
            repeat1(seq($.declaration, repeat(sym('_declaration_directive')))),
            field('body', $.compound_statement)
          ),
        _old_style_parameter: ($) => oldStyleParameterDeclaration($, ';'),
        _last_old_style_parameter: ($) => oldStyleParameterDeclaration($, alias(sym('_old_style_body_semicolon'), ';')),
        _implicit_function_declarator_with_directives: ($) =>
          declaratorWithDirectives(alias($._implicit_function_declarator, $.function_declarator)),
        _implicit_function_declarator: ($) =>
          seq(
            field('declarator', $._implicit_function_name),
            field(
              'parameters',
              choice(
                alias($._implicit_parameter_list, $.parameter_list),
                alias($._macro_parameter_list, $.parameter_list),
                $.parameter_list
              )
            )
          ),
        _implicit_function_name: ($) =>
          choice($._header_macro_name, alias($._implicit_parenthesized_name, $.parenthesized_declarator)),
        _implicit_parenthesized_name: ($) => seq('(', field('declarator', $._implicit_function_name), ')'),
        _implicit_parameter_list: ($) => prec.dynamic(1, seq('(', commaSep($.identifier), ')')),
        // The arguments of a macro that generates a function, as in `SYSCALL_DEFINE1(f, int, policy)`. A bare one reads as
        // a type unless a variable has its name.
        _macro_parameter_list: ($) =>
          seq('(', commaSep1(choice(prec.dynamic(-1, $.identifier), $.parameter_declaration)), ')'),
        _statement_function_definition: ($) =>
          ordinaryFunctionDefinition(
            $,
            $._statement_declaration_specifiers,
            sym('_function_declarator_with_directives')
          ),
        _function_declarator_with_directives: ($) => declaratorWithDirectives($._declaration_declarator),
        _old_style_function_definition: ($) =>
          functionDefinitionRule($, functionDefinitionSpecifiers($, $._braced_declaration_specifiers), true),

        _old_style_declarator: ($) =>
          field(
            'declarator',
            choice(
              alias($._old_style_function_declarator, $.function_declarator),
              alias($._old_style_pointer_declarator, $.pointer_declarator),
              alias($._old_style_parenthesized_declarator, $.parenthesized_declarator)
            )
          ),

        _old_style_parenthesized_declarator: ($) => parenthesizedDeclaratorRule($, $._old_style_declarator),

        _old_style_pointer_declarator: ($) => prec.dynamic(1, pointerDeclaratorRule($, $._old_style_declarator)),

        _function_rest: ($) =>
          seq(
            optional($.ms_call_modifier),
            choice(
              seq(
                optional(choice(sym('_post_type_function_attribute_start'), sym('_braced_function_attribute_start'))),
                field('declarator', $._declarator)
              ),
              field('declarator', alias($._wrapped_parameter_declarator, $.function_declarator)),
              field('declarator', alias($._wrapped_parameter_pointer, $.pointer_declarator)),
              seq(
                sym('_braced_function_attribute_start'),
                field('declarator', alias(sym('_braced_macro_declarator'), $._declarator))
              )
            ),
            repeat($._declaration_directive),
            field('body', choice($.compound_statement, alias($._marked_function_body, $.compound_statement)))
          ),
        _old_style_function_rest: ($) =>
          seq(
            optional(choice(sym('_post_type_function_attribute_start'), sym('_braced_function_attribute_start'))),
            field('declarator', $._old_style_declarator),
            choice(
              prec.dynamic(4, seq(repeat($._declaration_directive), sym('_typed_old_style_body'))),
              seq(
                repeat1(seq(repeat($._declaration_directive), $.declaration)),
                repeat($._declaration_directive),
                field('body', $.compound_statement)
              )
            )
          ),

        _conditional_function_definition: ($) =>
          choice(
            functionDefinitionRule($, sym('_conditional_function_specifiers'), false),
            functionDefinitionRule($, sym('_conditional_function_specifiers'), true)
          ),
        _conditional_function_specifiers: ($) =>
          seq(
            $._declaration_specifiers,
            repeat1(
              seq(
                choice($._conditional_macro_specifier, $._leading_conditional_macro_specifier),
                repeat(choice($._non_macro_declaration_modifiers, $._declaration_directive))
              )
            )
          ),

        _declaration_declarators: ($) => seq($._ordinary_item, optional($._more_declarators)),
        // The forms of a declaration differ only up to their first declarator.
        _more_declarators: ($) =>
          repeat1(seq(',', repeat(choice($._declaration_directive, $.attribute_specifier)), $._ordinary_item)),
        _ordinary_item: ($) => seq(field('declarator', declarationItems($).item), repeat(declarationDirectiveTail())),
        // A marker macro after a built-in type, as `CALLBACK` in `void CALLBACK f(void)`. A type named by an identifier is
        // left out, since `T M x` would otherwise read every two-word declaration two ways.
        _bare_post_type_markers: ($) =>
          seq(field('type', choice($.primitive_type, $.sized_type_specifier)), repeat1($.macro_specifier)),

        // Only compete inside a complete prototype. A conflict on every function declarator
        // also changes how the parser resolves casts and annotated parameter names.
        _wrapped_function_name: ($) =>
          seq(
            field(
              'declarator',
              choice($._visible_annotation_name, $._joined_suffix_callee, alias(sym('_wrapped_name'), $.identifier))
            ),
            field('parameters', $.parameter_list)
          ),
        _exported_function: ($) =>
          seq(
            field(
              'declarator',
              choice(
                $.parenthesized_declarator,
                prec.dynamic(PREC.PAREN_DECLARATOR + 3, alias(sym('_wrapped_function_name'), $.function_declarator))
              )
            ),
            field('parameters', $.parameter_list),
            optional(alias($._function_macro_specifier, $.macro_specifier))
          ),
        declaration: ($) =>
          choice(
            // In API T (f)(int), beat the ordinary declaration (+1) despite the marker (-2).
            // Otherwise T(f)(int) binds T as a function returning a function.
            prec.dynamic(
              4 - PREC.PAREN_DECLARATOR,
              seq(
                $._braced_declaration_specifiers,
                field('declarator', alias(sym('_exported_function'), $.function_declarator)),
                ';'
              )
            ),
            seq(
              field(
                'type',
                choice(
                  alias(sym('_anonymous_struct'), $.struct_specifier),
                  alias(sym('_anonymous_union'), $.union_specifier)
                )
              ),
              field('declarator', $.identifier),
              alias($._object_annotation_call, $.call_expression),
              ';'
            ),
            declarationRule(
              $,
              choice($._braced_declaration_specifiers, $._guarded_type_specifiers, $._marked_macro_type_specifiers),
              $._declaration_modifiers
            ),
            sym('_bare_marker_initializer_declaration')
          ),
        _statement_declaration: ($) =>
          choice(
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

        type_definition: ($) => typeDefinitionRule($, true),
        _statement_type_definition: ($) => typeDefinitionRule($, false),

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

        _macro_declaration_specifiers: ($) => {
          const modifier = choice(
            $._non_macro_declaration_modifiers,
            alias($._macro_attribute_suffix, $.attribute_specifier)
          );
          const postModifier = choice(
            $._non_macro_declaration_modifiers,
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

        ...preprocIf('_in_typedef', () => sym('_typedef_branch_item')),
        _guarded_specifier: ($) => choice($.storage_class_specifier, $.macro_specifier),
        _typedef_branch_item: ($) =>
          choice($._typedef_gap_item, typedefSize(), $._typedef_base, $.storage_class_specifier, $._typedef_annotation),
        _sized_type_gap_item: () =>
          choice(
            sym('type_qualifier'),
            sym('storage_class_specifier'),
            sym('_nonconditional_directive'),
            ...conditionalForms('typedef'),
            sym('_leading_conditional_macro_specifier'),
            sym('_conditional_macro_specifier')
          ),
        _typedef_modifier: () =>
          choice(
            sym('_leading_conditional_macro_specifier'),
            sym('_extension_prefix'),
            sym('type_qualifier'),
            sym('attribute_specifier'),
            sym('attribute_declaration'),
            sym('ms_declspec_modifier')
          ),
        _typedef_gap_item: ($) =>
          choice(
            $._typedef_modifier,
            $._nonconditional_directive,
            $._conditional_macro_specifier,
            ...conditionalForms('typedef')
          ),
        _parenthesized_type_specifier: () => choice(...parenthesizedTypeSpecifiers()),
        _typedef_base: () => typedefBase(),
        _typedef_keyword: () => seq('typedef', typedefGap()),
        _typedef_annotation: ($) => choice($.macro_specifier, alias($._modifier_call, $.attribute_specifier)),
        _modifier_call: ($) =>
          seq(
            field('name', $.identifier),
            field('arguments', alias($._macro_attribute_argument_list, $.argument_list))
          ),
        _typedef_attribute: ($) => alias($._evidenced_attribute_call, $.attribute_specifier),
        _typedef_base_marker: ($) => seq(choice($.macro_specifier, $._typedef_attribute), typedefGap()),
        _typedef_marker: ($) => seq($._typedef_annotation, typedefGap()),
        _typedef_size: () => seq(typedefSize(), typedefGap()),
        _typedef_after_size: ($) =>
          seq(repeat(choice($._typedef_size, $._typedef_base_marker, $._typedef_marker)), $._typedef_continuation),
        _typedef_continuation: ($) =>
          prec.dynamic(
            1,
            seq(
              field(
                'type',
                choice(
                  alias(choice($._declarator_keyword, $._extended_type_keyword), $.primitive_type),
                  $.bit_int_specifier
                )
              ),
              typedefGap()
            )
          ),
        _typedef_specifiers: ($) => {
          const gap = typedefGap();
          const size = $._typedef_size;
          const markers = repeat($._typedef_marker);
          const modifiers = repeat(choice(size, $._typedef_base_marker));
          const base = seq($._typedef_base, gap);
          const keyword = $._typedef_keyword;
          const annotatedStruct = seq(
            field('type', alias(sym('_anonymous_struct'), sym('struct_specifier'))),
            sym('_specifier_annotation'),
            gap
          );
          const leadingKeyword = seq(optional(prec.dynamic(2, $.macro_specifier)), keyword);
          const continuation = $._typedef_continuation;
          /** @param {import('@willbooster/web-tree-sitter/dsl').Rule} identifier */
          const named = (identifier) =>
            field('type', choice(identifier, prec.dynamic(-1, alias('thread_local', sym('type_identifier')))));
          return choice(
            seq(
              choice(
                seq(base, modifiers, keyword),
                seq(size, modifiers, continuation, modifiers, keyword),
                seq(size, modifiers, keyword, optional($._typedef_after_size)),
                prec.dynamic(
                  10,
                  seq(
                    leadingKeyword,
                    markers,
                    choice(base, annotatedStruct, seq(size, optional($._typedef_after_size)))
                  )
                )
              ),
              repeat(choice(size, $._typedef_base_marker, $._typedef_marker))
            ),
            seq(
              leadingKeyword,
              markers,
              choice(
                named(choice($.macro_type_specifier, $._type_identifier)),
                field('type', alias($._typedef_sized_identifier, $.sized_type_specifier))
              ),
              gap,
              // A marker after an identifier-named type, as FAR in typedef Byte FAR Bytef. It ranks below a marker before
              // the type, as CONST in typedef CONST WCHAR *PCWCH, so only a visible typedef name moves the type forward.
              repeat(prec.dynamic(-1, seq($.macro_specifier, gap)))
            )
          );
        },
        _typedef_sized_identifier: ($) =>
          seq(field('type', $._sized_type_identifier), repeat1(seq(choice(...SIZED_TYPE_MODIFIERS), typedefGap()))),
        _type_definition_declarators: ($) =>
          seq(
            commaSep1(sym('_role_typedef_item')),
            // Rank the whole suffix once so extra annotations cannot turn a function declarator into a modifier.
            optional(prec.dynamic(-5, repeat1(choice($.attribute_specifier, $.macro_specifier)))),
            ';'
          ),
        _role_typedef_item: ($) => field('declarator', $._type_declarator),

        _declaration_modifiers: ($) =>
          choice($._non_macro_declaration_modifiers, $.macro_specifier, $._leading_conditional_macro_specifier),

        _statement_declaration_modifiers: ($) =>
          choice($._non_macro_declaration_modifiers, $._leading_conditional_macro_specifier),

        _non_macro_declaration_modifiers: ($) =>
          choice(
            $.storage_class_specifier,
            $.type_qualifier,
            $.attribute_specifier,
            // GNU code can put `__extension__` after a leading C23 attribute, as in `[[maybe_unused]] __extension__ int x;`.
            seq($.attribute_declaration, optional($._extension_prefix)),
            $.ms_declspec_modifier,
            $._specifier_annotation
          ),

        // The scanner marks each annotation, since `_X_(a)` could also be a declarator and either name in `T M x` the type.
        _specifier_annotation: ($) =>
          seq(
            sym('_specifier_annotation_start'),
            choice($.macro_specifier, alias(sym('_specifier_annotation_call'), $.attribute_specifier))
          ),

        _braced_declaration_specifiers: ($) => declarationSpecifiers($, true),
        _declaration_specifiers: ($) => declarationSpecifiers($),
        _marked_declaration_specifiers: ($) =>
          seq(optional($._extension_prefix), declarationSpecifiers($, false, true)),
        _confirmed_parameter_macro_case_type: ($) => alias($._macro_case_identifier, sym('type_identifier')),
        _parameter_annotation_type: ($) => prec.dynamic(-3, $._type_identifier),
        _parameter_macro_case_type: ($) => alias($._macro_case_identifier, sym('type_identifier')),
        _parameter_declaration_specifiers: ($) => declarationSpecifiers($, false, 'parameter'),
        _known_parameter_initial: ($) => prec.dynamic(15, field('name', $.identifier)),
        _known_parameter_marker: ($) => prec.dynamic(15, field('name', alias($._macro_case_identifier, $.identifier))),
        _parameter_annotation_marker: ($) =>
          choice(
            prec.dynamic(-ANNOTATED_TYPE_PRECEDENCE, $.macro_specifier),
            prec.dynamic(1, alias($._macro_case_macro_specifier, $.macro_specifier)),
            alias($._known_parameter_marker, $.macro_specifier),
            alias($._known_parameter_initial, $.macro_specifier)
          ),
        _literal_parameter_attribute_name: ($) =>
          prec.dynamic(20, choice($.identifier, alias($._macro_case_identifier, $.identifier))),
        _known_post_type_name: ($) =>
          prec.dynamic(20, choice($.identifier, alias($._macro_case_identifier, $.identifier))),
        _visible_annotation_name: ($) => $.identifier,
        _visible_annotation_call: ($) =>
          seq(
            field('function', choice($._visible_annotation_name, $._literal_attribute_name)),
            field('arguments', alias($._header_token_arguments, $.argument_list))
          ),
        _known_parameter_call: ($) =>
          choice(
            leadingMacroCallRule($, 0, choice($._known_header_macro_name, $._literal_attribute_name)),
            $._visible_annotation_call
          ),
        _known_post_type_call: ($) =>
          prec.dynamic(
            20,
            seq(
              field('function', choice($._known_post_type_name, $._literal_parameter_attribute_name)),
              field(
                'arguments',
                alias(choice($._parameter_macro_argument_list, $._header_token_arguments), $.argument_list)
              )
            )
          ),
        _marked_parameter_specifiers: ($) => markedParameterSpecifiers($, true),
        _marked_parameter_abstract_specifiers: ($) => markedParameterSpecifiers($, false),
        _parameter_post_type_marker: ($) => {
          const marker = $._parameter_annotation_marker;
          const gap = repeat($._nonconditional_directive);
          const modifier = $._non_macro_declaration_modifiers;
          const tail = repeat(seq(gap, choice(marker, modifier)));
          return choice(
            seq(
              field('type', choice($._non_identifier_type_specifier, $._type_identifier)),
              alias($._macro_case_macro_specifier, $.macro_specifier)
            ),
            seq(field('type', $._type_identifier), gap, marker, tail),
            seq(field('type', $.type_specifier), gap, modifier, repeat(seq(gap, modifier)), gap, marker, tail)
          );
        },
        // A macro-cased marker after a built-in field type, as `__iomem` in `void __iomem *regs;`; a lowercase name there
        // is the declarator, so `int error DEPRECATED;` keeps its trailing annotation.
        _field_post_type_marker: ($) =>
          seq(
            field('type', choice($.primitive_type, $.sized_type_specifier)),
            alias($._macro_case_macro_specifier, $.macro_specifier)
          ),
        // A macro-cased field name after a built-in type, which lexes as a marker would, as `N` in `int N;`.
        _macro_case_field_declarator: ($) =>
          choice(
            alias($._macro_case_identifier, sym('field_identifier')),
            alias(sym('_macro_case_array_field_declarator'), $.array_declarator),
            alias(sym('_macro_case_attributed_field_declarator'), $.attributed_declarator)
          ),
        _macro_case_attributed_field_declarator: ($) =>
          seq(sym('_macro_case_field_declarator'), repeat1($.attribute_declaration)),
        _macro_case_array_field_declarator: ($) =>
          prec(
            1,
            seq(
              field('declarator', sym('_macro_case_field_declarator')),
              '[',
              field('size', optional(choice($.expression, '*'))),
              ']'
            )
          ),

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
              $._braced_declaration_specifiers,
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
            optional($._extension_prefix),
            repeat($._declaration_modifiers),
            field('type', $.type_specifier),
            repeat($._non_macro_declaration_modifiers)
          ),

        _statement_declaration_specifiers: ($) =>
          seq(
            optional($._extension_prefix),
            repeat($._statement_declaration_modifiers),
            choice(field('type', $.type_specifier), sym('_bare_post_type_markers')),
            repeat($._statement_declaration_modifiers)
          ),

        linkage_specification: ($) =>
          seq(
            'extern',
            field('value', choice($.string_literal, $.raw_string_literal)),
            field('body', choice($.function_definition, $.declaration, $.declaration_list))
          ),

        // `#ifdef __cplusplus` guards open and close the braces of `extern "C"` in separate conditionals. Each guard
        // holds only its brace line, so the items of other conditionals need no new lookahead.
        ...linkageGuards(() => alias(sym('_open_linkage_specification'), sym('linkage_specification')), 'open'),
        ...linkageGuards(() => sym('conditional_body_close'), 'close'),
        _open_linkage_specification: ($) =>
          seq('extern', field('value', $.string_literal), field('body', sym('conditional_body_open'))),

        // A token of its own, unlike `}`, does not close a name-role scope that its conditional did not open.
        conditional_body_close: () => /\}/,

        attribute_specifier: ($) =>
          seq(choice(...GNU_ATTRIBUTE_KEYWORDS), '(', alias(sym('_gnu_attribute_list'), $.argument_list), ')'),
        _gnu_attribute_list: ($) => macroAttributeArgumentList($.expression),

        _macro_attribute_specifier: ($) => macroAttributeRule($, 'leading'),

        _braced_leading_macro_attribute_specifier: ($) => macroAttributeRule($, 'braced-leading'),

        _post_type_macro_attribute_specifier: ($) => macroAttributeRule($, 'post-type'),

        _macro_attribute_suffix: ($) => macroAttributeRule($, 'continuation'),

        _post_type_macro_attribute_suffix: ($) => macroAttributeRule($, 'post-type-continuation'),

        _macro_attribute_parameter: ($) =>
          seq(
            sym('_parameter_declaration_specifiers'),
            field('declarator', $._declarator),
            repeat($.attribute_specifier)
          ),

        _macro_attribute_argument_list: ($) =>
          macroAttributeArgumentList(
            choice(
              prec.dynamic(MACRO_CALL_ARGUMENT_PRECEDENCE, $.call_expression),
              macroAttributeArgument($),
              alias(sym('_operator_argument'), $.preproc_arg),
              $.system_lib_string
            )
          ),
        // A list with a type ranks two below one without, once however many types it has, so a function declarator
        // reading of the same parentheses outranks a trailing annotation only with a type: `int *CC FOO(int)` declares a
        // function, while `char *buf __counted_by(len)` is annotated.
        _parameter_macro_argument_list: ($) =>
          choice(
            macroAttributeArgumentList(macroAttributeArgument($, false)),
            prec.dynamic(-2, macroAttributeArgumentList(macroAttributeArgument($, $.type_descriptor)))
          ),
        _braced_macro_attribute_argument_list: ($) =>
          macroAttributeArgumentList(
            choice(macroAttributeArgument($), alias(sym('_macro_attribute_parameter'), $.parameter_declaration))
          ),

        attribute: ($) =>
          seq(
            optional(seq(field('prefix', $.identifier), '::')),
            field('name', $.identifier),
            optional($.argument_list)
          ),

        attribute_declaration: ($) =>
          seq('[', '[', optional($.attribute), repeat(seq(',', optional($.attribute))), ']', ']'),

        ms_declspec_modifier: ($) => seq('__declspec', '(', repeat(seq($.identifier, optional($.argument_list))), ')'),

        ms_based_modifier: ($) => seq('__based', $.argument_list),

        ms_call_modifier: () => choice(...MS_CALL_MODIFIERS),

        ms_restrict_modifier: () => MS_POINTER_MODIFIERS.restrict,

        ms_unsigned_ptr_modifier: () => MS_POINTER_MODIFIERS.unsigned,

        ms_signed_ptr_modifier: () => MS_POINTER_MODIFIERS.signed,

        ms_unaligned_ptr_modifier: () => choice(...MS_POINTER_MODIFIERS.unaligned),

        ms_pointer_size_modifier: () => choice(...MS_POINTER_MODIFIERS.size),

        ms_pointer_modifier: ($) =>
          choice(
            $.ms_unaligned_ptr_modifier,
            $.ms_restrict_modifier,
            $.ms_unsigned_ptr_modifier,
            $.ms_signed_ptr_modifier,
            $.ms_pointer_size_modifier
          ),

        declaration_list: ($) => seq('{', repeat($._top_level_item), '}'),

        _declarator: ($) => field('declarator', choice($.attributed_declarator, $._unattributed_declarator)),

        _unattributed_declarator: ($) =>
          choice(
            alias(sym('_wrapped_name'), $.identifier),
            $.pointer_declarator,
            $.function_declarator,
            $.array_declarator,
            $.parenthesized_declarator,
            reserved('declarator', $.identifier),
            alias(VA_ARG_KEYWORDS, $.identifier)
          ),

        _declaration_declarator: ($) =>
          field(
            'declarator',
            declarationDeclaratorRule($, alias($._function_declaration_declarator, $.function_declarator))
          ),
        _macro_declaration_declarator: ($) => field('declarator', declarationDeclaratorRule($, $.function_declarator)),

        // A function declarator under pointers, as in `int *callback(int) ATTR(1)`, leaves the annotations after it to
        // the parameter, unless its name and parentheses read as a leading call marker (see `_parameter_pointer_declarator`).
        _parameter_declarator: ($) =>
          field(
            'declarator',
            choice(
              $.attributed_declarator,
              alias($._parameter_attributed_with_directive, $.attributed_declarator),
              alias($._parameter_pointer_with_directive, $.pointer_declarator),
              alias($._parameter_pointer_declarator, $.pointer_declarator),
              seq(
                alias($._parameter_function_declarator, $.function_declarator),
                optional(sym('_function_annotation_start'))
              ),
              alias($._parameter_function_with_directive, $.function_declarator),
              $.array_declarator,
              alias($._parameter_array_with_directive, $.array_declarator),
              $.parenthesized_declarator,
              alias($._parameter_parenthesized_declarator, $.parenthesized_declarator),
              $.identifier,
              alias(VA_ARG_KEYWORDS, $.identifier)
            )
          ),

        _parameter_attributed_with_directive: ($) => {
          const attribute = choice($.attribute_declaration, $.attribute_specifier);
          return seq(
            choice(
              seq(field('declarator', $._parameter_suffix_with_directive), repeat($._nonconditional_directive)),
              seq(
                field('declarator', $._parameter_suffix_plain),
                repeat($.attribute_specifier),
                repeat1($._nonconditional_directive)
              )
            ),
            attribute,
            repeat(seq(repeat($._nonconditional_directive), attribute))
          );
        },

        _parameter_suffix_plain: ($) =>
          field(
            'declarator',
            choice(
              $.identifier,
              alias(VA_ARG_KEYWORDS, $.identifier),
              $.parenthesized_declarator,
              $.array_declarator,
              $.function_declarator,
              alias($._parameter_function_declarator, $.function_declarator),
              alias($._parameter_plain_attributed_suffix, $.attributed_declarator)
            )
          ),
        _parameter_plain_attributed_suffix: ($) =>
          seq(field('declarator', $._parameter_suffix_plain), repeat1($.attribute_declaration)),
        _parameter_suffix_with_directive: ($) =>
          field(
            'declarator',
            choice(
              alias($._parameter_attributed_with_directive, $.attributed_declarator),
              alias($._parameter_parenthesized_declarator, $.parenthesized_declarator),
              alias($._parameter_array_with_directive, $.array_declarator),
              alias($._parameter_function_with_directive, $.function_declarator)
            )
          ),
        _parameter_declarator_with_directive: ($) =>
          field(
            'declarator',
            choice($._parameter_suffix_with_directive, alias($._parameter_pointer_with_directive, $.pointer_declarator))
          ),
        _parameter_function_with_directive: ($) =>
          prec.right(
            2,
            seq(
              choice(
                seq(field('declarator', $._parameter_suffix_plain), repeat1($._nonconditional_directive)),
                seq(field('declarator', $._parameter_suffix_with_directive), repeat($._nonconditional_directive))
              ),
              field('parameters', $.parameter_list),
              optional($.gnu_asm_expression),
              repeat($.attribute_specifier)
            )
          ),

        _parameter_array_with_directive: ($) =>
          prec.dynamic(
            3,
            seq(
              choice(
                seq(field('declarator', $._parameter_suffix_plain), repeat1($._nonconditional_directive)),
                seq(
                  field(
                    'declarator',
                    choice(
                      alias($._parameter_attributed_with_directive, $.attributed_declarator),
                      alias($._parameter_parenthesized_declarator, $.parenthesized_declarator),
                      alias($._parameter_array_with_directive, $.array_declarator),
                      alias($._parameter_function_with_directive, $.function_declarator)
                    )
                  ),
                  repeat($._nonconditional_directive)
                )
              ),
              $._array_bounds
            )
          ),

        _parameter_parenthesized_declarator: ($) =>
          prec.dynamic(
            3,
            choice(
              seq(
                '(',
                optional($.ms_call_modifier),
                repeat1($._nonconditional_directive),
                field('declarator', $._parameter_declarator),
                repeat($._nonconditional_directive),
                ')'
              ),
              seq(
                '(',
                optional($.ms_call_modifier),
                field('declarator', $._parameter_declarator),
                repeat1($._nonconditional_directive),
                ')'
              ),
              seq('(', field('declarator', $._parameter_declarator_with_directive), ')'),
              seq('(', field('declarator', alias($._parameter_pointer_declarator, $.pointer_declarator)), ')')
            )
          ),
        _parameter_pointer_with_directive: ($) =>
          seq(
            $._pointer_head,
            optional($._parameter_pointer_groups),
            choice(
              seq(
                repeat1(
                  seq(
                    $._nonconditional_directive,
                    repeat(choice(pointerQualifier($), $._conditional_macro_specifier, $._parameter_pointer_group))
                  )
                ),
                field('declarator', $._parameter_declarator)
              ),
              field('declarator', $._parameter_declarator_with_directive)
            )
          ),
        _parameter_pointer_group: () => alias(sym('_parameter_modifier_group'), sym('preproc_parameter_group')),
        _parameter_pointer_groups: ($) =>
          seq(
            choice($._conditional_macro_specifier, $._parameter_pointer_group),
            repeat(choice(pointerQualifier($), $._conditional_macro_specifier, $._parameter_pointer_group))
          ),

        // After a first leading marker, a macro-cased name lexes as `_macro_case_identifier`, since the marker may also
        // be the declarator and the name a trailing annotation, so later markers and the pointee may be named by it too,
        // as `FOO` in `int *CC FOO[3]`. It is not valid right after `*`, where it would take the operand of an
        // expression reading such as `foo(width * HEIGHT)`.
        _parameter_pointer_declarator: ($) =>
          prec.right(
            seq(
              $._pointer_head,
              optional($._parameter_pointer_groups),
              repeat(sym('_nonconditional_directive')),
              choice(
                field('declarator', $._parameter_declarator),
                seq(
                  $._parameter_pointer_macros,
                  field('declarator', choice($._parameter_declarator, $._macro_case_parameter_declarator))
                )
              )
            )
          ),
        _parameter_pointer_macros: ($) =>
          seq(
            choice($.macro_specifier, alias($._leading_macro_call_expression, $.call_expression)),
            repeat(
              choice(
                pointerQualifier($),
                $._conditional_macro_specifier,
                $._parameter_pointer_group,
                $.macro_specifier,
                alias($._macro_case_macro_specifier, $.macro_specifier),
                alias($._later_macro_call_expression, $.call_expression)
              )
            )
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
          field(
            'declarator',
            choice(
              alias($._macro_case_attributed_declarator, $.attributed_declarator),
              $._macro_case_unattributed_declarator
            )
          ),

        _macro_case_unattributed_declarator: ($) =>
          field(
            'declarator',
            choice(
              alias($._macro_case_identifier, $.identifier),
              alias($._macro_case_array_declarator, $.array_declarator),
              alias($._macro_case_function_declarator, $.function_declarator)
            )
          ),

        _macro_case_attributed_declarator: ($) =>
          seq(
            field('declarator', $._macro_case_unattributed_declarator),
            repeat1(
              choice(
                $.attribute_declaration,
                seq(repeat1($._nonconditional_directive), choice($.attribute_declaration, $.attribute_specifier))
              )
            )
          ),

        _macro_case_array_declarator: ($) =>
          prec(
            1,
            seq(
              field('declarator', $._macro_case_parameter_declarator),
              repeat($._nonconditional_directive),
              $._array_bounds
            )
          ),

        _macro_case_function_declarator: ($) =>
          prec.right(
            2,
            seq(
              field('declarator', $._macro_case_parameter_declarator),
              repeat($._nonconditional_directive),
              field('parameters', $.parameter_list),
              optional($.gnu_asm_expression),
              repeat($.attribute_specifier)
            )
          ),

        _parameter_wrapper: ($) => field('name', alias(sym('_parameter_wrapper_name'), $.identifier)),
        _wrapped_parameter_pointer: ($) =>
          pointerDeclaratorRule($, alias(sym('_wrapped_parameter_declarator'), $.function_declarator)),
        _wrapped_parameter_declarator: ($) =>
          seq(
            field('declarator', $.identifier),
            alias(sym('_parameter_wrapper'), $.macro_specifier),
            '(',
            field('parameters', $.parameter_list),
            ')'
          ),

        _braced_macro_declarator: ($) =>
          field('declarator', alias(sym('_braced_macro_function_declarator'), $.function_declarator)),
        _braced_macro_function_declarator: ($) =>
          seq(
            field('declarator', $.identifier),
            field('parameters', alias(sym('_braced_macro_attribute_argument_list'), $.parameter_list)),
            optional(prec.dynamic(PREC.PAREN_DECLARATOR - 3, sym('_gnu_declarator_suffix')))
          ),

        _field_declarator: ($) =>
          choice(alias($.attributed_field_declarator, $.attributed_declarator), $._unattributed_field_declarator),

        _unattributed_field_declarator: ($) =>
          choice(
            alias($.pointer_field_declarator, $.pointer_declarator),
            alias($.function_field_declarator, $.function_declarator),
            alias($.array_field_declarator, $.array_declarator),
            alias($.parenthesized_field_declarator, $.parenthesized_declarator),
            $._field_identifier
          ),

        _type_declarator: ($) =>
          field(
            'declarator',
            choice(alias($.attributed_type_declarator, $.attributed_declarator), $._unattributed_type_declarator)
          ),

        _unattributed_type_declarator: ($) =>
          choice(
            alias($.pointer_type_declarator, $.pointer_declarator),
            alias($.function_type_declarator, $.function_declarator),
            $._direct_type_declarator
          ),

        _typedef_name_call: ($) =>
          prec.dynamic(
            PREC.PAREN_DECLARATOR - 1,
            seq(
              field('function', $.identifier),
              field('arguments', alias($._macro_attribute_argument_list, $.argument_list))
            )
          ),
        _type_suffix_operand: ($) =>
          choice(
            alias($._typedef_name_call, $.call_expression),
            alias($.attributed_type_declarator, $.attributed_declarator),
            $._direct_type_declarator
          ),

        _direct_type_declarator: ($) =>
          choice(
            alias($.array_type_declarator, $.array_declarator),
            alias($.parenthesized_type_declarator, $.parenthesized_declarator),
            alias(choice(reserved('declarator', $.identifier), VA_ARG_KEYWORDS), sym('type_identifier')),
            alias('thread_local', sym('type_identifier')),
            alias($._primitive_alias, sym('type_identifier')),
            alias($._extended_type_keyword, sym('type_identifier'))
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
          prec.dynamic(
            PREC.PAREN_DECLARATOR,
            choice(
              parenthesizedDeclaratorRule($, $._type_declarator),
              seq('(', repeat1($.macro_specifier), $._type_declarator, ')')
            )
          ),
        abstract_parenthesized_declarator: ($) =>
          prec.dynamic(PREC.PAREN_DECLARATOR, prec(1, parenthesizedDeclaratorRule($, $._abstract_declarator, true))),

        attributed_declarator: ($) =>
          seq(field('declarator', $._unattributed_declarator), repeat1($.attribute_declaration)),
        _gnu_attributed_declarator: ($) =>
          prec.dynamic(
            -1,
            prec.right(
              choice(
                seq(field('declarator', $._declarator), sym('_gnu_declarator_suffix')),
                seq(field('declarator', $.array_declarator), repeat1($.macro_specifier)),
                seq(field('declarator', $._declarator), repeat1(sym('_trailing_annotation'))),
                seq(
                  field('declarator', choice($.array_declarator, $.parenthesized_declarator, $.attributed_declarator)),
                  sym('_structural_gnu_suffix')
                )
              )
            )
          ),
        // An annotation after the declared name, such as `__read_mostly` in `static int x __read_mostly = 1;`.
        _trailing_annotation: ($) =>
          prec.dynamic(
            TRAILING_ANNOTATION_PRECEDENCE,
            seq(
              sym('_trailing_annotation_start'),
              choice(alias($._pointer_marker, $.macro_specifier), alias($._object_annotation_call, $.call_expression))
            )
          ),
        _gnu_declarator_suffix: () =>
          prec.right(
            1,
            seq(optional(seq(sym('_gnu_suffix_start'), sym('_gnu_suffix_markers'))), sym('_gnu_suffix_body'))
          ),
        _function_gnu_suffix: ($) =>
          seq(
            guardedAnnotationCall($),
            repeat(choice(guardedAnnotationCall($), $.macro_specifier)),
            sym('_gnu_suffix_body')
          ),
        _structural_gnu_suffix: () =>
          seq(sym('_structural_gnu_suffix_start'), sym('_gnu_suffix_markers'), sym('_gnu_suffix_body')),
        _gnu_suffix_markers: ($) =>
          repeat1(choice(alias(sym('_object_annotation_call'), $.call_expression), $.macro_specifier)),
        _gnu_suffix_body: ($) => {
          const gnu = choice($.attribute_specifier, $.gnu_asm_expression);
          return prec.right(
            1,
            seq(
              gnu,
              repeat(choice(gnu, $.attribute_declaration, guardedAnnotationCall($), prec.dynamic(2, $.macro_specifier)))
            )
          );
        },
        _object_annotation_call: ($) => prec(PREC.CALL, seq(field('function', $.identifier), annotationArguments($))),
        _specifier_annotation_call: ($) => seq(field('name', $.identifier), annotationArguments($)),
        _annotation_pp_arguments: ($) =>
          seq(
            '(',
            choice($.field_designator, seq($.identifier, choice(';', '##', '\\'))),
            repeat('{'),
            optional(alias(sym('_raw_macro_type_tail'), $.preproc_arg)),
            ')'
          ),
        attributed_field_declarator: ($) =>
          seq(field('declarator', $._unattributed_field_declarator), repeat1($.attribute_declaration)),
        attributed_type_declarator: ($) =>
          seq(field('declarator', $._unattributed_type_declarator), repeat1($.attribute_declaration)),

        // Every pointer declarator starts with this rule, so that the states of the star and its qualifiers exist once.
        _pointer_head: ($) =>
          seq(
            choice(
              seq(optional($.ms_based_modifier), optional(prec.dynamic(2, $.ms_call_modifier)), '*'),
              sym('_marked_star')
            ),
            repeat(pointerQualifier($))
          ),
        _pointer_macros: ($) =>
          seq(
            choice($.macro_specifier, $._conditional_macro_specifier),
            repeat(choice(pointerQualifier($), $.macro_specifier, $._conditional_macro_specifier))
          ),
        _abstract_pointer_annotations: ($) =>
          seq(
            choice($._nonconditional_directive, sym('_abstract_pointer_annotation_group')),
            repeat(choice(pointerQualifier($), $._nonconditional_directive, sym('_abstract_pointer_annotation_group')))
          ),
        pointer_declarator: ($) => pointerDeclaratorRule($, $._declarator),
        pointer_field_declarator: ($) => prec.dynamic(1, pointerDeclaratorRule($, $._field_declarator)),
        pointer_type_declarator: ($) => prec.dynamic(3, pointerDeclaratorRule($, $._type_declarator)),
        abstract_pointer_declarator: ($) => abstractPointerDeclaratorRule($, $._abstract_declarator),
        _macro_pointer_chain: ($) =>
          abstractPointerDeclaratorRule($, alias(sym('_macro_pointer_chain'), $.abstract_pointer_declarator)),

        function_declarator: ($) => functionDeclarator($, $.parameter_list),
        _shared_signature_declarator: ($) =>
          functionDeclarator($, alias(sym('_shared_signature_parameters'), $.parameter_list), true),

        _function_declaration_declarator: ($) =>
          choice(functionDeclarationDeclaratorRule($), annotatedFunctionDeclarationRule($)),
        _initialized_function_declarator: ($) => functionDeclarationDeclaratorRule($),
        // `BOOL (WINAPI *f)(HWND) = 0, (*g)(HWND);` declares `f` and `g`, because no call can be assigned.
        _initialized_function_pointer: ($) =>
          prec.dynamic(
            -5 * PREC.PAREN_DECLARATOR,
            seq(
              field('declarator', alias(sym('_suffix_pointer_group'), $.parenthesized_declarator)),
              field('parameters', $.parameter_list)
            )
          ),
        _suffix_pointer_group: ($) =>
          seq('(', optional($.ms_call_modifier), field('declarator', $.pointer_declarator), ')'),

        // Markers of the pointed-to type and the star, such as `__user *` in `char __user *p`.
        _marked_star: ($) =>
          seq(
            repeat1(
              seq(sym('_marked_pointer_start'), alias($._pointer_marker, $.macro_specifier), repeat($.type_qualifier))
            ),
            optional(prec.dynamic(2, $.ms_call_modifier)),
            '*'
          ),
        // Only the marker can follow `_marked_pointer_start`, so it is an ordinary identifier.
        _pointer_marker: ($) => field('name', $.identifier),

        _marked_callback_name: ($) =>
          seq('(', choice($.macro_specifier, $._specifier_annotation), field('declarator', $.identifier), ')'),

        // Reduce `(*callback)(int)` here so the parameter keeps its trailing marker. The general function_declarator
        // can shift that marker into the function's annotation list.
        _parameter_function_declarator: ($) =>
          prec.right(
            2,
            seq(
              field(
                'declarator',
                choice(
                  $._declarator,
                  alias($._parameter_parenthesized_declarator, $.parenthesized_declarator),
                  alias($._marked_callback_name, $.parenthesized_declarator)
                )
              ),
              repeat($._nonconditional_directive),
              field('parameters', $.parameter_list),
              optional($.gnu_asm_expression),
              repeat($.attribute_specifier)
            )
          ),

        function_field_declarator: ($) =>
          prec(1, seq(field('declarator', $._field_declarator), field('parameters', $.parameter_list))),
        function_type_declarator: ($) =>
          seq(
            choice(field('declarator', $._type_suffix_operand), $._macro_typedef_name),
            field('parameters', $.parameter_list)
          ),
        // A rule of its own keeps the macro out of the names of types: `NAME(output) first;` below does not declare
        // `output` with the type `NAME`.
        _macro_typedef_name: () => field('declarator', alias(sym('_wrapped_name'), sym('type_identifier'))),
        abstract_function_declarator: ($) =>
          prec(
            1,
            choice(
              seq(
                field('declarator', $.abstract_parenthesized_declarator),
                repeat($._nonconditional_directive),
                field('parameters', $.parameter_list)
              ),
              prec.dynamic(PREC.PAREN_DECLARATOR - 1, field('parameters', $.parameter_list))
            )
          ),

        _old_style_function_declarator: ($) =>
          seq(
            field('declarator', $._declarator),
            field('parameters', alias($._old_style_parameter_list, $.parameter_list))
          ),

        _array_bounds: ($) =>
          seq(
            '[',
            repeat(choice($.type_qualifier, 'static', $._nonconditional_directive)),
            optional(seq(field('size', choice($.expression, '*')), repeat($._nonconditional_directive))),
            ']'
          ),
        array_declarator: ($) => prec(1, seq(field('declarator', $._declarator), $._array_bounds)),
        array_field_declarator: ($) => prec(1, seq(field('declarator', $._field_declarator), $._array_bounds)),
        array_type_declarator: ($) => seq(field('declarator', $._type_suffix_operand), $._array_bounds),
        abstract_array_declarator: ($) =>
          prec(1, seq(field('declarator', optional($._abstract_declarator)), $._array_bounds)),

        init_declarator: () => initDeclaratorRule(sym('_value_initializer_name')),
        _value_initializer_name: ($) =>
          field(
            'declarator',
            choice(
              alias($._initialized_declarator, $._declarator),
              alias($._initialized_function_declarator, $.function_declarator),
              alias(sym('_initialized_function_pointer'), $.function_declarator),
              alias(sym('_gnu_attributed_declarator'), $.attributed_declarator)
            )
          ),

        _guarded_init_declarator: ($) =>
          initDeclaratorRule(field('declarator', alias(sym('_guarded_initialized_declarator'), $._declarator))),
        _guarded_initialized_declarator: ($) => field('declarator', $._declaration_declarator),

        _braced_macro_init_declarator: ($) =>
          initDeclaratorRule(field('declarator', alias(sym('_braced_macro_declarator'), $._declarator))),

        _initialized_declarator: ($) =>
          field(
            'declarator',
            choice(
              $._declarator,
              alias($._initialized_parenthesized_declarator, $.parenthesized_declarator),
              alias($._initialized_pointer_declarator, $.pointer_declarator)
            )
          ),

        _initialized_parenthesized_declarator: ($) =>
          parenthesizedDeclaratorRule($, alias($._initialized_parenthesized_content, $._declarator)),

        _initialized_parenthesized_content: ($) =>
          field(
            'declarator',
            choice(
              alias($._initialized_pointer_declarator, $.pointer_declarator),
              alias($._initialized_parenthesized_declarator, $.parenthesized_declarator)
            )
          ),

        _initialized_pointer_declarator: ($) =>
          pointerDeclaratorRule($, alias($._initialized_declarator, $._declarator)),

        compound_statement: ($) => seq('{', repeat($._block_item), '}'),
        _marked_function_body: ($) => {
          const marker = alias($._standalone_header_marker, $.macro_specifier);
          return seq(sym('_line_marker_block_start'), '{', marker, $.expression_statement, marker, '}');
        },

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

        type_qualifier: ($) => choice(...TYPE_QUALIFIER_KEYWORDS, $.alignas_qualifier),

        alignas_qualifier: ($) => seq(choice('alignas', '_Alignas'), '(', choice($.expression, $.type_descriptor), ')'),

        type_specifier: ($) => typeSpecifier($, $.sized_type_specifier),

        _non_identifier_type_specifier: ($) => choice(...unsizedTypes(), $.sized_type_specifier),

        typeof_specifier: ($) =>
          seq(choice(...TYPEOF_KEYWORDS), '(', choice($.type_descriptor, $.expression, $.comma_expression), ')'),
        atomic_type_specifier: ($) => seq('_Atomic', '(', field('type', $.type_descriptor), ')'),

        bit_int_specifier: ($) => seq('_BitInt', '(', $.expression, ')'),

        sized_type_specifier: ($) =>
          choice(
            $._sizing_run,
            $._typed_sizing_run,
            seq($._sizing_run, repeat($._sized_type_gap_item), field('type', $._sized_type_identifier))
          ),
        // Only size words alone can have a type name after them, as `state` in `F(unsigned int state)` is not a type. A run is
        // a repetition and not a left-recursive rule, because the runtime balances only the nodes of repetitions, and a walk
        // over a deep chain of hidden nodes takes quadratic time.
        _sizing_run: ($) => {
          const word = choice(...SIZED_TYPE_MODIFIERS);
          return seq(word, repeat($._more_sizing));
        },
        _more_sizing: ($) => seq(repeat($._sized_type_gap_item), choice(...SIZED_TYPE_MODIFIERS)),
        _typed_sizing_run: ($) => {
          const word = choice(...SIZED_TYPE_MODIFIERS);
          const type = field('type', choice($.primitive_type, $.bit_int_specifier));
          return choice(
            seq(type, repeat1($._more_sizing)),
            seq(field('type', $._sized_type_identifier), word, repeat($._more_sizing)),
            seq($._sizing_run, repeat($._sized_type_gap_item), type, repeat($._more_sizing))
          );
        },

        // Stay three points below a post-type marker so unsigned long API leaves API outside the type.
        _sized_type_identifier: ($) =>
          prec.dynamic(-5, alias(choice(reserved('typeName', $.identifier), VA_ARG_KEYWORDS), sym('type_identifier'))),

        _declarator_keyword: () => token(choice(...coreTypeKeywords)),
        _extended_type_keyword: () => token(choice(...extendedTypeKeywords)),
        primitive_type: ($) => choice($._declarator_keyword, $._extended_type_keyword, $._primitive_alias),
        _primitive_alias: () =>
          token(
            choice(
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
              ...[8, 16, 32].map((n) => `char${n}_t`)
            )
          ),

        _enum_start: ($) =>
          seq('enum', repeat(choice($.attribute_specifier, $.attribute_declaration, $._specifier_annotation))),
        enum_specifier: ($) =>
          seq(
            $._enum_start,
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

        _enum_colon: ($) => seq(':', repeat($.type_qualifier)),
        _enum_underlying_type: ($) =>
          prec.right(
            seq(
              $._enum_colon,
              field(
                'underlying_type',
                choice($.primitive_type, $.sized_type_specifier, $.typeof_specifier, $._type_identifier)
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
                ...conditionalForms('enumerator_list'),
                seq(choice($.preproc_call, $.preproc_include), ','),
                $.preproc_def,
                $.preproc_function_def,
                $.preproc_include,
                prec(1, $.preproc_call)
              )
            ),
            optional(
              seq(
                choice($.enumerator, ...conditionalForms('enumerator_list_no_comma')),
                optional($._enumerator_directives)
              )
            ),
            '}'
          ),

        _anonymous_struct: ($) => seq('struct', field('body', $.field_declaration_list)),
        struct_specifier: ($) => aggregateSpecifier($, 'struct', sym('_anonymous_struct')),

        _conditional_base: ($) =>
          seq(
            preprocessor('ifdef'),
            field('name', $.identifier),
            ':',
            commaSep1(seq($.identifier, $._type_identifier)),
            preprocessor('endif')
          ),

        _conditional_struct_body: ($) =>
          seq(
            preprocessor('ifdef'),
            field('name', $.identifier),
            field('body', $.field_declaration_list),
            preprocessor('endif')
          ),

        _anonymous_union: ($) => seq('union', field('body', $.field_declaration_list)),
        union_specifier: ($) => aggregateSpecifier($, 'union', sym('_anonymous_union')),

        field_declaration_list: ($) => seq('{', repeat($._field_declaration_list_item), '}'),

        _field_declaration_list_item: ($) =>
          choice(
            $.field_declaration,
            alias($._member_macro, $.field_declaration),
            prec.dynamic(-1, $.macro_specifier),
            $.preproc_def,
            $.preproc_function_def,
            $.preproc_call,
            $.preproc_include,
            ...conditionalForms('field_declaration_list')
          ),

        // Members that a macro declares, as in `DECLARE_BITMAP(map, 8);`.
        _member_macro: ($) =>
          seq(sym('_member_macro_start'), $._member_macro_declarator, choice(';', sym('_macro_line_end'))),
        _member_macro_declarator: ($) =>
          field(
            'declarator',
            choice(alias($._member_macro_call, $.call_expression), alias($._member_macro_array, $.array_declarator))
          ),
        _member_macro_array: ($) => seq($._member_macro_declarator, $._array_bounds),
        _member_macro_call: ($) =>
          seq(
            field('function', $.identifier),
            field(
              'arguments',
              choice(
                // Outranks the token list, whose keywords add to its precedence, as `struct` in `LINKS(struct node *, next);`.
                prec.dynamic(200, alias($._macro_attribute_argument_list, $.argument_list)),
                alias($._header_token_arguments, $.argument_list)
              )
            )
          ),

        field_declaration: ($) =>
          seq(
            choice(
              seq(
                $._field_declaration_specifiers,
                optional(
                  seq($._field_declaration_declarator, optional(alias($._object_annotation_call, $.call_expression)))
                )
              ),
              seq(
                repeat($._declaration_modifiers),
                sym('_field_post_type_marker'),
                repeat($._non_macro_declaration_modifiers),
                $._field_declaration_declarator
              ),
              seq(
                repeat($._declaration_modifiers),
                field('type', choice($.primitive_type, $.sized_type_specifier)),
                repeat($._non_macro_declaration_modifiers),
                field('declarator', sym('_macro_case_field_declarator')),
                optional($.bitfield_clause),
                optional(seq(',', $._field_declaration_declarator))
              )
            ),
            // Ranks below a leading marker, so `int UNUSED x;` names `x`.
            repeat(prec.dynamic(-3, $.macro_specifier)),
            optional($.attribute_specifier),
            ';'
          ),
        _field_declaration_declarator: ($) =>
          commaSep1(
            choice(seq(field('declarator', $._field_declarator), optional($.bitfield_clause)), $.bitfield_clause)
          ),

        bitfield_clause: ($) => seq(':', $.expression),

        _enumerator_macro: ($) => seq(alias($._enumerator_macro_call, $.call_expression), optional(',')),

        _enumerator_macro_call: ($) =>
          seq(
            field('function', $.identifier),
            field('arguments', alias($._macro_attribute_argument_list, $.argument_list))
          ),

        enumerator: ($) =>
          seq(
            field('name', $.identifier),
            repeat(choice($.attribute_declaration, $.attribute_specifier)),
            // An included file can hold the first operands of the value, as in Linux's lockdep_internals.h.
            optional(seq('=', optional($.preproc_include), field('value', guardedValue($))))
          ),

        variadic_parameter: () => '...',

        ...conditionalParameters({
          item: seq(
            repeat(sym('_nonconditional_directive')),
            choice(sym('parameter_declaration'), sym('variadic_parameter'))
          ),
          separator: seq(repeat(sym('_nonconditional_directive')), ','),
          open: sym('_parameter_if'),
          elif: seq(repeat(sym('_nonconditional_directive')), sym('_parameter_elif')),
          else: seq(repeat(sym('_nonconditional_directive')), preprocessor('else')),
          close: seq(repeat(sym('_nonconditional_directive')), preprocessor('endif')),
          allowEmpty: true,
          branchName: 'preproc_parameter_group',
          conflictOwner: 'parameter_list',
        }),
        _nonconditional_directive: ($) =>
          choice($.preproc_call, $.preproc_include, $.preproc_def, $.preproc_function_def),
        _known_parameter_group_call: ($) =>
          seq(
            field('function', choice($._known_header_macro_name, $._literal_attribute_name)),
            field('arguments', alias($._header_token_arguments, $.argument_list))
          ),
        _parameter_modifier_group: ($) => {
          const contents = repeat(
            choice(
              $._non_macro_declaration_modifiers,
              alias($._known_parameter_initial, $.macro_specifier),
              prec.dynamic(
                -20,
                alias(choice($._known_parameter_call, $._known_parameter_group_call), $.call_expression)
              ),
              $._nonconditional_directive,
              alias(sym('_parameter_modifier_group'), sym('preproc_parameter_group'))
            )
          );
          return seq(
            $._parameter_if,
            contents,
            repeat(seq($._parameter_elif, contents)),
            optional(seq(preprocessor('else'), contents)),
            preprocessor('endif')
          );
        },
        _parameter_if: ($) =>
          choice(
            seq(preprocessor('if'), $._preproc_expression, alias(token(/\r\n?|\n\r?/), '\n')),
            seq(choice(preprocessor('ifdef'), preprocessor('ifndef')), $.identifier)
          ),
        _parameter_elif: ($) =>
          choice(
            seq(preprocessor('elif'), $._preproc_expression, alias(token(/\r\n?|\n\r?/), '\n')),
            seq(choice(preprocessor('elifdef'), preprocessor('elifndef')), $.identifier)
          ),
        parameter_list: ($) => parameterList($),
        _shared_signature_parameters: ($) => parameterList($),
        _old_style_parameter_list: ($) => oldStyleParameters($),
        _shared_old_style_parameters: ($) => oldStyleParameters($),

        parameter_declaration: ($) => {
          const gap = repeat(sym('_nonconditional_directive'));
          return choice(
            seq(
              choice(sym('_parameter_declaration_specifiers'), $._marked_parameter_specifiers),
              gap,
              field('declarator', choice($._parameter_declarator, $._macro_case_parameter_declarator)),
              repeat(
                seq(
                  gap,
                  choice(
                    $.attribute_specifier,
                    alias(sym('_parameter_modifier_group'), sym('preproc_parameter_group')),
                    alias($._trailing_macro_specifier, $.macro_specifier),
                    alias($._known_parameter_marker, $.macro_specifier),
                    alias($._known_parameter_initial, $.macro_specifier),
                    alias($._trailing_macro_call_expression, $.call_expression),
                    alias($._known_post_type_call, $.call_expression)
                  )
                )
              )
            ),
            seq(
              choice(
                sym('_parameter_declaration_specifiers'),
                prec.dynamic(-8, $._marked_parameter_abstract_specifiers)
              ),
              gap,
              optional(field('declarator', $._abstract_declarator)),
              repeat(choice(seq($.attribute_specifier, gap), $._abstract_annotation_group)),
              gap
            )
          );
        },
        _abstract_annotation_tail: ($) =>
          prec.right(
            seq(
              choice(
                $.type_qualifier,
                $.attribute_specifier,
                $.attribute_declaration,
                alias($._known_post_type_call, $.call_expression),
                alias($._known_parameter_initial, $.macro_specifier),
                alias($._known_parameter_marker, $.macro_specifier)
              ),
              repeat($._nonconditional_directive)
            )
          ),
        _abstract_pointer_annotation_group: ($) =>
          prec.right(
            seq(
              alias(sym('_parameter_modifier_group'), sym('preproc_parameter_group')),
              repeat($._nonconditional_directive),
              repeat($._abstract_annotation_tail)
            )
          ),
        _abstract_annotation_group: ($) =>
          prec.right(
            seq(
              alias(sym('_parameter_modifier_group'), sym('preproc_parameter_group')),
              repeat($._nonconditional_directive),
              repeat($._abstract_annotation_tail)
            )
          ),
        attributed_statement: ($) =>
          seq(repeat1($.attribute_declaration), alias($._attributed_body_statement, $.statement)),

        _attributed_body_statement: ($) => $._unattributed_non_case_statement,

        statement: ($) => choice($.case_statement, alias($._non_case_statement, $.statement)),

        _non_case_statement: ($) => choice($.attributed_statement, $._unattributed_non_case_statement),

        _unattributed_non_case_statement: ($) => choice($.labeled_statement, $._unlabeled_non_case_statement),

        _unlabeled_non_case_statement: ($) =>
          choice(
            ...unlabeledStatements($),
            alias($._macro_line_statement, $.expression_statement),
            $.macro_block_statement,
            alias($._named_macro_block_statement, $.macro_block_statement)
          ),

        // A statement in a file-scope conditional, where a macro followed by a body defines a function, as in
        // `SYSCALL_DEFINE2(...) { ... }`, rather than iterating.
        _header_statement: ($) =>
          choice(
            $.case_statement,
            alias($._file_attributed_statement, $.attributed_statement),
            $.labeled_statement,
            $.macro_block_statement,
            ...unlabeledStatements($, false)
          ),
        // File scope admits only an attribute declaration (`[[...]];`) as an attributed statement, so
        // `[[deprecated]] DEF(f) { ... }` stays a macro-generated function definition.
        _file_attributed_statement: ($) =>
          seq(repeat1($.attribute_declaration), alias($._attributed_empty_statement, $.expression_statement)),
        _attributed_empty_statement: () => ';',

        _top_level_statement: ($) =>
          choice(
            $.case_statement,
            alias($._file_attributed_statement, $.attributed_statement),
            $.labeled_statement,
            $.macro_block_statement,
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

        labeled_statement: ($) => labeledStatement($.statement, 'statement'),

        // This is missing binary expressions, others were kept so that macro code can be parsed better and code examples
        _top_level_expression_statement: ($) => seq(optional($._expression_not_binary), ';'),

        expression_statement: ($) =>
          seq(optional(seq(choice($.expression, $.comma_expression), optional($._empty_directives))), ';'),
        _macro_line_statement: ($) =>
          prec.dynamic(MACRO_LINE_PRECEDENCE, seq(choice($.identifier, $.call_expression), sym('_macro_line_end'))),

        if_statement: ($) =>
          prec.right(
            seq(
              'if',
              field('condition', $.parenthesized_expression),
              guardedArm($, (body) => field('consequence', body)),
              repeat(field('alternative', choice(...conditionalForms('if_alternative')))),
              optional(field('alternative', $.else_clause))
            )
          ),

        defer_statement: ($) => seq('_Defer', field('body', $._single_statement)),

        else_clause: ($) =>
          seq(
            'else',
            guardedArm($, (body) => body)
          ),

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
            $.for_statement,
            alias($._macro_line_statement, $.expression_statement),
            $.macro_block_statement,
            alias($._named_macro_block_statement, $.macro_block_statement)
          ),

        _single_case_statement: ($) => prec.dynamic(1, prec.right(seq($._case_label, optional($._single_case_body)))),
        _single_case_body: ($) => prec.dynamic(1, seq(repeat($._declaration_directive), conditionalStatement($))),
        _single_labeled_statement: ($) => seq(field('label', $._statement_identifier), ':', $._single_case_body),
        _single_attributed_statement: ($) =>
          seq(
            repeat1($.attribute_declaration),
            choice($.compound_statement, alias($._single_attributed_body_statement, $.statement))
          ),

        _single_attributed_body_statement: ($) => $._single_unattributed_non_case_statement,

        _case_label: ($) =>
          seq(
            repeat($.attribute_declaration),
            choice(
              seq('case', field('value', $.expression), optional(seq('...', field('end_value', $.expression)))),
              prec.dynamic(2, 'default')
            ),
            ':'
          ),

        case_statement: ($) =>
          seq($._case_label, repeat($._case_statement_item), optional(alias($._case_label_tail, $.statement))),

        _case_statement_item: ($) =>
          prec.dynamic(1, choice(alias($._case_body_statement, $.statement), blockDeclaration())),

        _case_body_statement: ($) =>
          choice(
            alias($._case_body_unattributed_statement, $.statement),
            alias($._case_body_attributed_statement, $.attributed_statement)
          ),
        _case_body_unattributed_statement: ($) =>
          choice($._unlabeled_non_case_statement, alias($._case_body_labeled_statement, $.labeled_statement)),
        _case_body_labeled_statement: ($) =>
          labeledStatement(alias($._case_body_statement, $.statement), 'single_case'),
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

        // Iteration and scope macros. No declaration or expression reading competes with a braced body, as in
        // `list_for_each_entry(pos, head, member) { ... }`; the scanner tells where an unbraced body starts.
        macro_block_statement: ($) =>
          seq(
            field('macro', $.call_expression),
            choice(
              field('body', $.compound_statement),
              prec.dynamic(MACRO_LINE_PRECEDENCE, seq(sym('_macro_body_start'), field('body', $._single_statement)))
            )
          ),
        _named_macro_block_statement: ($) => seq(field('macro', $.identifier), field('body', $.compound_statement)),

        while_statement: ($) =>
          seq('while', field('condition', $.parenthesized_expression), field('body', $._single_statement)),

        do_statement: ($) =>
          seq(
            'do',
            field('body', conditionalStatement($)),
            choice(
              seq('while', field('condition', $.parenthesized_expression)),
              // A macro such as `while_each_thread(g, t)` can supply `while` and the condition.
              field('macro', alias($._object_annotation_call, $.call_expression))
            ),
            ';'
          ),

        for_statement: ($) => seq('for', sym('_role_for_header'), field('body', $._single_statement)),
        _role_for_header: ($) => seq('(', $._for_statement_body, ')'),
        _for_statement_body: ($) =>
          seq(
            choice(
              field('initializer', alias($._statement_declaration, $.declaration)),
              field('initializer', alias($._for_empty_declaration, $.declaration)),
              seq(field('initializer', optional(choice($.expression, $.comma_expression))), ';')
            ),
            optional(
              seq(field('condition', choice(guardedValue($), $.comma_expression)), optional($._empty_directives))
            ),
            ';',
            field('update', optional(choice($.expression, $.comma_expression)))
          ),

        _for_empty_declaration: ($) => prec.dynamic(-1, seq($._statement_declaration_specifiers, ';')),

        return_statement: ($) =>
          seq('return', optional(seq(choice(guardedValue($), $.comma_expression), optional($._empty_directives))), ';'),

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
            alias(sym('_visible_value_group'), $.parenthesized_expression),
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
            // A macro can stringize a qualifier as an identifier. Prefer its C meaning when the same tokens form a type.
            $.identifier,
            prec.dynamic(
              -MACRO_CALL_ARGUMENT_PRECEDENCE - 1,
              alias(choice(...POINTER_MODIFIER_KEYWORDS), $.identifier)
            ),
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
          seq(token(seq(optional(choice('L', 'U', 'u', 'u8')), 'R"')), sym('_gnu_raw_string_body'), '"'),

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
              field('alternative', $.expression),
              // The operand before a group takes it, as its operators bind tighter, so the group cannot follow this rule.
              optional($._empty_directives)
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
              field('right', guardedValue($)),
              optional($._empty_directives)
            )
          ),

        pointer_expression: ($) =>
          prec.left(PREC.CAST, seq(field('operator', choice('*', '&')), field('argument', $.expression))),

        unary_expression: ($) =>
          prec.left(PREC.UNARY, seq(field('operator', choice('!', '~', '-', '+')), field('argument', $.expression))),

        binary_expression: ($) => {
          return choice(
            prec.right(seq(field('left', $.expression), optional($._empty_directives), suffixDirective())),
            ...BINARY_OPERATORS.map(([operator, precedence]) => {
              const guarded = GUARDED_OPERATORS.includes(operator);
              const body = seq(
                field('left', $.expression),
                field('operator', operator),
                ...(guarded ? [repeat(choice(prefixDirective(), ...conditionalForms('logical_prefix')))] : []),
                field('right', $.expression)
              );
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
          prec(
            PREC.CAST,
            seq(
              choice(
                seq('(', field('type', $.type_descriptor)),
                seq(
                  alias(sym('_value_group_open'), '('),
                  field('type', alias(sym('_visible_cast_name'), $.type_descriptor))
                ),
                seq(
                  alias(sym('_type_name_cast_open'), '('),
                  field('type', alias(sym('_type_name_descriptor'), $.type_descriptor))
                )
              ),
              ')',
              field('value', $.expression)
            )
          ),
        _visible_cast_name: () => field('type', sym('_visible_cast_type')),
        _visible_cast_type: ($) => $._type_identifier,
        _type_name_descriptor: ($) => field('type', choice($.primitive_type, $._type_identifier)),

        type_descriptor: ($) => typeDescriptorRule($),

        sizeof_expression: ($) =>
          prec.dynamic(
            2,
            prec(
              PREC.SIZEOF,
              seq(
                'sizeof',
                // C allows no cast here without parentheses: `sizeof (a) - 1` subtracts from the size.
                choice(
                  field('value', choice(prec.dynamic(3, $.expression), prec.dynamic(-3, $.cast_expression))),
                  ...typeOrValueOperands($),
                  seq('(', field('type', $.type_descriptor), alias(sym('_sizeof_close'), ')')),
                  field('value', alias(sym('_sizeof_group'), $.parenthesized_expression))
                )
              )
            )
          ),

        _sizeof_group: () => seq('(', sym('_sizeof_name'), alias(sym('_sizeof_close'), ')')),
        _sizeof_name: ($) => $.identifier,

        countof_expression: ($) =>
          prec(
            PREC.SIZEOF,
            seq(
              '_Countof',
              choice(field('value', prec.dynamic(3, $.expression)), prec.dynamic(2, choice(...typeOrValueOperands($))))
            )
          ),

        alignof_expression: ($) =>
          prec.dynamic(
            2,
            prec(
              PREC.SIZEOF,
              seq(
                choice('__alignof__', '__alignof', '_alignof', 'alignof', '_Alignof'),
                // Not an unparenthesized operand, since `_Alignof(T)-1` would then contain the cast `(T)-1`.
                choice(field('value', prec.dynamic(-3, $.parenthesized_expression)), ...typeOrValueOperands($))
              )
            )
          ),

        offsetof_expression: ($) =>
          prec(
            PREC.OFFSETOF,
            seq(
              'offsetof',
              '(',
              field('type', $.type_descriptor),
              ',',
              field('member', $._field_identifier),
              repeat(field('designator', choice($.field_designator, $.subscript_designator))),
              ')'
            )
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
          prec(
            PREC.CALL,
            choice(
              seq(
                field('function', $.expression),
                field('arguments', alias(sym('_call_argument_list'), $.argument_list))
              ),
              seq(
                field('function', alias(sym('_grouped_call_name'), $.identifier)),
                field('arguments', alias(sym('_grouped_expression_arguments'), $.argument_list))
              )
            )
          ),

        builtin_available_expression: ($) =>
          seq('__builtin_available', '(', commaSep1(choice($.platform_version, '*')), ')'),

        platform_version: ($) => seq(field('platform', $.identifier), field('version', $.version_number)),

        version_number: () => token(prec(-1, /\d+(\.\d+){0,2}/)),

        gnu_asm_expression: ($) =>
          prec(
            0,
            seq(
              choice('asm', '__asm__', '__asm'),
              repeat($.gnu_asm_qualifier),
              '(',
              field('assembly_code', $._string),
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

        _extension_prefix: ($) => prec.right(seq('__extension__', optional($._extension_prefix))),
        extension_expression: ($) => seq($._extension_prefix, $.expression),

        ...preprocIf('_in_call_argument', () => sym('_conditional_call_arguments'), 1, false),
        _conditional_call_arguments: ($) =>
          choice(',', seq(optional(','), commaSep1($._conditional_call_operand), optional(','))),
        _conditional_call_operand: ($) =>
          choice(
            prec.dynamic(2, $.expression),
            prec.dynamic(1, $.type_descriptor),
            prec(-2, prec.dynamic(-40, $._header_token_argument))
          ),
        ...preprocIf(
          '_in_function_signature',
          () =>
            seq(
              repeat(
                choice(sym('_declarator_suffix_directive'), alias(sym('_branch_function'), sym('function_definition')))
              ),
              choice(
                seq(
                  optional(sym('header_macro_invocation')),
                  alias(sym('_conditional_function_signature'), sym('declaration'))
                ),
                sym('header_macro_invocation'),
                ...conditionalForms('function_signature')
              ),
              repeat(sym('_declarator_suffix_directive'))
            ),
          0,
          'required'
        ),
        ...preprocIf(
          '_in_function_declarator',
          () =>
            seq(
              repeat(sym('_declarator_suffix_directive')),
              alias(sym('_shared_signature_declarator'), sym('function_declarator')),
              repeat(sym('_declarator_suffix_directive'))
            ),
          0,
          'required'
        ),
        ...preprocIf(
          '_in_open_signature',
          () =>
            seq(
              repeat(
                choice(
                  sym('_nonconditional_directive'),
                  sym('declaration'),
                  ...conditionalForms('header'),
                  alias(sym('_branch_function'), sym('function_definition'))
                )
              ),
              choice(
                seq(alias(sym('_conditional_function_signature'), sym('declaration')), sym('conditional_body_open')),
                seq(sym('_braced_signatures_start'), choice(...conditionalForms('open_signature')))
              )
            ),
          0,
          'required'
        ),
        _branch_function: ($) => seq(sym('_conditional_function_signature'), field('body', $.compound_statement)),
        _shared_signature_definition: ($) =>
          choice(
            seq(
              sym('_braced_signatures_start'),
              choice(...conditionalForms('open_signature')),
              field('body', alias(sym('_shared_block_tail'), $.compound_statement))
            ),
            seq(
              sym('_conditional_signatures_start'),
              choice(
                seq(
                  choice(
                    ...conditionalForms('function_signature'),
                    seq($._braced_declaration_specifiers, sym('_shared_return_declarator'))
                  ),
                  sym('_shared_signature_body')
                ),
                seq(
                  $._braced_declaration_specifiers,
                  sym('_open_return_declarator'),
                  field('body', alias(sym('_shared_block_tail'), $.compound_statement))
                )
              )
            )
          ),
        ...preprocIf(
          '_in_open_declarator',
          () =>
            seq(alias(sym('_shared_signature_declarator'), sym('function_declarator')), sym('conditional_body_open')),
          0,
          'required'
        ),
        _open_return_declarator: ($) =>
          choice(...conditionalForms('open_declarator'), alias(sym('_open_return_pointer'), $.pointer_declarator)),
        _open_return_pointer: ($) =>
          seq('*', repeat($.type_qualifier), field('declarator', sym('_open_return_declarator'))),
        _shared_block_tail: ($) => seq(repeat($._block_item), '}'),
        _shared_return_declarator: ($) =>
          choice(
            ...conditionalForms('function_declarator'),
            alias(sym('_shared_return_pointer'), $.pointer_declarator)
          ),
        _shared_return_pointer: ($) =>
          seq('*', repeat($.type_qualifier), field('declarator', sym('_shared_return_declarator'))),
        _shared_signature_body: ($) =>
          seq(
            repeat(
              choice(
                sym('_declarator_suffix_directive'),
                $.attribute_specifier,
                $.attribute_declaration,
                $.ms_declspec_modifier,
                $.gnu_asm_expression
              )
            ),
            field('body', $.compound_statement)
          ),
        _conditional_function_signature: ($) =>
          seq(
            $._braced_declaration_specifiers,
            choice(
              field('declarator', alias(sym('_shared_signature_declarator'), $.function_declarator)),
              seq(
                field('declarator', alias(sym('_shared_old_style_declarator'), $.function_declarator)),
                repeat1($.declaration)
              )
            )
          ),
        _shared_old_style_declarator: ($) =>
          seq(
            field('declarator', $._declarator),
            sym('_shared_parameters_start'),
            field('parameters', alias(sym('_shared_old_style_parameters'), $.parameter_list))
          ),
        _scoped_conditional_body: () =>
          seq(sym('_conditional_body_start'), choice(...conditionalForms('function_body'))),
        ...preprocIf(
          '_in_function_body',
          () =>
            choice(
              repeat1(sym('_nonconditional_directive')),
              seq(
                repeat(sym('_declarator_suffix_directive')),
                choice(sym('compound_statement'), ...conditionalForms('function_body')),
                repeat(sym('_declarator_suffix_directive'))
              )
            ),
          1,
          false
        ),
        ...preprocIf('_in_string', () =>
          choice(sym('string_literal'), sym('raw_string_literal'), sym('identifier'), sym('_conditional_strings'))
        ),
        ...conditionalList('_conditional_call_operands', {
          item: sym('_call_operand'),
          separator: repeat1(','),
          open: sym('_parameter_if'),
          elif: sym('_parameter_elif'),
          else: preprocessor('else'),
          close: preprocessor('endif'),
          allowEmpty: true,
          trailingSeparator: true,
          branchName: 'preproc_argument_group',
          conflictOwner: '_call_argument_list',
        }),
        _call_argument_list: ($) =>
          choice(
            seq(
              alias(sym('_statement_arguments_open'), '('),
              $.if_statement,
              repeat(
                choice(
                  $.if_statement,
                  $.while_statement,
                  $.for_statement,
                  $.do_statement,
                  alias(sym('_macro_argument_statement'), $.expression_statement)
                )
              ),
              ')'
            ),
            seq('(', repeat(','), optional(sym('_conditional_call_operands')), ')'),
            seq(
              alias(sym('_statement_arguments_open'), '('),
              repeat(seq($.expression, ',')),
              repeat1(alias(sym('_macro_argument_statement'), $.expression_statement)),
              ')'
            )
          ),
        _macro_argument_statement: ($) => seq($.expression, ';'),
        _operator_argument: () => choice(sym('_lone_operator'), prec.dynamic(-100, '*')),
        _call_operand: ($) =>
          choice(
            alias(sym('_operator_argument'), $.preproc_arg),
            alias('__extension__', $.identifier),
            prec.dynamic(MACRO_CALL_ARGUMENT_PRECEDENCE, $.call_expression),
            guardedValue($),
            $.system_lib_string,
            // Ranks below a parenthesized pointer declarator, so `T (*cb)(const char *)` with `T` from an unparsed
            // header declares a callback instead of chaining calls. A call used as an argument recovers that cost,
            // so a helper call keeps its type operand.
            prec.dynamic(TYPE_ARGUMENT_PRECEDENCE, alias(sym('_explicit_macro_type_argument'), $.type_descriptor)),
            alias(sym('_macro_argument_declaration'), $.declaration),
            $.compound_statement,
            $.initializer_pair,
            prec.dynamic(-1, $.initializer_list)
          ),
        argument_list: () => macroAttributeArgumentList(sym('_call_operand')),
        _grouped_expression_arguments: ($) => seq('(', $.expression, ')'),
        _grouped_macro_invocation: ($) =>
          seq(
            field('name', alias(sym('_grouped_call_name'), $.identifier)),
            field('arguments', alias(sym('_grouped_expression_arguments'), $.argument_list))
          ),
        _macro_argument_declaration: ($) =>
          prec.dynamic(
            -100,
            seq(
              repeat($.type_qualifier),
              field('type', $.type_specifier),
              field('declarator', choice($.identifier, $.pointer_declarator, $.array_declarator, $.init_declarator))
            )
          ),
        _explicit_macro_type_argument: ($) => typeDescriptorRule($, $._non_identifier_type_specifier),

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

        parenthesized_expression: ($) =>
          seq(
            choice('(', alias(sym('_value_group_open'), '(')),
            choice(
              $.compound_statement,
              seq(choice(guardedValue($), $.comma_expression), optional($._empty_directives))
            ),
            ')'
          ),

        _visible_value_group: () => seq(alias(sym('_type_name_cast_open'), '('), sym('_visible_group_value'), ')'),
        _visible_group_value: ($) => $.identifier,
        _visible_value_operand: () => seq(alias(sym('_type_name_operand_open'), '('), sym('_visible_group_value'), ')'),

        initializer_list: ($) => seq('{', optional($._initializer_sequence), '}'),

        _initializer_sequence: ($) =>
          choice(seq(repeat1($._initializer_item), optional($._initializer_element)), $._initializer_element),

        // The runtime balances the nodes of a repetition, so a walk over a long list takes linear time.
        _initializer_item: ($) =>
          choice(
            seq(choice($.identifier, $.call_expression), sym('_initializer_macro_end')),
            seq($._initializer_element, ','),
            seq(optional($._initializer_element), $._initializer_directive, optional(','))
          ),

        _initializer_directive: ($) =>
          choice(
            ...conditionalForms('initializer_list'),
            $.preproc_def,
            $.preproc_function_def,
            $.preproc_include,
            $.preproc_call
          ),

        _initializer_element: ($) => choice($.initializer_pair, guardedValue($), $.initializer_list),

        _initializer_branch: ($) => choice(seq(',', optional($._initializer_sequence)), $._initializer_sequence),

        _initializer_value: ($) =>
          choice($.initializer_list, guardedValue($), ...conditionalForms('initializer_value')),
        ...preprocIf('_in_initializer_value', () => sym('_initializer_value'), 0, 'required'),
        ...preprocIf('_in_initializer_list', () => sym('_initializer_branch'), 0, false),

        initializer_pair: ($) =>
          choice(
            seq(
              field(
                'designator',
                repeat1(choice($.subscript_designator, $.field_designator, $.subscript_range_designator))
              ),
              '=',
              field('value', choice(guardedValue($), $.initializer_list))
            ),
            seq(field('designator', $._field_identifier), ':', field('value', choice($.expression, $.initializer_list)))
          ),

        subscript_designator: ($) => seq('[', $.expression, ']'),

        subscript_range_designator: ($) =>
          seq('[', field('start', $.expression), '...', field('end', $.expression), ']'),

        field_designator: ($) => seq('.', $._field_identifier),

        // A preprocessing number, which also spells every invalid suffix, digit, or separator a compiler rejects.
        number_literal: () => token(seq(optional(/[-+]/), /(\d|\.\d)([0-9a-zA-Z_.']|[eEpP][-+])*/)),

        char_literal: ($) =>
          seq(
            choice("L'", "u'", "U'", "u8'", "'"),
            repeat1(choice($.escape_sequence, alias(token.immediate(/[^\\\n']/), sym('character')))),
            "'"
          ),

        _conditional_strings: () => seq(sym('_conditional_string_start'), choice(...conditionalForms('string'))),
        // Identifier is added to parse macros that are strings, like PRIu64.
        concatenated_string: ($) =>
          prec.right(
            seq(
              choice(
                seq($.identifier, choice($.string_literal, $.raw_string_literal)),
                seq(choice($.string_literal, $.raw_string_literal), choice($.string_literal, $.raw_string_literal)),
                seq(choice($.string_literal, $.raw_string_literal), $.identifier),
                seq(choice($.string_literal, $.raw_string_literal), sym('_conditional_strings'))
              ),
              repeat(choice($.string_literal, $.raw_string_literal, $.identifier, sym('_conditional_strings')))
            )
          ),

        string_literal: ($) =>
          seq(
            choice('L"', 'u"', 'U"', 'u8"', '"'),
            repeat(choice(alias(token.immediate(prec(1, /[^\\"\n]+/)), sym('string_content')), $.escape_sequence)),
            '"'
          ),

        escape_sequence: () =>
          token(
            prec(
              1,
              /\\(\r\n?|\n\r?|[0-7]{1,3}|x[0-9a-fA-F]+|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[xouN]\{[^}\r\n]*\}|[^\r\n])/
            )
          ),

        system_lib_string: () => token(seq('<', repeat(choice(/[^>\n]/, String.raw`\>`)), '>')),

        true: () => 'true',
        false: () => 'false',
        null: () => choice('NULL', 'nullptr'),

        // Names spelled like macros, or reserved for the implementation (C11 7.1.3) and so never a parameter's own name,
        // other than keywords (see `assertMacroCaseIdentifierSpellsNoKeyword`). Declared before `identifier` so that rule
        // order, not precedence, settles names both match in full; keywords lex through `identifier`, the word token.
        _macro_case_identifier: () => MACRO_CASE_IDENTIFIER,
        identifier: () =>
          new RegExp(
            String.raw`(?:\p{XID_Start}|\$|_|${UCN}|${C17_IDENTIFIER_START.source})(?:\p{XID_Continue}|\$|${UCN}|${C17_IDENTIFIER_CONTINUE.source})*`,
            'u'
          ),
        _type_identifier: ($) => alias(choice($.identifier, VA_ARG_KEYWORDS), sym('type_identifier')),
        _field_identifier: ($) => alias(choice($.identifier, VA_ARG_KEYWORDS), sym('field_identifier')),
        _statement_identifier: ($) => alias(choice($.identifier, VA_ARG_KEYWORDS), sym('statement_identifier')),

        _empty_declaration: ($) =>
          choice(
            seq(
              repeat(choice($.ms_declspec_modifier, $.macro_specifier, $._leading_conditional_macro_specifier)),
              $.type_specifier,
              repeat($.type_qualifier),
              ';'
            ),
            $._statement_empty_declaration
          ),

        _statement_empty_declaration: ($) =>
          choice(
            prec.dynamic(1, seq(alias(sym('_empty_type_macro'), $.macro_type_specifier), ';')),
            seq(
              optional($._extension_prefix),
              repeat(
                choice(
                  $.ms_declspec_modifier,
                  $._specifier_annotation,
                  prec.dynamic(-1, $.storage_class_specifier),
                  prec.dynamic(-1, $.type_qualifier)
                )
              ),
              $.type_specifier,
              repeat(choice($.type_qualifier, $._specifier_annotation, prec.dynamic(-1, $.storage_class_specifier))),
              ';'
            ),
            alias($._macro_object_declaration, $.declaration)
          ),

        // A declaration such as `auto T (x) = 1;` with a visible typedef `T` still outranks the macro interpretation.
        _expression_operand_call: ($) => {
          const operand = choice(
            $.string_literal,
            $.char_literal,
            $.assignment_expression,
            $.update_expression,
            $.binary_expression
          );
          return seq(
            field('function', $.identifier),
            field(
              'arguments',
              alias(
                seq('(', repeat(seq($.expression, ',')), operand, repeat(seq(',', $.expression)), ')'),
                $.argument_list
              )
            )
          );
        },
        _macro_object_call: ($) => seq(field('function', $.identifier), field('arguments', $.argument_list)),
        _macro_object_declaration: ($) =>
          choice(
            namedObjectDeclaration($),
            seq(
              $.storage_class_specifier,
              field('declarator', alias($._expression_operand_call, $.call_expression)),
              alias(token(/\r\n?|\n\r?/), '\n')
            ),
            seq(
              sym('_macro_object_start'),
              $._macro_object_declarator,
              '=',
              field('value', $.initializer_list),
              // A macro can end the object, as in `ASN1_SEQUENCE(X) = { A } ASN1_SEQUENCE_END(X)`.
              choice(';', alias($._object_annotation_call, $.call_expression))
            ),
            prec.dynamic(
              2 * TYPE_ARGUMENT_PRECEDENCE,
              seq(
                optional($._extension_prefix),
                repeat(
                  choice(
                    $.ms_declspec_modifier,
                    prec.dynamic(-1, $.storage_class_specifier),
                    prec.dynamic(-1, $.type_qualifier)
                  )
                ),
                choice($.storage_class_specifier, $.type_qualifier),
                $._macro_object_declarator,
                optional(seq('=', field('value', choice($.initializer_list, $.expression)))),
                ';'
              )
            )
          ),

        _header_object_declaration: ($) => namedObjectDeclaration($),
        _named_object_call: ($) =>
          seq(
            field('function', $._header_macro_name),
            field('arguments', alias(sym('_object_name_argument'), $.argument_list))
          ),
        _object_name_argument: ($) => seq('(', $.identifier, ')'),

        _macro_object_declarator: ($) =>
          field(
            'declarator',
            choice(alias($._macro_object_call, $.call_expression), alias($._macro_object_array, $.array_declarator))
          ),
        _macro_object_array: ($) => seq($._macro_object_declarator, $._array_bounds),

        _empty_type_macro: ($) =>
          seq(
            field('name', $.identifier),
            '(',
            field('type', alias(sym('_explicit_macro_type_argument'), $.type_descriptor)),
            ')'
          ),

        macro_specifier: ($) => prec.dynamic(-2, field('name', reserved('marker', $.identifier))),

        _function_macro_specifier: ($) => field('name', reserved('marker', $.identifier)),

        _trailing_macro_specifier: ($) => trailingAnnotationRule($, (name) => field('name', name)),

        _trailing_macro_call_expression: ($) =>
          trailingAnnotationRule($, (name) =>
            seq(field('function', name), field('arguments', alias($._parameter_macro_argument_list, $.argument_list)))
          ),

        _conditional_macro_specifier: () => alias(sym('_marker_preproc_ifdef'), sym('preproc_ifdef')),
        _leading_conditional_macro_specifier: () => alias(sym('_leading_marker_preproc_ifdef'), sym('preproc_ifdef')),

        _marker_preproc_ifdef: ($) =>
          conditionalMacroRule($, sym('_conditional_marker_ifdef'), sym('_conditional_marker_ifndef')),
        _leading_marker_preproc_ifdef: ($) =>
          conditionalMacroRule($, sym('_leading_conditional_marker_ifdef'), sym('_leading_conditional_marker_ifndef')),

        _macro_type_name: ($) => $.identifier,
        macro_type_specifier: ($) =>
          choice(
            sym('_word_list_macro_type'),
            seq(
              field('name', alias(sym('_grouped_call_name'), $.identifier)),
              field('arguments', alias(sym('_grouped_expression_arguments'), $.argument_list))
            ),
            prec.dynamic(
              -1,
              seq(
                field('name', choice($._macro_type_name, alias(VA_ARG_KEYWORDS, $.identifier))),
                choice(
                  seq('(', field('type', $.type_descriptor), ')'),
                  field('arguments', alias($._raw_string_macro_type_arguments, $.argument_list))
                )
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
                  choice(macroAttributeArgument($), alias(sym('_macro_attribute_parameter'), $.parameter_declaration))
                )
              )
            )
          ),

        _preproc_number: () =>
          new RegExp(String.raw`(?:\d|\.\d)(?:[\p{XID_Continue}.]|[eEpP][+-]|'[_a-zA-Z0-9]|${UCN})*`, 'u'),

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

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'storage_class_specifier' | 'call_expression' | '_specifier_annotation'>} $ */
function namedObjectDeclaration($) {
  return seq(
    $.storage_class_specifier,
    optional($._specifier_annotation),
    field('declarator', alias(sym('_named_object_call'), $.call_expression)),
    ';'
  );
}

/**
 * Throws when `_macro_case_identifier` matches a keyword of the grammar in full, since it would take the keyword's place
 * wherever both are valid. Returns the grammar unchanged.
 * @template T
 * @param {T} grammar
 * @returns {T}
 */
function assertMacroCaseIdentifierSpellsNoKeyword(grammar) {
  const whole = new RegExp(`^(?:${MACRO_CASE_IDENTIFIER.source})$`);
  for (const keyword of [...keywordStrings(grammar), ...primitiveTypeKeywords]) {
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
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'argument_list' | '_header_token_arguments' | '_header_wrapped_definition'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} name
 * @param {number} precedence
 */
function headerInvocation($, name, precedence) {
  return prec.dynamic(
    precedence,
    seq(
      field('name', name),
      field(
        'arguments',
        choice(
          $.argument_list,
          alias($._header_token_arguments, $.argument_list),
          alias($._header_wrapped_definition, $.argument_list)
        )
      )
    )
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'header_macro_invocation' | '_empty_declaration' | '_old_style_function_definition' | 'declaration' | 'function_definition' | 'linkage_specification' | 'preproc_call' | 'preproc_def' | 'preproc_function_def' | 'preproc_include' | 'type_definition'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} statement
 */
function headerItem($, statement) {
  return choice(
    ordinaryHeaderItem($, statement),
    alias(sym('_block_marker'), sym('macro_specifier')),
    prec.dynamic(
      -20,
      seq(
        alias(sym('_standalone_header_marker'), sym('macro_specifier')),
        alias(sym('_preproc_undef_directive'), $.preproc_call)
      )
    ),
    sym('_header_annotations'),
    sym('_header_invocation_successor'),
    sym('_header_line_invocation'),
    sym('_header_marker_group'),
    sym('_known_table_group'),
    alias(sym('_evidenced_attribute_declaration'), $.declaration),
    alias(sym('_evidenced_attribute_definition'), $.function_definition),
    sym('_after_empty_marker_call'),
    sym('_independent_known_table_call'),
    alias(sym('_header_raw_statement'), sym('expression_statement')),
    $.header_macro_invocation,
    ...conditionalForms('header'),
    ...conditionalForms('linkage_open'),
    ...conditionalForms('linkage_close'),
    $.preproc_include,
    $.preproc_def,
    $.preproc_function_def,
    $.preproc_call
  );
}

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_declarator' | 'gnu_asm_expression' | 'attribute_specifier' | '_evidenced_attribute_suffix' | '_function_macro_specifier' | 'macro_specifier' | '_object_annotation_call' | 'call_expression'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} parameters */
function functionDeclarator($, parameters, shared = false) {
  return prec.right(
    0,
    seq(
      field('declarator', $._declarator),
      ...(shared ? [sym('_shared_parameters_start')] : []),
      field('parameters', parameters),
      optional($.gnu_asm_expression),
      repeat(
        choice(
          $.attribute_specifier,
          alias($._evidenced_attribute_suffix, $.attribute_specifier),
          functionAnnotationName($),
          prec.dynamic(-10, guardedAnnotationCall($))
        )
      )
    )
  );
}

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'parameter_list' | '_declarator' | 'parenthesized_declarator'>} $ */
function functionDeclarationDeclaratorRule($) {
  const parameters = field('parameters', $.parameter_list);
  return prec.right(
    1,
    choice(
      seq(
        field('declarator', $._declarator),
        parameters,
        optional(choice(sym('_gnu_declarator_suffix'), sym('_function_gnu_suffix')))
      ),
      seq(
        field('declarator', alias(sym('_suffix_pointer_group'), $.parenthesized_declarator)),
        parameters,
        sym('_structural_gnu_suffix')
      )
    )
  );
}

/**
 * The scanner marks only runs of annotations that end a declaration. Otherwise, error recovery would read a function body
 * after a broken header as annotations.
 *
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'parameter_list' | '_declarator' | '_function_macro_specifier' | 'macro_specifier' | '_object_annotation_call' | 'call_expression'>} $
 */
function annotatedFunctionDeclarationRule($) {
  return prec.right(
    seq(
      field('declarator', $._declarator),
      field('parameters', $.parameter_list),
      sym('_function_suffix_start'),
      // `API LIST(x) name;` declares an object, so any other complete reading wins.
      prec.dynamic(-100, repeat1(choice(functionAnnotationName($), functionAnnotationCall($))))
    )
  );
}

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_function_macro_specifier' | 'macro_specifier'>} $ */
function functionAnnotationName($) {
  return alias($._function_macro_specifier, $.macro_specifier);
}

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_macro_attribute_argument_list' | 'argument_list'>} $ */
function annotationArguments($) {
  return field(
    'arguments',
    choice(
      alias($._macro_attribute_argument_list, $.argument_list),
      alias(sym('_annotation_pp_arguments'), $.argument_list)
    )
  );
}

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_object_annotation_call' | 'call_expression'>} $ */
function guardedAnnotationCall($) {
  return seq(sym('_function_annotation_start'), alias($._object_annotation_call, $.call_expression));
}

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_object_annotation_call' | 'call_expression'>} $ */
function functionAnnotationCall($) {
  // `MARK TYPE(int) ATTR(1) name = 0;` declares an object.
  return prec.dynamic(-10, alias($._object_annotation_call, $.call_expression));
}

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_conditional_parameters' | '_nonconditional_directive' | 'compound_statement'>} $ */
function parameterList($) {
  return seq(
    '(',
    choice(seq(optional($._conditional_parameters), repeat($._nonconditional_directive)), $.compound_statement),
    ')'
  );
}

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'identifier' | 'variadic_parameter'>} $ */
function oldStyleParameters($) {
  return seq('(', commaSep1(choice($.identifier, alias(VA_ARG_KEYWORDS, $.identifier), $.variadic_parameter)), ')');
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'function_definition' | '_old_style_function_definition' | 'linkage_specification' | 'declaration' | 'type_definition' | '_empty_declaration'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} statement
 */
function ordinaryHeaderItem($, statement) {
  return choice(
    alias(sym('_macro_signature_definition'), $.function_definition),
    alias(sym('_macro_return_definition'), $.function_definition),
    alias(sym('_macro_return_declaration'), $.declaration),
    $.function_definition,
    alias($._old_style_function_definition, $.function_definition),
    alias(sym('_conditional_function_definition'), $.function_definition),
    $.linkage_specification,
    $.declaration,
    alias(sym('_macro_modified_declaration'), $.declaration),
    alias(sym('_macro_only_declaration'), $.declaration),
    alias(sym('_conditional_declaration'), $.declaration),
    statement,
    $.type_definition,
    $._empty_declaration
  );
}

/**
 * Ranks a trailing parameter annotation against a leading marker (-2) that reads `int *A B` the other way: an
 * annotation named like a macro (`char **argv UNUSED`) outranks it, and any other name ranks below it
 * (`int *CC pointer`), since macro definitions are unknown.
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'identifier' | '_macro_case_identifier'>} $
 * @param {(name: import('@willbooster/web-tree-sitter/dsl').Rule) => import('@willbooster/web-tree-sitter/dsl').Rule} annotation
 */
function trailingAnnotationRule($, annotation) {
  return choice(
    prec.dynamic(-1, annotation(alias($._macro_case_identifier, $.identifier))),
    prec.dynamic(-3, annotation(reserved('marker', $.identifier)))
  );
}

/**
 * A type or its shadowing value after `sizeof` and the like.
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'type_descriptor'>} $
 */
function typeOrValueOperands($) {
  return [
    field('value', alias(sym('_visible_value_operand'), sym('parenthesized_expression'))),
    seq('(', field('type', $.type_descriptor), ')'),
    seq(
      alias(sym('_type_name_operand_open'), '('),
      field('type', alias(sym('_type_name_descriptor'), $.type_descriptor)),
      ')'
    ),
  ];
}

/**
 * A leading marker with arguments in a parameter's pointer declarator.
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_parameter_macro_argument_list' | 'argument_list'>} $
 * @param {number} precedence
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} name
 */
function leadingMacroCallRule($, precedence, name) {
  return prec.dynamic(
    precedence,
    seq(field('function', name), field('arguments', alias($._parameter_macro_argument_list, $.argument_list)))
  );
}

/**
 * Returns a regular expression source that matches every string of a character in `first` followed by characters in
 * `rest`, the empty string included, except the given words.
 * @param {string[]} words
 * @param {string} first
 * @param {string} rest
 * @returns {string}
 */
function identifierExcept(words, first, rest) {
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
  const alternatives = [`[${others}][${rest}]*`];
  for (const [character, rests] of byFirst) alternatives.push(`${character}${identifierExcept(rests, rest, rest)}`);
  return `(?:${alternatives.join('|')})${excludesEmpty ? '' : '?'}`;
}

/**
 * Build declaration specifiers, optionally retaining real types after a braced group guard.
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_declaration_specifiers' | '_declaration_modifiers' | 'type_specifier' | '_non_macro_declaration_modifiers'>} $
 * @param {boolean} [braced=false] Enable the guard for declaration owners; parameter and annotation readers keep it off.
 * @param {boolean | 'parameter'} [marked=false] Accept a marker after a built-in type, macro-cased only in parameters.
 */
function declarationSpecifiers($, braced = false, marked = false) {
  const directiveGap = repeat(sym('_nonconditional_directive'));
  const specifiers = seq(
    repeat(
      marked === 'parameter'
        ? seq(
            choice($._declaration_modifiers, alias(sym('_parameter_modifier_group'), sym('preproc_parameter_group'))),
            directiveGap
          )
        : $._declaration_modifiers
    ),
    ...(braced ? [sym('_braced_function_attribute_start')] : []),
    marked
      ? choice(
          field('type', $.type_specifier),
          // After a built-in type, keep F77_NAME(f) together instead of treating F77_NAME as an export marker.
          marked === 'parameter' ? sym('_parameter_post_type_marker') : prec.dynamic(-2, sym('_bare_post_type_markers'))
        )
      : field('type', $.type_specifier),
    repeat(
      marked === 'parameter'
        ? seq(
            directiveGap,
            choice(
              $._non_macro_declaration_modifiers,
              alias(sym('_parameter_modifier_group'), sym('preproc_parameter_group'))
            )
          )
        : $._non_macro_declaration_modifiers
    )
  );
  return braced ? choice(sym('_marked_declaration_specifiers'), specifiers) : specifiers;
}

/** @param {Parameters<typeof conditionalList>[1]} options */
function conditionalParameters(options) {
  const rules = conditionalList('_conditional_parameters', options);
  return {
    ...Object.fromEntries(Object.entries(rules).map(([name, build]) => [name, wrapConditionalParameterRule(build)])),
    _conditional_parameters: wrapConditionalParameterRule(rules._conditional_parameters),
  };
}

/**
 * @param {($: Record<string, import('@willbooster/web-tree-sitter/dsl').SymbolRule<string>>) => import('@willbooster/web-tree-sitter/dsl').Rule} build
 * @returns {($: Record<string, import('@willbooster/web-tree-sitter/dsl').SymbolRule<string>>) => import('@willbooster/web-tree-sitter/dsl').Rule}
 */
function wrapConditionalParameterRule(build) {
  return ($) => parameterDirectivesBeforeGroups(build($));
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} rule
 * @returns {import('@willbooster/web-tree-sitter/dsl').Rule}
 */
function parameterDirectivesBeforeGroups(rule) {
  // Keep directives preceding an aliased branch outside the branch's source range.
  if (rule.type === 'ALIAS' && rule.value === 'preproc_parameter_group') {
    return seq(repeat(sym('_nonconditional_directive')), rule);
  }
  if (rule.type === 'SEQ' || rule.type === 'CHOICE') {
    return { ...rule, members: rule.members.map(parameterDirectivesBeforeGroups) };
  }
  return rule;
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'identifier' | '_macro_replacement'>} $
 * @param {boolean} hasValue
 */
function preprocObjectDefinition($, hasValue) {
  return seq(
    preprocessor('define'),
    field('name', $.identifier),
    ...(hasValue ? [field('value', $._macro_replacement)] : []),
    sym('_preproc_newline')
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'identifier' | 'preproc_params'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} replacement
 * @param {boolean} required
 */
function preprocFunctionDefinition($, replacement, required = false) {
  const value = field('value', replacement);
  return seq(
    preprocessor('define'),
    field('name', alias(sym('_preproc_function_name'), $.identifier)),
    field('parameters', $.preproc_params),
    required ? value : optional(value),
    sym('_preproc_newline')
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'preproc_arg'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} directive
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} argument
 */
function preprocCall($, directive, argument) {
  return seq(
    field('directive', directive),
    optional(field('argument', alias(argument, $.preproc_arg))),
    sym('_preproc_newline')
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'identifier' | 'type_qualifier'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} ifdef
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} ifndef
 */
function conditionalMacroRule($, ifdef, ifndef) {
  return seq(
    choice(alias(ifdef, '#ifdef'), alias(ifndef, '#ifndef')),
    field('name', $.identifier),
    choice($.type_qualifier, sym('_guarded_specifier')),
    preprocessor('endif')
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'ms_call_modifier' | '_nonconditional_directive'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} declarator
 * @param {boolean} [allowDirectives]
 */
function parenthesizedDeclaratorRule($, declarator, allowDirectives = false) {
  const gaps = allowDirectives ? [repeat($._nonconditional_directive)] : [];
  const parenthesized = seq(
    '(',
    ...gaps,
    optional(seq($.ms_call_modifier, ...gaps)),
    field('declarator', declarator),
    ...gaps,
    ')'
  );
  return choice(parenthesized, prec(2, seq($.ms_call_modifier, parenthesized)));
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_pointer_head' | '_pointer_macros'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} declarator
 */
function pointerDeclaratorRule($, declarator) {
  return prec.right(seq($._pointer_head, optional(sym('_pointer_macros')), field('declarator', declarator)));
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'type_qualifier' | 'attribute_specifier' | 'attribute_declaration' | 'ms_pointer_modifier' | 'ms_call_modifier'>} $
 */
function pointerQualifier($) {
  return choice(
    $.type_qualifier,
    $.attribute_specifier,
    $.attribute_declaration,
    $.ms_pointer_modifier,
    prec(-1, $.ms_call_modifier)
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_pointer_head' | 'type_qualifier' | 'attribute_specifier' | 'attribute_declaration' | 'ms_pointer_modifier' | 'ms_call_modifier' | '_nonconditional_directive'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} declarator
 */
function abstractPointerDeclaratorRule($, declarator) {
  return prec.dynamic(
    1,
    prec.right(
      seq(
        $._pointer_head,
        optional(sym('_abstract_pointer_annotations')),
        field('declarator', optional(declarator)),
        repeat($._nonconditional_directive)
      )
    )
  );
}

/**
 * @param {Parameters<typeof functionDefinitionRule>[0] & Parameters<typeof functionDefinitionSpecifiers>[0] & import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'compound_statement'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} specifiers
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} declarator
 */
function ordinaryFunctionDefinition($, specifiers, declarator) {
  return choice(
    functionDefinitionRule($, functionDefinitionSpecifiers($, specifiers), false),
    seq(specifiers, declarator, field('body', $.compound_statement))
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_parameter_declaration_specifiers' | '_parameter_declarator' | 'attribute_specifier' | '_non_macro_declaration_modifiers'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule | string} terminator
 */
function oldStyleParameterDeclaration($, terminator) {
  return seq(
    prec.dynamic(
      1 - PREC.PAREN_DECLARATOR,
      choice($._parameter_declaration_specifiers, repeat1($._non_macro_declaration_modifiers))
    ),
    declaratorList(
      seq(
        field('declarator', $._parameter_declarator),
        repeat($.attribute_specifier),
        repeat(sym('_declaration_directive'))
      )
    ),
    terminator
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} declarator
 */
function declaratorWithDirectives(declarator) {
  return seq(field('declarator', declarator), repeat1(declarationDirectiveTail()));
}

/** @param {import('@willbooster/web-tree-sitter/dsl').Rule} item */
function declaratorList(item) {
  return seq(item, repeat(seq(',', repeat(choice(sym('_declaration_directive'), sym('attribute_specifier'))), item)));
}

function declaratorSuffixItem() {
  return choice(
    sym('attribute_specifier'),
    sym('attribute_declaration'),
    sym('ms_declspec_modifier'),
    sym('gnu_asm_expression')
  );
}

function knownCallSuffixItem() {
  return choice(
    alias(sym('_known_suffix_call'), sym('call_expression')),
    declaratorSuffixItem(),
    alias(sym('_known_suffix_macro'), sym('macro_specifier'))
  );
}

function declarationDirectiveTail() {
  return prec.right(1, seq(sym('_declarator_suffix_directive'), repeat(declaratorSuffixItem())));
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_guarded_type_specifiers' | '_marked_macro_type_specifiers' | '_macro_declaration_specifiers'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} ordinary
 */
function functionDefinitionSpecifiers($, ordinary) {
  return choice(ordinary, $._guarded_type_specifiers, $._marked_macro_type_specifiers, $._macro_declaration_specifiers);
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'ms_call_modifier' | '_old_style_function_rest' | '_function_rest'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} specifiers
 * @param {boolean} oldStyle
 */
function functionDefinitionRule($, specifiers, oldStyle) {
  return seq(optional($.ms_call_modifier), specifiers, oldStyle ? $._old_style_function_rest : $._function_rest);
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'storage_class_specifier' | 'ms_call_modifier' | '_declaration_declarators' | '_declaration_declarator' | '_declarator' | 'gnu_asm_expression' | 'init_declarator' | 'type_qualifier' | 'identifier'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} specifiers
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} modifiers
 * @param {boolean} allowInferredType
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} [declarator]
 * @param {{guard?: import('@willbooster/web-tree-sitter/dsl').Rule, bareMarkerInitializer?: boolean}} options
 */
function declarationRule(
  $,
  specifiers,
  modifiers,
  allowInferredType = true,
  declarator,
  { guard, bareMarkerInitializer = false } = {}
) {
  // The default declarator lists are shared rules so that each declaration form reuses its parse states.
  const items =
    declarator === undefined && guard === undefined && !bareMarkerInitializer
      ? $._declaration_declarators
      : declarationItems($, declarator, guard, bareMarkerInitializer).list;
  return choice(
    seq(
      prec.dynamic(
        1,
        allowInferredType
          ? choice(
              specifiers,
              prec.dynamic(
                PREC.PAREN_DECLARATOR - 1,
                seq(repeat(modifiers), alias('auto', $.storage_class_specifier), repeat(modifiers))
              )
            )
          : specifiers
      ),
      items,
      ';'
    ),
    ...(allowInferredType
      ? [seq(repeat1($.type_qualifier), commaSep1(field('declarator', choice($.identifier, $.init_declarator))), ';')]
      : [])
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'ms_call_modifier' | '_declaration_declarator' | '_declarator' | 'gnu_asm_expression' | 'init_declarator'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} [declarator]
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} [guard]
 * @param {boolean} [bareMarkerInitializer]
 */
function declarationItems(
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
  const list = seq(
    field('declarator', bareMarkerInitializer ? initialized : item),
    repeat(declarationDirectiveTail()),
    optional(sym('_more_declarators'))
  );
  return { item, list };
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} declaratorField
 */
function initDeclaratorRule(declaratorField) {
  return seq(
    declaratorField,
    repeat(declarationDirectiveTail()),
    '=',
    repeat(sym('_declaration_directive')),
    field('value', sym('_initializer_value'))
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_non_macro_declaration_modifiers' | '_typedef_attribute' | 'header_macro_invocation' | 'macro_specifier' | '_typedef_modifier' | '_typedef_specifiers' | '_type_definition_declarators'>} $
 * @param {boolean} allowBareMarkedType
 */
function typeDefinitionRule($, allowBareMarkedType) {
  const prefix = allowBareMarkedType
    ? choice(
        seq(
          repeat($._non_macro_declaration_modifiers),
          optional(sym('_function_attribute_start')),
          $._typedef_attribute,
          typedefGap(),
          repeat(seq(choice($.macro_specifier, $.header_macro_invocation), typedefGap()))
        ),
        repeat(seq(choice($.macro_specifier, $._typedef_modifier), typedefGap()))
      )
    : optional(seq($._typedef_modifier, typedefGap()));
  return prec.dynamic(1, seq(prefix, $._typedef_specifiers, $._type_definition_declarators));
}

function typedefBase() {
  return field('type', choice(...unsizedTypes()));
}

function typedefSize() {
  return field('type', alias(choice(...SIZED_TYPE_MODIFIERS), sym('sized_type_specifier')));
}

function typedefGap() {
  return repeat(sym('_typedef_gap_item'));
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'attributed_declarator' | 'pointer_declarator' | 'array_declarator' | 'parenthesized_declarator' | 'identifier'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} functionDeclarator
 */
function declarationDeclaratorRule($, functionDeclarator) {
  return choice(
    $.attributed_declarator,
    alias(sym('_gnu_attributed_declarator'), $.attributed_declarator),
    $.pointer_declarator,
    functionDeclarator,
    $.array_declarator,
    $.parenthesized_declarator,
    $.identifier,
    alias(VA_ARG_KEYWORDS, $.identifier)
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'identifier' | 'argument_list' | '_macro_attribute_argument_list'>} $
 * @param {'leading' | 'braced-leading' | 'post-type' | 'continuation' | 'post-type-continuation'} context
 */
function macroAttributeRule($, context) {
  const name = field('name', $.identifier);
  const ordinary = seq(name, field('arguments', alias($._macro_attribute_argument_list, $.argument_list)));
  const braced = seq(
    sym('_braced_function_attribute_start'),
    name,
    field('arguments', alias(sym('_braced_macro_attribute_argument_list'), $.argument_list))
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

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'compound_statement' | 'expression_statement' | 'if_statement' | 'defer_statement' | 'switch_statement' | 'do_statement' | 'while_statement' | 'for_statement' | 'return_statement' | 'break_statement' | 'continue_statement' | 'goto_statement' | 'seh_try_statement' | 'seh_leave_statement'>} $
 * @param {boolean} includeCompound
 */
function unlabeledStatements($, includeCompound = true) {
  return [
    ...(includeCompound ? [$.compound_statement] : []),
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
    $.seh_leave_statement,
  ];
}

/** @param {import('@willbooster/web-tree-sitter/dsl').Rule} argument */
function macroAttributeArgumentList(argument) {
  return seq('(', optional(argument), repeat(seq(',', optional(argument))), ')');
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'expression' | 'parameter_declaration' | 'type_descriptor' | '_preproc_number' | 'number_literal' | 'compound_statement' | 'initializer_pair' | 'initializer_list'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule | false} [type] The type argument form, or `false` for none.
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
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_specifier_annotation' | 'type_qualifier' | 'attribute_specifier' | '_abstract_declarator' | 'type_specifier' | 'abstract_pointer_declarator' | 'abstract_array_declarator' | 'abstract_parenthesized_declarator'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} [unambiguousType]
 */
function typeDescriptorRule($, unambiguousType) {
  const type = field('type', $.type_specifier);
  const modifier = choice($.type_qualifier, $.attribute_specifier, $._specifier_annotation);
  const declarator = field('declarator', optional($._abstract_declarator));
  if (!unambiguousType) return seq(repeat(modifier), type, repeat(modifier), declarator);
  return choice(
    seq(field('type', unambiguousType), declarator),
    seq(repeat1(modifier), type, repeat(modifier), declarator),
    seq(type, repeat1(modifier), declarator),
    seq(type, field('declarator', alias(sym('_macro_pointer_chain'), $.abstract_pointer_declarator))),
    prec.dynamic(-2, seq(type, field('declarator', $._abstract_declarator)))
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'attribute_specifier' | 'attribute_declaration' | 'ms_declspec_modifier' | '_specifier_annotation' | '_type_identifier' | 'field_declaration_list'>} $
 * @param {string} keyword
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} anonymous
 */
function aggregateSpecifier($, keyword, anonymous) {
  const modifier = choice(
    $.attribute_specifier,
    $.attribute_declaration,
    $.ms_declspec_modifier,
    $._specifier_annotation
  );
  const name = field('name', $._type_identifier);
  const body = field('body', $.field_declaration_list);
  const named = seq(keyword, repeat(modifier), name);
  /** @param {import('@willbooster/web-tree-sitter/dsl').Rule} specifier */
  const attributed = (specifier) => prec.right(seq(specifier, optional($.attribute_specifier)));
  return choice(
    anonymous,
    prec.right(seq(anonymous, $.attribute_specifier)),
    attributed(seq(keyword, repeat1(modifier), body)),
    // Keep a bare return type and a conditional struct definition in conflict until the directive's body distinguishes them.
    ...(keyword === 'struct'
      ? [
          named,
          prec.dynamic(-1, seq(named, $.attribute_specifier)),
          attributed(seq(named, body)),
          seq(named, alias(sym('_conditional_struct_body'), sym('preproc_ifdef'))),
          seq(named, alias(sym('_conditional_base'), sym('preproc_ifdef')), body),
        ]
      : [attributed(seq(named, optional(body)))])
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'struct_specifier' | 'union_specifier' | 'enum_specifier' | 'typeof_specifier' | 'bit_int_specifier' | 'atomic_type_specifier' | 'primitive_type' | 'macro_type_specifier' | '_type_identifier'>} $
 * @param {import('@willbooster/web-tree-sitter/dsl').RuleOrLiteral} sized
 */
function typeSpecifier($, sized) {
  return choice(
    nonIdentifierTypeSpecifier(sized),
    $.macro_type_specifier,
    $._type_identifier,
    prec.dynamic(-1, alias('thread_local', sym('type_identifier')))
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').RuleOrLiteral} sized
 */
function nonIdentifierTypeSpecifier(sized) {
  return choice(
    ...parenthesizedTypeSpecifiers(),
    sym('primitive_type'),
    ...taggedTypes(),
    alias(sized, sym('sized_type_specifier'))
  );
}

function unsizedTypes() {
  return [sym('_parenthesized_type_specifier'), ...taggedTypes(), sym('primitive_type')];
}

function taggedTypes() {
  return [sym('enum_specifier'), sym('union_specifier'), sym('struct_specifier')];
}

/**
 * The statement of an if header or `else`. A conditional group can choose it, or end before it.
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_single_statement' | '_declaration_directive'>} $
 * @param {(body: import('@willbooster/web-tree-sitter/dsl').Rule) => import('@willbooster/web-tree-sitter/dsl').Rule} wrap
 */
function guardedArm($, wrap) {
  return choice(sym('_guarded_arm_end'), seq(repeat($._declaration_directive), wrap(conditionalStatement($))));
}

/** @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_single_statement'>} $ */
function conditionalStatement($) {
  return choice($._single_statement, sym('preproc_if'), sym('preproc_ifdef'));
}

function parenthesizedTypeSpecifiers() {
  return ['typeof_specifier', 'bit_int_specifier', 'atomic_type_specifier'].map((name) => sym(name));
}

/** @param {string} context */
function conditionalForms(context) {
  return ['preproc_if', 'preproc_ifdef'].map((form) => alias(sym(form + '_in_' + context), sym(form)));
}

/**
 *
 * @param {string} suffix
 *
 * @param {import('@willbooster/web-tree-sitter/dsl').RuleBuilder<string>} content
 *
 * @param {number} precedence
 * @param {boolean | 'required'} repeatContent
 * @param {(command: string) => import('@willbooster/web-tree-sitter/dsl').AliasRule} opener Creates the `#if`, `#ifdef`, and
 *   `#ifndef` tokens; the scanner emits a distinct opener for a conditional group that a grammar context recognizes
 *   before it reaches the group's content.
 *
 * @returns {import('@willbooster/web-tree-sitter/dsl').RuleBuilders<string, string>}
 */
function preprocIf(suffix, content, precedence = 0, repeatContent = true, opener = preprocessor) {
  const branch = repeatContent === 'required' ? undefined : repeatContent ? repeat : optional;
  /** @param {Parameters<typeof content>[0]} $ */
  const items = ($) => (branch ? branch(content($)) : content($));
  function alternativeBlock() {
    const ordinary = alternatives();
    return suffix === '_in_statement' || suffix === '_in_if_alternative'
      ? choice(ordinary, seq(sym('_alternative_else_start'), alternatives('_in_if_alternative')))
      : ordinary;
  }
  /** @param {string} [context] */
  function alternatives(context = suffix) {
    return field(
      'alternative',
      choice(
        ...['preproc_else', 'preproc_elif', 'preproc_elifdef'].map((name) =>
          context ? alias(sym(name + context), sym(name)) : sym(name)
        )
      )
    );
  }

  return {
    // `#if` and `#ifdef`, and `#elif` and `#elifdef`, differ only in their first line.
    ['_preproc_group' + suffix]: ($) => seq(items($), optional(alternativeBlock()), preprocessor('endif')),

    ['_preproc_branch' + suffix]: ($) =>
      choice(
        seq(branch === repeat ? repeat1(content($)) : content($), optional(alternativeBlock())),
        alternativeBlock()
      ),

    ['preproc_if' + suffix]: () =>
      prec(
        precedence,
        seq(
          opener('if'),
          field('condition', sym('_preproc_expression')),
          alias(token(/\r\n?|\n\r?/), '\n'),
          sym('_preproc_group' + suffix)
        )
      ),

    ['preproc_ifdef' + suffix]: () =>
      prec(
        precedence,
        seq(choice(opener('ifdef'), opener('ifndef')), field('name', sym('identifier')), sym('_preproc_group' + suffix))
      ),

    ['preproc_else' + suffix]: ($) => prec(precedence, seq(preprocessor('else'), items($))),

    ['preproc_elif' + suffix]: () =>
      prec(
        precedence,
        seq(
          preprocessor('elif'),
          field('condition', sym('_preproc_expression')),
          alias(token(/\r\n?|\n\r?/), '\n'),
          optional(sym('_preproc_branch' + suffix))
        )
      ),

    ['preproc_elifdef' + suffix]: () =>
      prec(
        precedence,
        seq(
          choice(preprocessor('elifdef'), preprocessor('elifndef')),
          field('name', sym('identifier')),
          optional(sym('_preproc_branch' + suffix))
        )
      ),
  };
}

/**
 * Creates the `#if` and `#ifdef` groups that hold only the opening or closing brace line of a linkage specification.
 *
 * @param {import('@willbooster/web-tree-sitter/dsl').RuleBuilder<string>} content
 * @param {'open' | 'close'} kind
 *
 * @returns {import('@willbooster/web-tree-sitter/dsl').RuleBuilders<string, string>}
 */
function linkageGuards(content, kind) {
  return {
    ['preproc_if_in_linkage_' + kind]: ($) =>
      seq(
        preprocessor('if'),
        field('condition', sym('_preproc_expression')),
        alias(token(/\r\n?|\n\r?/), '\n'),
        content($),
        preprocessor('endif')
      ),
    ['preproc_ifdef_in_linkage_' + kind]: ($) =>
      seq(
        choice(preprocessor('ifdef'), preprocessor('ifndef')),
        field('name', sym('identifier')),
        content($),
        preprocessor('endif')
      ),
  };
}

/**
 * A complete value, which can also start with groups that supply its first operands.
 *
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'expression'>} $
 */
function guardedValue($) {
  return choice($.expression, alias(sym('_guarded_value'), sym('binary_expression')));
}

/** A group with only comments or directives like itself. */
function emptyDirective() {
  return choice(...conditionalForms('empty_value'));
}

/** A group that starts with the operator after the operand before it. */
function suffixDirective() {
  return seq(sym('_operand_group_start'), choice(...conditionalForms('logical_suffix')));
}

/** A group that ends with the operator before the operand after it. */
function prefixDirective() {
  return seq(sym('_operand_group_start'), choice(...conditionalForms('logical_prefix')));
}

/**
 * Creates a preprocessing directive token.
 *
 * @param {string} command
 *
 * @returns {import('@willbooster/web-tree-sitter/dsl').AliasRule}
 */
function preprocessor(command) {
  return alias(sym('_preproc_' + command), '#' + command);
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} rule
 *
 * @returns {import('@willbooster/web-tree-sitter/dsl').ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} rule
 *
 * @returns {import('@willbooster/web-tree-sitter/dsl').SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

/**
 * @template {import('@willbooster/web-tree-sitter/dsl').GrammarSchema<string>} Schema
 * @param {Schema} schema
 * @returns {Schema & import('@willbooster/web-tree-sitter/dsl').GrammarSchema<import('./src/grammarRuleNames').GrammarRuleName>}
 */
function prepareCGrammar(schema) {
  const handled = new Set([
    ...keywordStrings(schema.grammar.rules._header_token_keyword),
    ...keywordStrings(schema.grammar.rules._header_if_keyword),
    ...primitiveTypeKeywords,
    'sizeof',
    '_Generic',
  ]);
  const words = [...new Set(keywordStrings(schema))].filter(
    (word) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(word) && !handled.has(word)
  );
  schema.grammar.rules._header_extra_token_keyword = choice(...words);
  return assertMacroCaseIdentifierSpellsNoKeyword(schema);
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').Rule} statement
 * @param {'single_case' | 'statement'} context
 */
function labeledStatement(statement, context) {
  return prec.right(
    seq(
      field('label', sym('_statement_identifier')),
      ':',
      optional(choice(blockDeclaration(), statement, ...conditionalForms(context)))
    )
  );
}

function blockDeclaration() {
  return choice(
    alias(sym('_statement_declaration'), sym('declaration')),
    alias(sym('_statement_type_definition'), sym('type_definition'))
  );
}

/**
 * @param {import('@willbooster/web-tree-sitter/dsl').GrammarSymbols<'_parameter_annotation_marker' | '_nonconditional_directive' | '_non_macro_declaration_modifiers' | '_parameter_annotation_type' | '_parameter_macro_case_type' | '_declaration_modifiers' | 'macro_specifier' | '_known_parameter_initial' | '_leading_macro_call_expression' | '_visible_annotation_call' | '_later_macro_call_expression' | '_known_parameter_call' | '_confirmed_type' | '_confirmed_parameter_macro_case_type' | '_non_identifier_type_specifier' | 'call_expression'>} $
 * @param {boolean} allowCall
 */
function markedParameterSpecifiers($, allowCall) {
  const marker = $._parameter_annotation_marker;
  const gap = repeat($._nonconditional_directive);
  const group = alias(sym('_parameter_modifier_group'), sym('preproc_parameter_group'));
  const item = choice(marker, $._non_macro_declaration_modifiers, group);
  const prefix = repeat(seq(choice($._non_macro_declaration_modifiers, group), gap));
  const call = choice(
    alias($._later_macro_call_expression, $.call_expression),
    alias(sym('_known_post_type_call'), $.call_expression)
  );
  const callItem = choice(item, call);
  const first = [$.macro_specifier, alias($._known_parameter_initial, $.macro_specifier)];
  if (allowCall) first.push(alias($._leading_macro_call_expression, $.call_expression));
  else first.push(alias($._known_parameter_call, $.call_expression));
  return choice(
    seq(
      prefix,
      field('type', $._non_identifier_type_specifier),
      repeat(seq(gap, $._non_macro_declaration_modifiers)),
      gap,
      choice(seq(group, repeat(seq(gap, item)), gap, marker), seq(marker, repeat(seq(gap, item)), gap, group)),
      repeat(seq(gap, item))
    ),
    seq(
      repeat(seq(choice($._declaration_modifiers, group), gap)),
      choice(
        alias($._leading_macro_call_expression, $.call_expression),
        alias($._visible_annotation_call, $.call_expression),
        seq(
          choice($.macro_specifier, alias($._known_parameter_initial, $.macro_specifier)),
          gap,
          repeat(seq(item, gap)),
          call
        )
      ),

      gap,
      repeat(seq(callItem, gap)),
      field(
        'type',
        choice(
          $._non_identifier_type_specifier,
          prec.dynamic(ANNOTATED_TYPE_PRECEDENCE, choice($._confirmed_type, $._confirmed_parameter_macro_case_type))
        )
      ),
      repeat(seq(gap, choice(item, call)))
    ),
    seq(
      prefix,
      field('type', choice($._confirmed_type, $._non_identifier_type_specifier)),
      repeat(seq(gap, item)),
      gap,
      call,
      repeat(seq(gap, choice(item, call)))
    ),
    seq(
      prefix,
      field('type', $._parameter_annotation_type),
      repeat(seq(gap, choice($._non_macro_declaration_modifiers, group))),
      repeat1(seq(gap, marker)),
      repeat(seq(gap, item))
    ),
    prec.dynamic(
      2,
      seq(
        repeat($._declaration_modifiers),
        choice(...first),
        gap,
        repeat(seq(choice(prec.dynamic(1, marker), $._non_macro_declaration_modifiers, group), gap)),
        field('type', choice($._parameter_macro_case_type, $._parameter_annotation_type)),
        repeat(seq(gap, item))
      )
    )
  );
}
