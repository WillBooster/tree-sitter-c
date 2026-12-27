import { Language, type Node, Parser, type Tree } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { collectCaptures, hasSupertype } from '../helpers/ast.ts';

test('keeps directives and parameters separate in conditional lists', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const source = `void f(
#pragma once
#if FEATURE
#pragma GCC diagnostic push
int x
#define MARK 1
#else
long x
#endif
);`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const parameters = tree.rootNode.descendantsOfType('parameter_declaration');
    expect(parameters.map((parameter) => parameter.text)).toEqual(['int x', 'long x']);
    const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
    expect(group.text.startsWith('#if FEATURE')).toBe(true);
    const directives = tree.rootNode.descendantsOfType(['preproc_call', 'preproc_def']);
    expect(directives.map((directive) => directive.text.trim())).toEqual([
      '#pragma once',
      '#pragma GCC diagnostic push',
      '#define MARK 1',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps directives inside conditional parameter declarations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      'long\n#line 50\nx',
      'long *\n#pragma boundary\nx',
      'unsigned\n#line 50\nlong x',
      'long x\n#line 50\n[2]',
    ]) {
      const tree = parser.parse(`int f(
#if WIDE
${parameter}
#else
int x
#endif
) { return 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('parameter_declaration').map((node) => node.text)).toEqual([
          parameter,
          'int x',
        ]);
        const declarator = tree.rootNode.descendantsOfType('parameter_declaration')[0]?.childForFieldName('declarator');
        const name = declarator?.type === 'identifier' ? declarator : declarator?.descendantsOfType('identifier')[0];
        expect(name?.text).toBe('x');
        expect(tree.rootNode.descendantsOfType('preproc_call')).toHaveLength(1);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps grouped conditional parameter names across directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of ['long (\n#line 50\nx)', 'long (\n#pragma boundary\nx)', 'long (*\n#line 50\nx)(void)']) {
      const tree = parser.parse(`int f(\n#if WIDE\n${parameter}\n#else\nint x\n#endif\n) { return 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const first = group.descendantsOfType('parameter_declaration')[0]!;
        expect(
          first
            .childForFieldName('declarator')
            ?.descendantsOfType('identifier')
            .map((node) => node.text)
        ).toEqual(['x']);
        expect(first.descendantsOfType('preproc_call')).toHaveLength(1);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps function suffixes and following declarations across directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const ending of [';', '{ return 0; }']) {
      const source = `int f(void)
#define MARK 1
__attribute__((unused))${ending}
int g(void);`;
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.namedChildren.map((node) => node.type)).toEqual([
          ending === ';' ? 'declaration' : 'function_definition',
          'declaration',
        ]);
        expect(tree.rootNode.namedChildren[1]?.text).toBe('int g(void);');
        expect(tree.rootNode.descendantsOfType('preproc_def')[0]?.text.trim()).toBe('#define MARK 1');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps directive-separated declarators and initializers together', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const source = `int f(void)
#pragma boundary
__attribute__((unused)),
#pragma other
__attribute__((unused)) g(void);
int h(void);
void test(void) {
  int x
#pragma boundary
  __attribute__((unused)) =
#pragma value
  1,
#pragma next
  y = 2;
}`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.namedChildren.map((node) => node.type)).toEqual([
      'declaration',
      'declaration',
      'function_definition',
    ]);
    expect(tree.rootNode.namedChildren[0]!.childrenForFieldName('declarator').map((node) => node.type)).toEqual([
      'function_declarator',
      'function_declarator',
    ]);
    expect(tree.rootNode.descendantsOfType('init_declarator').map((node) => node.text)).toEqual([
      'x\n#pragma boundary\n  __attribute__((unused)) =\n#pragma value\n  1',
      'y = 2',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps implicit-int function definitions together', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [name, parameters, declarations] of [
      ['main', '', ''],
      ['main', 'void', ''],
      ['(f)', 'void', '#pragma GCC diagnostic push'],
      ['((f))', 'int x', '#pragma GCC diagnostic push'],
      ['f', 'int x', ''],
      ['f', 'x', 'char *x;'],
      ['f', 'x', '/* comment */ _Pragma("GCC diagnostic push")'],
      ['f', 'x, y', '_Pragma("GCC diagnostic push")'],
      ['f', 'x', 'int x \\\n;'],
      ['f', 'x', 'int x;\n_Pragma("GCC diagnostic push")'],
      ['f', 'x', 'int x\n#line 42\n;'],
      ['f', 'x', 'int x __attribute__((unused));'],
      ['f', 'x, y', 'int x __attribute__((unused)), y __attribute__((unused));'],
      ['f', 'x, y', 'int x,\n#pragma GCC diagnostic push\ny;'],
      ['f', 'x, y', 'int x\n#pragma GCC diagnostic push\n,y;'],
      ['f', 'x, y', 'int x\n#line 100\n,y;'],
      ['f', 'x, y', 'int x\n#pragma GCC diagnostic push\n;\nint y;'],
      ['main', 'argc, argv', 'int argc;\nchar **argv;'],
    ]) {
      const source = `${name}(${parameters})\n${declarations}\n{ return 0; }`;
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const definition = tree.rootNode.namedChildren[0];
        expect(definition?.type).toBe('function_definition');
        expect(definition?.childForFieldName('declarator')?.text).toBe(`${name}(${parameters})`);
        expect(definition?.childForFieldName('body')?.text).toBe('{ return 0; }');
        if (declarations?.includes('_Pragma')) {
          expect(definition?.descendantsOfType('pragma_operator')[0]?.text).toBe('_Pragma("GCC diagnostic push")');
        }
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps storage classes on implicit-int function definitions', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [prefix, parameters, declarations] of [
      ['static', 'int x', ''],
      ['static', 'x', 'int x;'],
      ['static __inline__', 'int x', ''],
      ['static __attribute__((unused))', 'int x', ''],
      ['__attribute__((unused))', 'int x', ''],
      ['__attribute__((unused)) static', 'int x', ''],
    ]) {
      const tree = parser.parse(`${prefix} f(${parameters})
#pragma boundary
${declarations}
{ return x; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const definition = tree.rootNode.descendantsOfType('function_definition')[0];
        if (prefix?.includes('static'))
          expect(definition?.descendantsOfType('storage_class_specifier')[0]?.text).toBe('static');
        expect(definition?.childForFieldName('declarator')?.text).toBe(`f(${parameters})`);
        expect(definition?.childForFieldName('body')?.text).toBe('{ return x; }');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test.each([
  'f(int T)',
  'f(int T)\n#pragma x\n',
  'f(arg) enum { T } arg;',
  'int f(arg)\n#pragma x\nenum { T } arg;',
  'int f(arg) enum { T } arg;',
  'int f(arg) enum { T } arg;\n#pragma x\n',
  'int f(arg) enum { T } arg;\n#line 3\n',
  'int f(arg)\n_Pragma("GCC diagnostic push")\nenum { T } arg;',
  'int f(arg)\n#\nenum { T } arg;',
  'int f(arg)\n#define MARK 1\nenum { T } arg;',
])('keeps bindings local to %s', async (definition) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(`typedef int T; ${definition} { return sizeof(T); } int g(void) { return sizeof(T); }`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const uses = tree.rootNode.descendantsOfType('sizeof_expression');
    expect(uses[0]?.childForFieldName('value')?.text).toBe('(T)');
    expect(uses[1]?.childForFieldName('type')?.text).toBe('T');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps old-style enum bindings out of the following function', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(`typedef char T[7], U[11];
f(a,b)
enum { T } a;
enum { U } b;
{ return sizeof(T)+sizeof(U); }
int g(void) { return sizeof(T)+sizeof(U); }`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(
      tree.rootNode.descendantsOfType('function_definition').map((node) => node.childForFieldName('declarator')?.text)
    ).toEqual(['f(a,b)', 'g(void)']);
    expect(
      tree.rootNode
        .descendantsOfType('sizeof_expression')
        .map((node) => node.childForFieldName('type')?.text ?? 'value')
    ).toEqual(['value', 'value', 'T', 'U']);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps separately declared old-style parameters with their function', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const count of [3, 8]) {
      const names = Array.from({ length: count }, (_, index) => `a${index}`);
      const source = `typedef int T;\nf(${names.join(', ')})\n${names.map((name) => `int ${name};`).join('\n')}\n{ return 0; }\nT v;`;
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('function_definition')[0]?.childForFieldName('declarator')?.text).toBe(
          `f(${names.join(', ')})`
        );
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('T v;');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('preserves sized declaration and enum base types', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const tree = parser.parse('unsigned char a; unsigned _BitInt(8) b; enum E : unsigned char { A };');
  try {
    expect(tree?.rootNode.hasError).toBe(false);
    const types = collectCaptures(tree!.rootNode, (node, emit) => {
      if (node.type === 'declaration') {
        const type = node.childForFieldName('type');
        if (hasSupertype(language, type, 'type_specifier')) emit('type', type);
      } else if (node.type === 'enum_specifier') {
        const underlying = node.childForFieldName('underlying_type');
        if (underlying?.type === 'sized_type_specifier') emit('type', underlying);
      }
    });
    expect(types.map(({ node }) => node.text)).toEqual(['unsigned char', 'unsigned _BitInt(8)', 'unsigned char']);
  } finally {
    tree?.delete();
    parser.delete();
  }
});

test('preserves pointer declarators for old-style and prototype signatures', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const signatures = [
    ['int *f(a) int a; ', ['*f(a)']],
    ['int *f(int a) ', ['*f(int a)']],
    ['int **f(a) int a; ', ['**f(a)', '*f(a)']],
    ['int **f(int a) ', ['**f(int a)', '*f(int a)']],
    ['int *const f(a) int a; ', ['*const f(a)']],
    ['int *const f(int a) ', ['*const f(int a)']],
  ] as const;
  try {
    for (const [prefix, expectedPointers] of signatures) {
      const tree = parser.parse(`${prefix}{ return 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('pointer_declarator').map((node) => node.text)).toEqual(
          expectedPointers
        );
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('recognizes grouped old-style definitions after typedef return types', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [parameters, declarations] of [
      ['x', 'int x;'],
      ['x, y', 'int x, y;'],
      ['x, y', 'int x;\n#line 7\nint y;'],
      ['x, y', '#if WIDE\n#pragma once\n#else\n#line 7\n#endif\nint x; int y;'],
    ]) {
      const tree = parser.parse(`typedef int T;\nT (f(${parameters}))\n${declarations}\n{ return x; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const definition = tree.rootNode.descendantsOfType('function_definition')[0];
        expect(definition?.childForFieldName('declarator')?.text).toBe(`(f(${parameters}))`);
        expect(definition?.childForFieldName('body')?.text).toBe('{ return x; }');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps control flow after macros followed by ordinary declarations', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const source = `
#include <stddef.h>
#define BEGIN(...)
#define END(...)
void f(void) {
  BEGIN(setup())
  struct S *p;
  size_t count;
  if (count == 1) { p = 0; }
  END(stop())
}
`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.descendantsOfType('function_definition')).toHaveLength(1);
    expect(tree.rootNode.descendantsOfType('if_statement').map((node) => node.text)).toEqual([
      'if (count == 1) { p = 0; }',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps assignments following macro arguments containing operators', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const source = `void f(void) {
  int test_res;
  test_res = TEST(t_skip(), "test_skip()");
  TEST(check_int(test_res, ==, 1), "skipped test returns 1");
  test_res = TEST(t_skip_todo(), "test_skip() inside TEST_TODO()");
}`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.descendantsOfType('expression_statement')).toHaveLength(3);
    expect(tree.rootNode.descendantsOfType('assignment_expression').map((node) => node.text)).toEqual([
      'test_res = TEST(t_skip(), "test_skip()")',
      'test_res = TEST(t_skip_todo(), "test_skip() inside TEST_TODO()")',
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps declarations following a macro-wrapped parameter list', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const source = `API_TYPE(Result)
read_value PARAMS((
  CONST Reader *r,
  struct Value *v )) DEPRECATED(V1, "replacement");
int after;
void other(void);`;
  const tree = parser.parse(source)!;
  try {
    expect(
      tree.rootNode.namedChildren
        .filter((node) => node.type === 'declaration')
        .map((node) => node.childForFieldName('declarator')?.text)
        .slice(-2)
    ).toEqual(['after', 'other(void)']);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps known type constructors after marker prefixes', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser();
  let ownedTree: Tree | undefined;
  try {
    parser.setLanguage(language);
    const keywords = ['typeof', '__typeof', '__typeof__', 'typeof_unqual', '__typeof_unqual', '__typeof_unqual__'];
    const types = [...keywords.map((keyword) => `${keyword}(int)`), '_Atomic(int)', '_BitInt(8)', 'TYPE(int)'];
    const parameter = 'struct { int z; } p';
    const source = `#define MARK\n#define TYPE(...) __VA_ARGS__\n${types.map((type, index) => `MARK const ${type} f${index}(${parameter});`).join('\n')}\nint next;\n`;
    let tree = parser.parse(source)!;
    ownedTree = tree;
    const check = (): void => {
      expect(tree.rootNode.hasError).toBe(false);
      const declarations = tree.rootNode.namedChildren.filter((node) => node.type === 'declaration');
      expect(declarations.map((node) => node.childForFieldName('type')?.type)).toEqual([
        ...keywords.map(() => 'typeof_specifier'),
        'atomic_type_specifier',
        'bit_int_specifier',
        'macro_type_specifier',
        'primitive_type',
      ]);
      expect(declarations.map((node) => node.childForFieldName('type')?.text)).toEqual([...types, 'int']);
      expect(declarations.at(-1)?.text).toBe('int next;');
    };
    check();
    const typeofDeclarations = tree.rootNode.descendantsOfType('declaration').flatMap((node) => {
      const type = node.childForFieldName('type');
      const declarator = node.childForFieldName('declarator');
      const fnName =
        declarator?.type === 'function_declarator' ? declarator.childForFieldName('declarator') : undefined;
      return type?.type === 'typeof_specifier' && fnName?.type === 'identifier'
        ? [{ returnType: type.text, returnName: fnName.text }]
        : [];
    });
    expect(typeofDeclarations.map(({ returnType }) => returnType)).toEqual(
      keywords.map((keyword) => `${keyword}(int)`)
    );
    expect(typeofDeclarations.map(({ returnName }) => returnName)).toEqual(keywords.map((_, index) => `f${index}`));
    tree = parser.parse(source.replaceAll(parameter, 'int p'))!;
    ownedTree.delete();
    ownedTree = tree;
    check();
  } finally {
    ownedTree?.delete();
    parser.delete();
  }
});

test('preserves compound literal fields', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const source = 'void f(void){(static /* storage */ thread_local int){42}; (constexpr const int){7};}';
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const roles = collectCompoundLiteralRoles(tree.rootNode);
    expect(roles.storage).toEqual(['static', 'thread_local', 'constexpr']);
    expect(roles.types).toEqual(['int', 'const int']);
    expect(roles.values).toEqual(['{42}', '{7}']);
    for (const variant of [
      source.replace('static', 'register').replace('thread_local ', ''),
      source.replace('static /* storage */ thread_local ', ''),
    ]) {
      const variantTree = parser.parse(variant)!;
      try {
        expect(variantTree.rootNode.hasError).toBe(false);
      } finally {
        variantTree.delete();
      }
    }
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('preserves thread_local typedef names in compound literal roles', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const source = 'typedef int thread_local; void f(void){(thread_local){0};}';
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const roles = collectCompoundLiteralRoles(tree.rootNode);
    expect(roles.storage).toEqual([]);
    expect(roles.types).toEqual(['thread_local']);
    expect(roles.values).toEqual(['{0}']);
    for (const variant of [
      source.replace('(thread_local)', '(static thread_local int)'),
      source.replace('(thread_local)', '(thread_local *)'),
      source.replace('(thread_local)', '(const thread_local)'),
    ]) {
      const variantTree = parser.parse(variant)!;
      try {
        expect(variantTree.rootNode.hasError).toBe(false);
      } finally {
        variantTree.delete();
      }
    }
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps multiplication expressions distinct from macro-decorated pointers', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  try {
    for (const depth of [0, 1, 2, 24]) {
      const source = `void f(int a, int b, int ${'*'.repeat(depth)}c) { a * b ${'*'.repeat(depth + 1)}c; }`;
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const statement = tree.rootNode.descendantsOfType('compound_statement')[0]!.namedChildren[0]!;
        expect(statement.type).toBe('expression_statement');
        expect(statement.descendantsOfType('binary_expression')).toHaveLength(2);
        expect(statement.descendantsOfType('pointer_expression')).toHaveLength(depth);
        expect(statement.descendantsOfType('macro_specifier')).toHaveLength(0);
      } finally {
        tree.delete();
      }
    }
    const tree = parser.parse(`typedef int T;
T *global;
T **deep_global;
void typed(T *parameter) { T *local; T **other; parameter = local; }`)!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      expect(tree.rootNode.descendantsOfType('declaration').map((node) => node.text)).toEqual([
        'T *global;',
        'T **deep_global;',
        'T *local;',
        'T **other;',
      ]);
      expect(tree.rootNode.descendantsOfType('parameter_declaration')[0]!.childForFieldName('declarator')!.text).toBe(
        '*parameter'
      );
      expect(tree.rootNode.descendantsOfType('assignment_expression').map((node) => node.text)).toEqual([
        'parameter = local',
      ]);
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('keeps prefix markers separate from sized declaration types', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const tree = parser.parse(`#define API
API unsigned long counter;
API long function(void);
API unsigned flag(void);
API signed char byte;`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const declarations = tree.rootNode.descendantsOfType('declaration');
    expect(declarations.map((node) => node.childForFieldName('type')!.text)).toEqual([
      'unsigned long',
      'long',
      'unsigned',
      'signed char',
    ]);
    expect(declarations.map((node) => node.descendantsOfType('macro_specifier').map((marker) => marker.text))).toEqual([
      ['API'],
      ['API'],
      ['API'],
      ['API'],
    ]);
    expect(tree.rootNode.descendantsOfType('type_identifier')).toHaveLength(0);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('does not declare an annotation after a macro call', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(
    'DECLARE_BITMAP(features, FEATURE_COUNT) __read_mostly;\nlocked_map(, users) attribute_hidden;\n'
  )!;
  try {
    expect(tree.rootNode.descendantsOfType('macro_type_specifier')).toHaveLength(0);
  } finally {
    tree.delete();
    parser.delete();
  }
});

function collectCompoundLiteralRoles(root: Node): { storage: string[]; types: string[]; values: string[] } {
  const literals = root.descendantsOfType('compound_literal_expression');
  return {
    storage: literals.flatMap((node) =>
      node
        .childrenForFieldName('storage_class')
        .filter((child) => child.type === 'storage_class_specifier')
        .map((child) => child.text)
    ),
    types: literals.flatMap((node) => {
      const type = node.childForFieldName('type');
      return type?.type === 'type_descriptor' ? [type.text] : [];
    }),
    values: literals.flatMap((node) => {
      const type = node.childForFieldName('type');
      const value = node.childForFieldName('value');
      return type?.type === 'type_descriptor' && value?.type === 'initializer_list' ? [value.text] : [];
    }),
  };
}
