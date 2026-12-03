import fs from 'node:fs';
import path from 'node:path';

import { Language, type Node, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { collectCaptures } from '../helpers/ast.ts';

const wasmPath = path.join(import.meta.dirname, '../../tree-sitter-c.wasm');

test.each([
  ['int *value', '(1)', '*value'],
  ['int value', '1', 'value'],
  ['int *deprecated_value', '"use replacement"', '*deprecated_value'],
  ...['R', 'LR', 'uR', 'UR', 'u8R'].flatMap((prefix) =>
    [prefix, prefix.split('').join('\\\n') + '\\\n'].map((encoding) => [
      'int *raw_value',
      `${encoding}"tag(a " (b) {c})tag"`,
      '*raw_value',
    ])
  ),
  ['int label', 'u8"label"', 'label'],
  ['int letter', "L'x'", 'letter'],
  ['int versioned', '7.56.0', 'versioned'],
  ['int empty_slots', ', 1, ,', 'empty_slots'],
  ['int fractional', '.5', 'fractional'],
])(
  'retains the declarator and following declarations after a trailing annotation: %s',
  async (prefix, argument, declarator) => {
    await Parser.init();
    const parser = new Parser().setLanguage(await Language.load(wasmPath));
    const source = `#define ATTR(...)\n${prefix} ATTR(${argument});\ntypedef void (*saved_t)(int);\nint after(void) { return 0; }\n`;
    const tree = parser.parse(source)!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      const declaration = tree.rootNode.descendantsOfType('declaration')[0]!;
      expect(declaration.childForFieldName('type')?.text).toBe('int');
      expect(declaration.childForFieldName('declarator')?.firstNamedChild?.text).toBe(declarator);
      const attribute = declaration.descendantsOfType('attribute_specifier')[0]!;
      expect(attribute.childForFieldName('name')?.text).toBe('ATTR');
      expect(attribute.childForFieldName('name')?.childCount).toBe(0);
      expect(attribute.childForFieldName('arguments')?.text).toBe(`(${argument})`);
      expect(source.slice(attribute.startIndex, attribute.endIndex)).toBe(`ATTR(${argument})`);
      expect(tree.rootNode.descendantsOfType('type_definition').map((node) => node.text)).toEqual([
        'typedef void (*saved_t)(int);',
      ]);
      expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toEqual([
        'int after(void) { return 0; }',
      ]);
    } finally {
      tree.delete();
      parser.delete();
    }
  }
);

