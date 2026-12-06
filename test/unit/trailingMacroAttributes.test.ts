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
  ...['R', 'LR', 'uR', 'UR', 'u8R'].map((prefix) => ['int *raw_value', `${prefix}"tag(a " (b) {c})tag"`, '*raw_value']),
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
      expect(declaration.childForFieldName('declarator')?.text).toBe(declarator);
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

test('keeps list separators out of the declarator field', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = 'static int first __attribute__((used)), second __attribute__((unused)) = 2, *third;\nint next;';
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const declarations = tree.rootNode.descendantsOfType('declaration');
    expect(declarations.flatMap((node) => node.childrenForFieldName('declarator').map((child) => child.text))).toEqual([
      'first __attribute__((used))',
      'second __attribute__((unused)) = 2',
      '*third',
      'next',
    ]);
    for (const node of declarations) {
      for (const [index, child] of node.children.entries()) {
        if (child.type === ',' || child.type === ';') expect(node.fieldNameForChild(index)).toBeNull();
      }
    }
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps parameters visible inside grouped and array-returning function definitions', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `typedef char T[7];
int ((grouped(int T))) { return sizeof(T); }
int (*array(
#if WIDE
int T
#else
char T
#endif
))[1] { static int a[1]; a[0] = sizeof(T); return &a; }
int (*attributed(int T))[1] [[vendor::instrument]] { static int a[1]; a[0] = sizeof(T); return &a; }
int conditional(int T)
#if FIRST
{ return sizeof(T); }
#elif SECOND
{ return sizeof(T); }
#else
{ return sizeof(T); }
#endif
int outside(void) { return sizeof(T); }`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const sizes = tree.rootNode.descendantsOfType('sizeof_expression');
    expect(sizes.map((node) => [node.childForFieldName('value')?.text, node.childForFieldName('type')?.text])).toEqual([
      ['(T)', undefined],
      ['(T)', undefined],
      ['(T)', undefined],
      ['(T)', undefined],
      ['(T)', undefined],
      ['(T)', undefined],
      [undefined, 'T'],
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test.each(['', '__extension__ '])('resolves recursive GNU C calls with prefix %j', async (prefix) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `typedef int F;
typedef int (*Fn)(int);
void outer(void) {
  {
    Fn F(int x) {
      int *p = &x;
      ${prefix}F(*p)(x);
      return (Fn)0;
    }
    int x = 1, *p = &x;
    ${prefix}F(*p)(x);
  }
  { typedef int x; ${prefix}F(*p)(x); }
}`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const uses = tree.rootNode.descendantsOfType(['expression_statement', 'declaration']);
    expect(uses.filter((node) => node.text === `${prefix}F(*p)(x);`).map((node) => node.type)).toEqual([
      'expression_statement',
      'expression_statement',
      'declaration',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps ordinary function names and parameter types distinct from trailing annotations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `typedef int options_t;
int *create(options_t *);
int *create_int(int);
int *create_void(void);
int *factory(int (*callback)(int));
int literal_type(typeof(R"(type)") value);
int run(int value) { return callback(value); }
`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('attribute_specifier')).toHaveLength(0);
    expect(
      tree.rootNode.descendantsOfType('function_declarator').map((node) => node.childForFieldName('declarator')?.text)
    ).toEqual(['create', 'create_int', 'create_void', 'factory', '(*callback)', 'literal_type', 'run']);
    expect(tree.rootNode.descendantsOfType('type_identifier').some((node) => node.text === 'options_t')).toBe(true);
    expect(tree.rootNode.descendantsOfType('call_expression').map((node) => node.text)).toEqual(['callback(value)']);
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

test.each([
  ['int values[2]', '', '{1, 2}'],
  ['int values[2]', 'mark_used ', '{1, 2}'],
  ['value_type values', '', '{0}'],
  ['static unsigned int *values', '', '0'],
])('keeps the long annotation and initializer on %s with marker %j', async (declarator, marker, initializer) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const flags = Array.from({ length: 32 }, (_, index) => `(mask & ${index})`).join(' || ');
  const source = `#define ALIGN(n) __attribute__((aligned(n)))
#define mark_used __attribute__((used))
typedef int value_type;
enum { mask = 1 };
${declarator} ${marker}ALIGN(8 << (${flags})) __attribute__((used)) = ${initializer};`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const item = tree.rootNode.descendantsOfType('init_declarator')[0]!;
    const object = item.childForFieldName('declarator')!;
    expect(object.descendantsOfType('identifier')[0]?.text).toBe('values');
    expect(object.descendantsOfType('call_expression')[0]?.childForFieldName('arguments')?.text).toBe(
      `(8 << (${flags}))`
    );
    expect(item.childForFieldName('value')?.text).toBe(initializer);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains the array name and its trailing bare marker', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = '#define HIDDEN\nextern const char messages[] HIDDEN;\nint after(void) { return 0; }\n';
  const tree = parser.parse(source)!;
  try {
    const declaration = tree.rootNode.descendantsOfType('declaration')[0]!;
    const object = declaration.childForFieldName('declarator')!;
    expect(tree.rootNode.hasError).toBe(false);
    expect(object.descendantsOfType('array_declarator')[0]?.childForFieldName('declarator')?.text).toBe('messages');
    expect(object.descendantsOfType('macro_specifier')[0]?.text).toBe('HIDDEN');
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
  const source = `#define ${name}(...)\nint *value ${name}((1));\nint after(void) { return 0; }\n`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const annotation = tree.rootNode.descendantsOfType('attribute_specifier')[0]!;
    const identifier = annotation.childForFieldName('name')!;
    expect(identifier.type).toBe('identifier');
    expect(identifier.childCount).toBe(0);
    expect(identifier.text).toBe(name);
    expect(source.slice(identifier.startIndex, identifier.endIndex)).toBe(name);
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
  ['value', 'size_t'],
  ['value', 'NULL'],
  ['value', 'offsetof'],
])('accepts contextual words in object and annotation positions: %s %s', async (object, annotation) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `#define ${annotation}(...)\nint ${object} ${annotation}(1);\nint after(void) { return 0; }\n`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const declaration = tree.rootNode.descendantsOfType('declaration')[0]!;
    expect(declaration.childForFieldName('declarator')?.text).toBe(object);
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
        tree.rootNode.descendantsOfType('declaration').map((node) => node.childForFieldName('declarator')?.text)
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
  const source = `int foo __asm__("bar");
int *baz asm("qux");
int a2 __asm("x");
int annotated ATTR(.5);
int after(void) { return 0; }
`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const assemblyLiterals = tree.rootNode.descendantsOfType('gnu_asm_expression').flatMap((node) => {
      const code = node.childForFieldName('assembly_code');
      return code?.type === 'string_literal' ? [code.text] : [];
    });
    expect(assemblyLiterals).toEqual(['"bar"', '"qux"', '"x"']);
    expect(tree.rootNode.descendantsOfType('gnu_asm_expression').map((node) => node.text)).toEqual([
      '__asm__("bar")',
      'asm("qux")',
      '__asm("x")',
    ]);
    expect(tree.rootNode.descendantsOfType('attribute_specifier').map((node) => node.text)).toEqual(['ATTR(.5)']);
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
      emit('object', declarator);
    }
  } else if (node.type === 'type_definition' || node.type === 'function_definition') {
    const declarator = node.childForFieldName('declarator');
    if (declarator?.isNamed) emit(node.type === 'type_definition' ? 'typedef' : 'function', declarator);
  }
}