test('keeps declaration names and parameter types distinct from trailing annotations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `typedef int options_t;
#define EMPTY
#define PARAM_NOTE(...)
struct Entry { int *member EMPTY [[maybe_unused]]; };
typedef int *handle_t EMPTY [[maybe_unused]];
int *create(options_t *, const char **argv EMPTY, int (count) __attribute__((unused)) EMPTY, int *EMPTY PARAM_NOTE(k + 1), int *PARAM_NOTE);
int *create_int(int);
int *create_void(void);
int *factory(int (*callback)(int));
int literal_type(typeof(R"(type)") value);
int run(int value) { return callback(value); }
`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('attribute_specifier').map((node) => node.text)).toEqual([
      '__attribute__((unused))',
    ]);
    expect(
      tree.rootNode.descendantsOfType('function_declarator').map((node) => node.childForFieldName('declarator')?.text)
    ).toEqual(['create', 'create_int', 'create_void', 'factory', '(*callback)', 'literal_type', 'run']);
    expect(tree.rootNode.descendantsOfType('field_declaration')[0]?.childForFieldName('declarator')?.text).toBe(
      '*member'
    );
    expect(tree.rootNode.descendantsOfType('type_definition').at(-1)?.childForFieldName('declarator')?.text).toBe(
      '*handle_t'
    );
    expect(
      tree.rootNode
        .descendantsOfType('parameter_declaration')
        .slice(1, 3)
        .map((param) => param.childForFieldName('declarator')?.text)
    ).toEqual(['**argv', '(count)']);
    const parameters = tree.rootNode.descendantsOfType('parameter_declaration');
    expect(parameters[3]?.childForFieldName('declarator')?.type).toBe('abstract_pointer_declarator');
    expect(parameters[4]?.childForFieldName('declarator')?.childForFieldName('declarator')?.text).toBe('PARAM_NOTE');
    expect(tree.rootNode.descendantsOfType('type_identifier').some((node) => node.text === 'options_t')).toBe(true);
    expect(tree.rootNode.descendantsOfType('call_expression').map((node) => node.text)).toEqual([
      'PARAM_NOTE(k + 1)',
      'callback(value)',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains the complete definition when a trailing macro precedes its body', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `#define BARE
#define ATTR(...)
void *do_stuff(int arg1) BARE ATTR(1) { return 0; }
typedef int saved_t;
int after(void) { return 0; }
`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toEqual([
      'void *do_stuff(int arg1) BARE ATTR(1) { return 0; }',
      'int after(void) { return 0; }',
    ]);
    expect(tree.rootNode.descendantsOfType('type_definition').map((node) => node.text)).toEqual([
      'typedef int saved_t;',
    ]);
    const definition = tree.rootNode.descendantsOfType('function_definition')[0]!;
    expect(definition.descendantsOfType('parameter_declaration')[0]?.childForFieldName('declarator')?.text).toBe(
      'arg1'
    );
    expect(definition.childForFieldName('body')?.text).toBe('{ return 0; }');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps parameter-list wrappers available instead of treating them as trailing annotations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = fs.readFileSync(path.join(import.meta.dirname, '../fixtures/wrappedParameterMacros.c'), 'utf8');
  const tree = parser.parse(source)!;
  try {
    expect(
      tree.rootNode
        .descendantsOfType('attribute_specifier')
        .some((node) => node.childForFieldName('name')?.text === 'PARAMS')
    ).toBe(false);
    expect(
      tree.rootNode
        .descendantsOfType('type_definition')
        .some((node) => node.descendantsOfType('type_identifier').some((name) => name.text === 'saved_t'))
    ).toBe(true);
    expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toEqual([
      'int after(void) { return 0; }',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps array names and initializers around bare annotations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `#define HIDDEN
#define NOTE(...)
#define FLAG __attribute__((unused))
extern const char messages[] HIDDEN;
int items[2] HIDDEN NOTE(N) = {0};
int *known HIDDEN FLAG FLAG HIDDEN NOTE(8);
int after(void) { return 0; }
`;
  const tree = parser.parse(source)!;
  try {
    const declaration = tree.rootNode.descendantsOfType('declaration')[0]!;
    expect(declaration.childForFieldName('declarator')?.text).toBe('messages[] HIDDEN');
    expect(declaration.descendantsOfType('array_declarator')[0]?.childForFieldName('declarator')?.text).toBe(
      'messages'
    );
    const initialized = tree.rootNode.descendantsOfType('init_declarator')[0]!;
    expect(initialized.childForFieldName('declarator')?.text).toBe('items[2] HIDDEN NOTE(N)');
    expect(initialized.childForFieldName('value')?.text).toBe('{0}');
    const known = tree.rootNode.descendantsOfType('declaration').at(-1)?.childForFieldName('declarator');
    expect(known?.firstNamedChild?.text).toBe('*known');
    expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toEqual([
      'int after(void) { return 0; }',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('preserves annotation name ranges and following captures', async () => {
  await Parser.init();
  const language = await Language.load(wasmPath);
  const parser = new Parser().setLanguage(language);
  const source =
    'int /* type */ *value ATTR /* note */ ((1));\ntypedef void (*saved_t)(int);\nint after(void) { return 0; }\n';
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const attribute = tree.rootNode.descendantsOfType('attribute_specifier')[0]!;
    const name = attribute.childForFieldName('name')!;
    expect(name.text).toBe('ATTR');
    expect(name.childCount).toBe(0);
    expect(source.slice(name.startIndex, name.endIndex)).toBe('ATTR');
    expect(collectCaptures(tree.rootNode, visitTrailingRoles).map(({ name: kind, node }) => [kind, node.text])).toEqual(
      [
        ['type', 'int'],
        ['object', '*value'],
        ['annotation', 'ATTR'],
        ['arguments', '((1))'],
        ['typedef', '(*saved_t)(int)'],
        ['function', 'after(void)'],
      ]
    );
  } finally {
    tree.delete();
    parser.delete();
  }
});

test.each(['Δ', String.raw`\u03B1`])('keeps the physical annotation name as an identifier leaf: %s', async (name) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const attributed = `next[2] KEEP ${name}(${name}Size) KEEP [[gnu::unused]] ${name}(extra) __attribute__((used)) KEEP`;
  const source = `#define KEEP __attribute__((unused))\n#define ${name}(...)\nint *value ${name}((1));\nint ${attributed} = {1};\nint after(void) { return 0; }\n`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const annotation = tree.rootNode.descendantsOfType('attribute_specifier')[0]!;
    const identifier = annotation.childForFieldName('name')!;
    expect(identifier.type).toBe('identifier');
    expect(identifier.childCount).toBe(0);
    expect(identifier.text).toBe(name);
    expect(source.slice(identifier.startIndex, identifier.endIndex)).toBe(name);
    const initialized = tree.rootNode.descendantsOfType('init_declarator')[0]!;
    expect(initialized.childForFieldName('declarator')?.text).toBe(attributed);
    expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toEqual([
      'int after(void) { return 0; }',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test.each([
  ['defined', 'ATTR'],
  ['size_t', 'ATTR'],
  ['value', 'size_t'],
  ['value', 'NULL'],
  ['value', 'offsetof'],
  ['value', 'alignas', '(CACHE_LINE) __attribute__((used))'],
  ['value', '__declspec', '(align(32)) __attribute__((used))'],
])('accepts contextual words in object and annotation positions: %s %s', async (object, annotation, suffix = '(1)') => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `#define ${annotation}(...)\nint ${object} ${annotation}${suffix};\nint after(void) { return 0; }\n`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const declaration = tree.rootNode.descendantsOfType('declaration')[0]!;
    expect(declaration.childForFieldName('declarator')?.firstNamedChild?.text).toBe(object);
    const attribute = declaration.descendantsOfType('attribute_specifier')[0]!;
    expect(attribute.childForFieldName('name')?.text).toBe(annotation);
    expect(attribute.childForFieldName('name')?.childCount).toBe(0);
    expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toEqual([
      'int after(void) { return 0; }',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps named objects before braced annotations in typedef and inferred declarations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const tree = parser.parse(`#define NOTE(...) __attribute__((aligned(32)))
#define TAIL(...) __attribute__((unused))
#define FLAG __attribute__((unused))
#define EMPTY /* no tokens */ // marker
#define SECTION(name) __attribute__((section(#name)))
typedef int T;
int NOTE(int (*callback)(int) TAIL(3), {0}) prefixed = 8;
T global NOTE({0}) __attribute__((used)) = 1;
T const EMPTY FLAG typed_marker __attribute__((used)) = 26;
T (objects[2]) FLAG __attribute__((used)) = {0};
static int counters SECTION(.data.metrics) __attribute__((used)) = 17;
static int path SECTION(nested(old\\tools)) __attribute__((used)) = 18;
int externalized FLAG EXTERNAL __attribute__((unused)) = 21;
int size_t[2] __attribute__((unused)) = {0};
int (*uint32_t)(void) __attribute__((unused)) = 0;
unsigned long typed NOTE(int (*callback)(void) FLAG) __attribute__((used)) NOTE(int result(int arg)) = 7;
auto repeated ${'NOTE(ALIGNMENT) '.repeat(8)}= 4;
auto _Atomic callback_arg NOTE(int (*(*callback)(void))(void)) __attribute__((used)) = 5;
auto (wrapped [[maybe_unused]]) NOTE(int (*(*callback)(void))(void)) __attribute__((used)) = 6;
#if 1
const auto inferred NOTE(ALIGNMENT) __attribute__((unused)) NOTE({0}) NOTE(0) = 3;
#endif
void f(void) {
  auto local NOTE({0}) __attribute__((unused)) = 2;
  auto EMPTY counter EMPTY FLAG __attribute__((unused)) = 19;
  auto FLAG (prefixed_counter) EMPTY __attribute__((unused)) = 22;
  auto EMPTY bare = 23;
  auto FLAG ((grouped_bare)) = 24;
  auto EMPTY ((bracketed_name [[maybe_unused]])) = 25;
  auto ((EMPTY grouped_name EMPTY [[maybe_unused]])) __attribute__((unused)) = 27;
  auto EMPTY T EMPTY (marked_item) EMPTY __attribute__((unused)) = 20;
  auto __attribute__((aligned(1\\\n'6))) spliced NOTE(ALIGNMENT) __attribute__((unused)) = 9;
  auto size_t NOTE(32) __attribute__((unused)) = 10;
  auto ptrdiff_t [[gnu::aligned(16)]] [[maybe_unused]] = 14;
  auto bracketed NOTE(.data{[hot}]) [[gnu::unused]] = 18;
  typedef int uint32_t;
  auto uint32_t [[gnu::unused]] word NOTE(32) __attribute__((unused)) = 11;
  auto uint32_t empty_marked ${'EMPTY '.repeat(8)}__attribute__((unused)) = 16;
  auto T named __attribute__((unused)) = 12;
  auto __attribute__((unused)) T grouped_type __attribute__((unused)) = 13;
  auto T __attribute__((unused)) marked FLAG NOTE(32) __attribute__((unused)) = 15;
  auto T __attribute__((unused)) *EMPTY FLAG ptr FLAG NOTE(32) __attribute__((unused)) = 0;
  auto T const ((*qualified_ptr)) FLAG NOTE(8) __attribute__((unused)) = 0;
  auto T array[1] NOTE(32) __attribute__((unused)) = {0};
}`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(
      tree.rootNode.descendantsOfType('init_declarator').map((init) => {
        let declarator = init.childForFieldName('declarator');
        while (declarator?.type === 'attributed_declarator') declarator = declarator.firstNamedChild;
        return [init.parent?.childForFieldName('type')?.text, declarator?.text, init.childForFieldName('value')?.text];
      })
    ).toEqual([
      ['int', 'prefixed', '8'],
      ['T', 'global', '1'],
      ['T', 'typed_marker', '26'],
      ['T', '(objects[2])', '{0}'],
      ['int', 'counters', '17'],
      ['int', 'path', '18'],
      ['int', 'externalized', '21'],
      ['int', 'size_t[2]', '{0}'],
      ['int', '(*uint32_t)(void)', '0'],
      ['unsigned long', 'typed', '7'],
      [undefined, 'repeated', '4'],
      [undefined, 'callback_arg', '5'],
      [undefined, '(wrapped [[maybe_unused]])', '6'],
      [undefined, 'inferred', '3'],
      [undefined, 'local', '2'],
      [undefined, 'counter', '19'],
      [undefined, '(prefixed_counter)', '22'],
      [undefined, 'bare', '23'],
      [undefined, '((grouped_bare))', '24'],
      [undefined, '((bracketed_name [[maybe_unused]]))', '25'],
      [undefined, '((EMPTY grouped_name EMPTY [[maybe_unused]]))', '27'],
      ['T', '(marked_item)', '20'],
      [undefined, 'spliced', '9'],
      [undefined, 'size_t', '10'],
      [undefined, 'ptrdiff_t', '14'],
      [undefined, 'bracketed', '18'],
      ['uint32_t', 'word', '11'],
      ['uint32_t', 'empty_marked', '16'],
      ['T', 'named', '12'],
      ['T', 'grouped_type', '13'],
      ['T', 'marked', '15'],
      ['T', '*EMPTY FLAG ptr', '0'],
      ['T', '((*qualified_ptr))', '0'],
      ['T', 'array[1]', '{0}'],
    ]);
    const section = tree.rootNode
      .descendantsOfType('attribute_specifier')
      .find((node) => node.childForFieldName('name')?.text === 'SECTION');
    expect(section?.childForFieldName('arguments')?.firstNamedChild?.text).toBe('.data.metrics');
    const typed = tree.rootNode
      .descendantsOfType('attributed_declarator')
      .find((node) => node.firstNamedChild?.text === 'typed');
    expect(
      typed
        ?.descendantsOfType('argument_list')
        .flatMap((args) =>
          args.namedChildren
            .filter((arg) => arg.type === 'parameter_declaration')
            .map((arg) => arg.childForFieldName('declarator')?.text)
        )
    ).toEqual(['(*callback)(void)', 'result(int arg)']);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('preserves post-type prototypes and pragma extras outside the object annotation route', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `#define ATTR(...)
long int ATTR(1) f(void);
int const ATTR(1) qualified(void);
int volatile ATTR(1) volatile_value(void);
int _Atomic ATTR(1) atomic_value(void);
int extern ATTR(1) external_value(void);
int value _Pragma("pack(1)");
int second _Pragma("a") _Pragma("b");
int after(void) { return 0; }
`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(
      tree.rootNode.descendantsOfType('function_declarator').map((node) => node.childForFieldName('declarator')?.text)
    ).toEqual(['f', 'qualified', 'volatile_value', 'atomic_value', 'external_value', 'after']);
    expect(tree.rootNode.descendantsOfType('pragma_operator').map((node) => node.text)).toEqual([
      '_Pragma("pack(1)")',
      '_Pragma("a")',
      '_Pragma("b")',
    ]);
    expect(
      tree.rootNode.descendantsOfType('attribute_specifier').map((node) => node.childForFieldName('name')?.text)
    ).toEqual(['ATTR', 'ATTR', 'ATTR', 'ATTR', 'ATTR']);
    expect(
      tree.rootNode.descendantsOfType('declaration').map((node) => node.childForFieldName('declarator')?.text)
    ).toEqual([
      'f(void)',
      'qualified(void)',
      'volatile_value(void)',
      'atomic_value(void)',
      'external_value(void)',
      'value',
      'second',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test.each(['\\\n', '\\\r\n'])(
  'accepts a physical continuation after first and subsequent annotation names: %j',
  async (splice) => {
    await Parser.init();
    const parser = new Parser().setLanguage(await Language.load(wasmPath));
    const source = `#define ATTR(...)\nint *first ATTR${splice}((1));\nint *second ATTR(1) ATTR${splice}((1));\nint after(void) { return 0; }\n`;
    const tree = parser.parse(source)!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      expect(
        tree.rootNode
          .descendantsOfType('declaration')
          .map((node) => node.childForFieldName('declarator')?.firstNamedChild?.text)
      ).toEqual(['*first', '*second']);
      expect(tree.rootNode.descendantsOfType('attribute_specifier').map((node) => node.text)).toEqual([
        `ATTR${splice}((1))`,
        'ATTR(1)',
        `ATTR${splice}((1))`,
      ]);
      expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toEqual([
        'int after(void) { return 0; }',
      ]);
    } finally {
      tree.delete();
      parser.delete();
    }
  }
);

test('preserves GNU assembly labels and their fields beside trailing object annotations', async () => {
  await Parser.init();
  const language = await Language.load(wasmPath);
  const parser = new Parser().setLanguage(language);
  const source = `#define LINK_NAME "renamed"
#define LABEL(x) #x
#define DECL_LABEL(name, ...) #name
#define EMPTY
#define ATTR(...) __attribute__((unused))
int foo __asm__("bar");
int *baz asm("qux");
int a2 __asm("x");
auto value __asm__(LINK_NAME) __attribute__((used)) = 1;
int second asm(LABEL(.L) DECL_LABEL(second, .L♥)) __attribute__((used)) = 2;
static int head [[gnu::used]] = 4, (fourth [[gnu::used]]) __asm__(LABEL(fourth)) = 5;
int third EMPTY asm(DECL_LABEL(third, int (*callback)(int))) __attribute__((used)) = 3;
int annotated ATTR(.5);
int after(void) { return 0; }
`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const codes = tree.rootNode
      .descendantsOfType('gnu_asm_expression')
      .map((node) => node.childForFieldName('assembly_code'));
    expect(codes.map((code) => [code?.type, code?.text])).toEqual([
      ['string_literal', '"bar"'],
      ['string_literal', '"qux"'],
      ['string_literal', '"x"'],
      ['identifier', 'LINK_NAME'],
      ['concatenated_string', 'LABEL(.L) DECL_LABEL(second, .L♥)'],
      ['call_expression', 'LABEL(fourth)'],
      ['call_expression', 'DECL_LABEL(third, int (*callback)(int))'],
    ]);
    const named = tree.rootNode
      .descendantsOfType('init_declarator')
      .find((init) => init.childForFieldName('value')?.text === '5');
    expect(named?.childForFieldName('declarator')?.text).toBe('(fourth [[gnu::used]]) __asm__(LABEL(fourth))');
    const signature = codes.at(-1)?.childForFieldName('arguments')?.namedChildren[1];
    expect(signature?.childForFieldName('declarator')?.text).toBe('(*callback)(int)');
    expect(tree.rootNode.descendantsOfType('gnu_asm_expression').map((node) => node.text)).toEqual([
      '__asm__("bar")',
      'asm("qux")',
      '__asm("x")',
      '__asm__(LINK_NAME)',
      'asm(LABEL(.L) DECL_LABEL(second, .L♥))',
      '__asm__(LABEL(fourth))',
      'asm(DECL_LABEL(third, int (*callback)(int)))',
    ]);
    expect(tree.rootNode.descendantsOfType('attribute_specifier').map((node) => node.text)).toEqual([
      '__attribute__((used))',
      '__attribute__((used))',
      '__attribute__((used))',
      'ATTR(.5)',
    ]);
    expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toEqual([
      'int after(void) { return 0; }',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('preserves sized-type prototypes with arbitrary and contextual type names', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `#define TYPE int
#define size_t int
#define ATTR(...)
unsigned TYPE ATTR(1) f(void);
long size_t ATTR(1) g(void);
unsigned value;
int after(void) { return 0; }
`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const declarations = tree.rootNode.descendantsOfType('declaration');
    expect(declarations.map((node) => node.childForFieldName('type')?.text)).toEqual([
      'unsigned TYPE',
      'long size_t',
      'unsigned',
    ]);
    expect(declarations.map((node) => node.childForFieldName('declarator')?.text)).toEqual([
      'f(void)',
      'g(void)',
      'value',
    ]);
    expect(declarations[0]?.childForFieldName('type')?.childForFieldName('type')?.type).toBe('type_identifier');
    expect(declarations[0]?.childForFieldName('type')?.childForFieldName('type')?.text).toBe('TYPE');
    expect(tree.rootNode.descendantsOfType('attribute_specifier').map((node) => node.text)).toEqual([
      'ATTR(1)',
      'ATTR(1)',
    ]);
    expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toEqual([
      'int after(void) { return 0; }',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

function visitTrailingRoles(node: Node, emit: (name: string, target?: Node) => void): void {
  if (node.type === 'attribute_specifier') {
    const name = node.childForFieldName('name');
    const args = node.childForFieldName('arguments');
    if (name?.type === 'identifier' && args?.isNamed) {
      emit('annotation', name);
      emit('arguments', args);
    }
  } else if (node.type === 'declaration') {
    const type = node.childForFieldName('type');
    const declarator = node.childForFieldName('declarator');
    if (type?.isNamed && declarator?.isNamed) {
      emit('type', type);
      emit('object', declarator.firstNamedChild ?? undefined);
    }
  } else if (node.type === 'type_definition' || node.type === 'function_definition') {
    const declarator = node.childForFieldName('declarator');
    if (declarator?.isNamed) emit(node.type === 'type_definition' ? 'typedef' : 'function', declarator);
  }
}
