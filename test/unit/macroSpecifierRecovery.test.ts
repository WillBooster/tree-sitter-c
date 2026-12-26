import fs from 'node:fs';

import { Language, type Node, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { collectCaptures, hasSupertype } from '../helpers/ast.ts';

const typeCases: [string, string, string][] = [
  ['char', 'primitive_type', 'char'],
  ['const char', 'primitive_type', 'char'],
  ['volatile char', 'primitive_type', 'char'],
  ['unsigned const int', 'sized_type_specifier', 'unsigned const int'],
  ['int static long', 'sized_type_specifier', 'int static long'],
  ['long const', 'sized_type_specifier', 'long'],
  ['Alias', 'type_identifier', 'Alias'],
  ['Alias const', 'type_identifier', 'Alias'],
];

test('keeps conditional macro suffixes and the following function separate', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const group = '#if FLAG\nATTR\n#else\nC23_ATTR\n#endif';
  const tree = parser.parse(`#define DECL(name, ...) int name
#if CONFIG
#define ATTR __attribute__((unused))
#else
#define ATTR
#endif
#define C23_ATTR [[maybe_unused]]
DECL(last, 1)
${group}
#line 60
;
int following(void) { return 0; }
`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const call = tree.rootNode.descendantsOfType('header_macro_invocation')[0];
    expect(call?.text).toBe('DECL(last, 1)');
    expect(call?.childForFieldName('arguments')?.text).toBe('(last, 1)');
    expect(tree.rootNode.descendantsOfType('preproc_if').some((node) => node.text === group)).toBe(true);
    expect(
      tree.rootNode
        .descendantsOfType('macro_specifier')
        .find((node) => node.text === 'ATTR')
        ?.childForFieldName('name')?.text
    ).toBe('ATTR');
    expect(tree.rootNode.descendantsOfType('function_definition')[0]?.text).toBe('int following(void) { return 0; }');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps a nested call and its written arguments across a conditional', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const args = '(a,\n#ifdef B\n nested(b),\n#endif\n c)';
  const tree = parser.parse(`int value = outer(inner${args});`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const calls = tree.rootNode.descendantsOfType('call_expression');
    expect(calls.map((node) => node.childForFieldName('function')?.text)).toEqual(['outer', 'inner', 'nested']);
    expect(calls[1]?.childForFieldName('arguments')?.text).toBe(args);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains conditional function signatures, their shared body and parameter scope', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const signatures = '#ifdef X\nint f(int T)\n#else\nint f(long T)\n#endif';
  const body = '{ return sizeof(T); }';
  const tree = parser.parse(
    `typedef int T;\n${signatures}\n#pragma pack()\n#ifdef FLAGS\n#endif\n${body}\nint g(void)\n#if Y\n#error disabled\n#else\n${body}\n#endif`
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const [shared, guarded] = tree.rootNode.descendantsOfType('function_definition');
    expect(shared?.namedChild(0)?.text).toBe(signatures);
    expect(shared?.childForFieldName('body')?.text).toBe(body);
    expect(shared?.descendantsOfType('sizeof_expression')[0]?.childForFieldName('value')?.text).toBe('(T)');
    expect(guarded?.descendantsOfType('sizeof_expression')[0]?.childForFieldName('type')?.text).toBe('T');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains nested calls inside a word-list macro used as a type', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const argumentsText = '(read property(1) write property(2))';
  const tree = parser.parse(`static FLAGS${argumentsText} record;`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const declaration = tree.rootNode.namedChild(0);
    expect(declaration?.childForFieldName('declarator')?.text).toBe('record');
    const args = declaration?.childForFieldName('type')?.childForFieldName('arguments');
    expect(args?.text).toBe(argumentsText);
    expect(args?.descendantsOfType('call_expression').map((call) => call.text)).toEqual(['property(1)', 'property(2)']);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps grouped callback calls and typedef casts in macro type declarations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(`#define RESULT(expr) __typeof__(expr)
typedef int Amount;
int units, fee, (*convert)(int);
static RESULT((fee) + (convert)(units)) total;
static RESULT((fee) + (Amount)(units))
    *credit;
`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const declarations = tree.rootNode.descendantsOfType('declaration').slice(-2);
    expect(declarations.map((node) => node.childForFieldName('declarator')?.text)).toEqual(['total', '*credit']);
    const [call, cast] = declarations.map((node) =>
      node.childForFieldName('type')?.childForFieldName('arguments')?.firstNamedChild?.childForFieldName('right')
    );
    expect(call?.childForFieldName('function')?.text).toBe('(convert)');
    expect(cast?.childForFieldName('type')?.text).toBe('Amount');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps called macro suffix arguments before directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [name, gap, args] of [
      ['ATTR_ALIAS', '', '((unused))'],
      ['ATTR_CALL', '', '(unused)'],
      ['ATTR_MIXED', '\n#line 50\n', '((unused))'],
      ['ATTR_CALL', '', '((int[]){1, 2})'],
    ] as const) {
      const suffix = name + gap + args;
      const tree = parser.parse(`#define DECL(name, ...) int name
#define ATTR_ALIAS __attribute__
#define ATTR_CALL(...) __attribute__((__VA_ARGS__))
#if FLAG
#define ATTR_MIXED __attribute__
#else
#define ATTR_MIXED(...) __attribute__(__VA_ARGS__)
#endif
DECL(last, 1) ${suffix}
#line 60
;
int following(void) { return 0; }
`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('header_macro_invocation')[0]?.text).toBe('DECL(last, 1)');
        const call = tree.rootNode.descendantsOfType('call_expression').find((node) => node.text === suffix);
        expect(call?.childForFieldName('function')?.text).toBe(name);
        expect(call?.childForFieldName('arguments')?.text).toBe(args);
        if (args.includes('{'))
          expect(call?.descendantsOfType('compound_literal_expression')[0]?.text).toBe('(int[]){1, 2}');
        if (gap) expect(call?.descendantsOfType('preproc_call')[0]?.text.trim()).toBe('#line 50');
        expect(tree.rootNode.descendantsOfType('function_definition')[0]?.text).toBe(
          'int following(void) { return 0; }'
        );
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps a same-line declaration after a macro with a keyword argument', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(`#define DECL(name) extern int item_##name;
DECL(sizeof) extern int following(void);
`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('header_macro_invocation')[0]?.text).toBe('DECL(sizeof)');
    expect(tree.rootNode.descendantsOfType('declaration')[0]?.text).toBe('extern int following(void);');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps raw macro arguments and following declarations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const argument of [
      'return',
      'struct',
      'inline',
      'static',
      '_Alignof',
      'alignas',
      'typeof_unqual',
      '_BitInt',
      '_Thread_local',
      '__asm__',
      '#',
      'x ## y',
      '[a, b]',
      ', _Generic,',
      '_Generic(a,(b,c))',
      '\n  #line 50\nx',
    ]) {
      const source = `F(${argument}) extern int following(void);`;
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const call = tree.rootNode.descendantsOfType('header_macro_invocation')[0];
        expect(call?.text).toBe(`F(${argument})`);
        expect(call?.childForFieldName('arguments')?.text).toBe(`(${argument})`);
        expect(tree.rootNode.descendantsOfType('declaration').at(-1)?.text).toBe('extern int following(void);');
      } finally {
        tree.delete();
      }
    }
    for (const [argument, type] of [
      ['a + b', 'binary_expression'],
      ['sizeof(a)', 'sizeof_expression'],
      ['_Generic(x, int: 1, default: 2)', 'generic_expression'],
    ] as const) {
      const tree = parser.parse(`F(${argument}) extern int following(void);`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType(type)).toHaveLength(1);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps a parenthesized declaration after a standalone macro call', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const gap of [' ', '\n']) {
      for (const prefix of ['int', 'const int', 'static int']) {
        const tree = parser.parse(`#define F(x) extern int item_##x;\nF(name)${gap}${prefix} (next)(void);`)!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          expect(tree.rootNode.descendantsOfType('header_macro_invocation')[0]?.text.trim()).toBe('F(name)');
          expect(tree.rootNode.descendantsOfType('declaration')[0]?.text).toBe(`${prefix} (next)(void);`);
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps consecutive macro calls with arithmetic arguments', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const operator of ['+', '-', '%', '&']) {
      const source = `#define F(n) extern int n;
#define G(v) extern int result[sizeof(v)]
extern int a, b;
F(name)
G(a ${operator} b);
int following(void);`;
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('header_macro_invocation')[0]?.text.trim()).toBe('F(name)');
        expect(tree.rootNode.descendantsOfType('call_expression')[0]?.text).toBe(`G(a ${operator} b)`);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps earlier calls before later arithmetic arguments', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const argumentsText of ['a, a - b', 'a, a % b', '(a - b)', 'sizeof, _test', 'sizeof', '_Generic']) {
      const tree = parser.parse(
        `#define F(n) extern int n;\n#define G(...) extern int result;\nF(name)\nG(${argumentsText});\nint following(void);`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const first = tree.rootNode.descendantsOfType('header_macro_invocation')[0];
        expect(first?.childForFieldName('name')?.text).toBe('F');
        expect(first?.childForFieldName('arguments')?.text).toBe('(name)');
        expect(
          tree.rootNode
            .descendantsOfType(['call_expression', 'header_macro_invocation'])
            .some(
              (node) =>
                node.text === `G(${argumentsText})` &&
                node.childForFieldName('arguments')?.text === `(${argumentsText})`
            )
        ).toBe(true);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps a contextual type spelling as a function name after a return macro', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse('#define RET(x) int\nRET(name)\nsize_t(void) { return 0; }')!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const definition = tree.rootNode.descendantsOfType('function_definition')[0];
    expect(definition?.childForFieldName('declarator')?.text).toBe('size_t(void)');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('recognizes typedef return types before parenthesized function declarators', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameters of ['void', '']) {
      const tree = parser.parse(`typedef int T;\nT (f(${parameters}))\n{ return 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const definition = tree.rootNode.descendantsOfType('function_definition')[0];
        expect(definition?.childForFieldName('type')?.text).toBe('T');
        expect(definition?.childForFieldName('declarator')?.text).toBe(`(f(${parameters}))`);
        expect(definition?.childForFieldName('body')?.text).toBe('{ return 0; }');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test.each(typeCases)(
  'retains macro-prefixed %s types, names, and following definitions, after a standalone macro call',
  async (spelling, kind, text) => {
    await Parser.init();
    const language = await Language.load('tree-sitter-c.wasm');
    const parser = new Parser().setLanguage(language);
    try {
      for (const defined of [false, true]) {
        for (let count = 1; count <= 6; count++) {
          const names = 'ABCDEF'.split('').slice(0, count);
          const definitions = defined
            ? `#define FOO() extern int availability_marker;\n${names.map((name) => `#define ${name}\n`).join('')}`
            : '';
          const declarationText = `${names.join(' ')} ${spelling} value;`;
          const aliases = spelling.startsWith('Alias') ? 'typedef int Alias;\n' : '';
          const source = `${definitions}${aliases}FOO()\n${declarationText}\nint following(void) { return 0; }\n`;
          const tree = parser.parse(source)!;
          try {
            expect(tree.rootNode.hasError).toBe(false);
            const call = tree.rootNode.descendantsOfType('header_macro_invocation')[0];
            expect(call?.childForFieldName('name')?.text).toBe('FOO');
            const declaration = tree.rootNode
              .descendantsOfType('declaration')
              .find((node) => node.text === declarationText);
            expect(declaration, `${defined ? 'defined' : 'unknown'} macros: ${declarationText}`).toBeDefined();
            expect(declaration!.hasError).toBe(false);
            const type = declaration!.childForFieldName('type')!;
            expect([type.type, type.text, type.startIndex, type.endIndex]).toEqual([
              kind,
              text,
              source.indexOf(text, source.indexOf(declarationText)),
              source.indexOf(text, source.indexOf(declarationText)) + text.length,
            ]);
            const name = declaration!.childForFieldName('declarator')!;
            expect([name.type, name.text, name.startIndex, name.endIndex]).toEqual([
              'identifier',
              'value',
              source.indexOf(' value;') + 1,
              source.indexOf(' value;') + 6,
            ]);
            expect(
              declaration!
                .descendantsOfType('macro_specifier')
                .map((node) => [node.childForFieldName('name')?.text, node.startIndex, node.endIndex])
            ).toEqual(
              names.map((marker, index) => [
                marker,
                declaration!.startIndex + index * 2,
                declaration!.startIndex + index * 2 + 1,
              ])
            );
            const capturedTypes = declaration!
              .descendantsOfType('declaration')
              .map((node) => node.childForFieldName('type'))
              .filter((candidate) => hasSupertype(language, candidate, 'type_specifier'))
              .map((candidate) => [candidate.type, candidate.text]);
            expect(capturedTypes).toEqual([[kind, text]]);
            const following = tree.rootNode.descendantsOfType('function_definition').at(-1)!;
            expect([following.childForFieldName('declarator')?.text, following.startIndex, following.endIndex]).toEqual(
              ['following(void)', source.indexOf('int following'), source.length - 1]
            );
          } finally {
            tree.delete();
          }
        }
      }
    } finally {
      parser.delete();
    }
  }
);

test('preserves typedef, opaque, enum, field, cast, and sizeof roles after annotation macros', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const fixture = fs.readFileSync('test/fixtures/macroSpecifierRecovery.c', 'utf8');
  const start = fixture.indexOf('A B C const char x;');
  try {
    for (const markers of ['A B C', 'A B C D']) {
      const tree = parser.parse(fixture.slice(0, start) + markers + fixture.slice(start + 'A B C'.length))!;
      try {
        expect(collectCaptures(tree.rootNode, visitSpecifierRoles).map(({ name, node }) => [name, node.text])).toEqual([
          ['type', 'char'],
          ['name', 'x'],
          ['type', 'int'],
          ['name', 'Word'],
          ['type', 'Word'],
          ['name', 'Alias'],
          ['type', 'Word'],
          ['name', 'field'],
          ['type', 'struct Opaque'],
          ['name', '*pointer'],
          ['type', 'Alias'],
          ['name', 'variable'],
          ['type', 'Alias'],
          ['name', '*pointer'],
          ['type', 'Alias'],
          ['name', 'function(Word parameter)'],
          ['type', 'Alias'],
          ['name', 'cast(Word parameter)'],
          ['type', 'Alias'],
          ['name', 'index = parameter'],
          ['operand.type', 'Alias'],
          ['operand.type', 'Word'],
          ['type', 'Word'],
        ]);
        const declaration = tree.rootNode.descendantsOfType('declaration')[0]!;
        expect(declaration.hasError).toBe(false);
        expect(declaration.descendantsOfType('macro_specifier').map((node) => node.text)).toEqual(markers.split(' '));
        expect(
          tree.rootNode
            .descendantsOfType('for_statement')[0]!
            .childForFieldName('initializer')
            ?.childForFieldName('type')?.text
        ).toBe('Alias');
        expect(tree.rootNode.descendantsOfType('enum_specifier')[0]!.childForFieldName('underlying_type')?.text).toBe(
          'Word'
        );
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

function visitSpecifierRoles(node: Node, emit: (name: string, target?: Node) => void): void {
  if (['declaration', 'type_definition', 'field_declaration', 'function_definition'].includes(node.type)) {
    const type = node.childForFieldName('type');
    const declarators = node.childrenForFieldName('declarator').filter((child) => child.isNamed);
    if (type?.isNamed && declarators.length > 0) {
      for (const declarator of declarators) {
        emit('type', type);
        emit('name', declarator);
      }
    }
    return;
  }
  if (node.type === 'enum_specifier') {
    const underlying = node.childForFieldName('underlying_type');
    if (underlying?.isNamed) emit('type', underlying);
    return;
  }
  if (node.type === 'type_descriptor') {
    const type = node.childForFieldName('type');
    if (type?.isNamed) emit('operand.type', type);
  }
}

test('keeps wrapped definitions and their conditional parameters', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [name, parameters, body] of [
      ['f', 'int x', 'return x;'],
      ['g', '\n#if FEATURE\nint x,\n#endif\nint y', 'return y;'],
    ] as const) {
      const definition = `int ${name}(${parameters}) { ${body} }`;
      const source = `#define WRAP(...) __VA_ARGS__\nWRAP(${definition})\nint following(void);`;
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const call = tree.rootNode.descendantsOfType('header_macro_invocation')[0]!;
        expect(call.childForFieldName('arguments')?.text).toBe(`(${definition})`);
        const inner = call.descendantsOfType('function_definition')[0]!;
        const declarator = inner.childForFieldName('declarator')!;
        expect(declarator.childForFieldName('declarator')?.text).toBe(name);
        expect(declarator.childForFieldName('parameters')?.text).toBe(`(${parameters})`);
        expect(inner.childForFieldName('body')?.text).toBe(`{ ${body} }`);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps a null directive outside a preceding header call', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const directive of ['#\n', '# /* empty */\n']) {
      const tree = parser.parse(`#define F(n) extern int n;\nF(name)\n${directive}extern int following(void);`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const children = tree.rootNode.namedChildren;
        expect(children.find((node) => node.type === 'header_macro_invocation')?.text).toBe('F(name)');
        expect(children.some((node) => node.type === 'preproc_empty' && node.text.startsWith('#'))).toBe(true);
        expect(children.at(-1)?.text).toBe('extern int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps braced token sequences inside a macro argument', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [definitions, invocation] of [
      [
        '#define UNWRAP(...) __VA_ARGS__\n#define WHEN(flag, tokens) UNWRAP tokens\n',
        'WHEN(1, (int f(void) { return 0; } int g(void) { return 1; }))',
      ],
      ['#define M(...) __VA_ARGS__\n', 'M(typedef struct S { int x; } T;)'],
    ] as const) {
      const tree = parser.parse(`${definitions}${invocation}\nextern int following(void);`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const call = tree.rootNode.descendantsOfType('header_macro_invocation')[0]!;
        expect(call.text).toBe(invocation);
        expect(call.childForFieldName('arguments')?.text).toBe(invocation.slice(invocation.indexOf('(')));
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('extern int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps directives and their boundaries inside braced macro arguments', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const invocation = 'M(typedef struct S {\n#if FOO\n#pragma once\nint x;\n#else\n#line 7\nint y;\n#endif\n} T;)';
    const tree = parser.parse(`#define M(...) __VA_ARGS__\n${invocation}\nint following(void);`)!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      expect(tree.rootNode.descendantsOfType('header_macro_invocation')[0]?.text).toBe(invocation);
      expect(tree.rootNode.descendantsOfType('preproc_if')[0]?.text).toContain('#endif');
      expect(tree.rootNode.descendantsOfType('preproc_call').map((node) => node.text)).toEqual([
        '#pragma once\n',
        '#line 7\n',
      ]);
      expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('retains parameter function suffixes across directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const name of ['x', '(*x)']) {
      const tree = parser.parse(
        `int f(\n#if WIDE\nlong ${name}\n#line 50\n(void)\n#else\nint x\n#endif\n) { return x != 0; }`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const declaration = group.descendantsOfType('parameter_declaration')[0]!;
        const declarator = declaration.childForFieldName('declarator')!;
        expect(declarator.type).toBe('function_declarator');
        expect(declarator.childForFieldName('declarator')?.text).toBe(name);
        expect(declarator.childForFieldName('parameters')?.text).toBe('(void)');
        expect(declarator.descendantsOfType('preproc_call')[0]?.text).toBe('#line 50\n');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains pointer qualifiers around directives in parameter declarators', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [before, after] of [
      ['', 'const'],
      ['const', 'volatile'],
    ]) {
      for (const directive of ['#line 50', '#pragma GCC diagnostic push', '#define MARK 1']) {
        const parameter = `(*${before}\n${directive}\n${after} x)(void)`;
        const tree = parser.parse(`int f(\n#if WIDE\nlong ${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`)!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
          const declaration = group.descendantsOfType('parameter_declaration')[0]!;
          const declarator = declaration.childForFieldName('declarator')!;
          expect(declarator.type).toBe('function_declarator');
          expect(declarator.text).toBe(parameter);
          expect(declarator.descendantsOfType('identifier').map((node) => node.text)).toContain('x');
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('composes directive-bearing parameter declarators with surrounding groups and suffixes', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      '((\n#line 50\nx))',
      '(\n#line 50\nx)[2]',
      '(**\n#line 50\nx)(void)',
      '(\n#line 50\nx)\n#line 60\n[2]',
      'x\n#line 50\n[2]\n#line 60\n[3]',
    ]) {
      const tree = parser.parse(`int f(\n#if WIDE\nlong ${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const declaration = group.descendantsOfType('parameter_declaration')[0]!;
        const declarator = declaration.childForFieldName('declarator')!;
        expect(declarator.text).toBe(parameter);
        expect(declarator.descendantsOfType('identifier').map((node) => node.text)).toContain('x');
        expect(declarator.descendantsOfType('preproc_call').length).toBe(parameter.includes('#line 60') ? 2 : 1);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('distinguishes grouped parameter names from visible typedefs', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      'int (x)',
      'char (x)',
      'long (x)',
      'long ((x))',
      'long (x)[2]',
      'long (_Pragma("GCC diagnostic push") x)',
    ]) {
      const tree = parser.parse(`int f(\n#if WIDE\n${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const declaration = group.descendantsOfType('parameter_declaration')[0]!;
        const declarator = declaration.childForFieldName('declarator')!;
        expect(declarator.descendantsOfType('identifier').map((node) => node.text)).toContain('x');
        expect(declarator.type.startsWith('abstract_')).toBe(false);
      } finally {
        tree.delete();
      }
    }
    const tree = parser.parse('typedef int T; int f(long (T), long (x));')!;
    try {
      const declarations = tree.rootNode.descendantsOfType('parameter_declaration');
      expect(declarations[0]?.childForFieldName('declarator')?.type).toBe('abstract_function_declarator');
      expect(declarations.at(-1)?.childForFieldName('declarator')?.text).toBe('(x)');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('retains parameter names when directives occur inside nested declarator suffixes', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      '(x\n#line 50\n[2])',
      '(x\n#line 50\n[2])[3]',
      '((x\n#line 50\n[2]))',
      '(x\n#line 50\n(void))',
      '((x\n#line 50\n(void)))',
      '(*x\n#line 50\n[2])',
      '(*x\n#line 50\n(void))',
      '(*(\n#line 50\nx)[2])',
      '(*x\n#line 50\n[2])(void)',
      '(x\n#line 50\n[2])\n#line 60\n(void)',
      '(x\n#line 50\n(void))\n#line 60\n(void)',
    ]) {
      const tree = parser.parse(`int f(\n#if WIDE\nlong ${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const declarator = group.descendantsOfType('parameter_declaration')[0]!.childForFieldName('declarator')!;
        expect(declarator.text).toBe(parameter);
        expect(declarator.descendantsOfType('identifier').map((node) => node.text)).toContain('x');
        expect(declarator.descendantsOfType('preproc_call').length).toBe(parameter.includes('#line 60') ? 2 : 1);
        if (parameter.startsWith('(*(')) {
          expect(declarator.childForFieldName('declarator')?.type).toBe('pointer_declarator');
          expect(declarator.childForFieldName('declarator')?.childForFieldName('declarator')?.type).toBe(
            'array_declarator'
          );
        }
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps attributes after directives in parameter pointers', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const attribute of ['[[clang::annotate_type("cb")]]', '[[gnu::unused]]', '[[gnu::aligned(8)]]']) {
      const parameter = `(*\n#line 50\n${attribute} x)(void)`;
      const tree = parser.parse(`int f(\n#if WIDE\nlong ${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const declarator = group.descendantsOfType('parameter_declaration')[0]!.childForFieldName('declarator')!;
        expect(declarator.text).toBe(parameter);
        expect(declarator.descendantsOfType('attribute_declaration')[0]?.text).toBe(attribute);
        expect(declarator.descendantsOfType('preproc_call')[0]?.text).toBe('#line 50\n');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps macro call ranges when arguments split braces or brackets', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [first, second] of [
      ['{ 1, 2', ', 3 }'],
      ['[ 1, 2', ', 3 ]'],
      ['{', '}'],
      ['[', ']'],
      ['({ 1)', ', 3 }'],
    ]) {
      const calls = [`OPEN(${first})`, `CLOSE(${second})`];
      const tree = parser.parse(
        `#define OPEN(...) int a[] = __VA_ARGS__\n#define CLOSE(...) __VA_ARGS__;\n${calls.join('\n')}\nextern int following(void);`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('header_macro_invocation').map((node) => node.text)).toEqual(calls);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('extern int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps grouped parameter names with complete types and suffixes', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      'Alias (x)',
      'struct S (x)',
      'enum E (x)',
      'union U (x)',
      'typeof(1) (x)',
      '_Atomic(int) (x)',
      '_BitInt(17) (x)',
      'unsigned _BitInt(17) (x)',
      'long (x)[2][3]',
      'long ((x))[2][3]',
      'const long (x) __attribute__((unused))',
      'long ((x)) __attribute__((unused))',
    ]) {
      const tree = parser.parse(
        `typedef int Alias; int f(\n#if WIDE\n${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const declarator = group.descendantsOfType('parameter_declaration')[0]!.childForFieldName('declarator')!;
        expect(declarator.descendantsOfType('identifier').map((node) => node.text)).toContain('x');
        expect(declarator.type.startsWith('abstract_')).toBe(false);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains raw successor calls across intervening directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const directive of ['#line 50', '#pragma GCC diagnostic push', '#define U 1', '#include <stddef.h>']) {
      for (const argument of ['sizeof', '_Generic', 'int', 'void']) {
        const source = `#define F(n) extern int n;\n#define G(...) extern int result\nF(name)\n${directive}\nG(${argument});\nint following(void);`;
        const tree = parser.parse(source)!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const first = tree.rootNode.descendantsOfType('header_macro_invocation')[0]!;
          expect(first.text).toBe('F(name)');
          const calls = tree.rootNode.descendantsOfType('call_expression');
          expect(
            calls.some(
              (node) => node.text === `G(${argument})` && node.childForFieldName('arguments')?.text === `(${argument})`
            )
          ).toBe(true);
          expect(tree.rootNode.namedChildren.some((node) => node.text === `${directive}\n`)).toBe(true);
          expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps keyword macro arguments and visible typedef declarations distinct', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const argument of [
      '_Alignas',
      'alignas',
      '_BitInt',
      'typeof',
      'typeof_unqual',
      '__typeof',
      '__typeof__',
      '_Alignof',
      'alignof',
      '__asm__',
    ]) {
      const source = `#define F(n) extern int n;\n#define G(...) extern int result\nF(name)\nG(${argument});\nint following(void);`;
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const call = tree.rootNode.descendantsOfType('call_expression').find((node) => node.text === `G(${argument})`);
        expect(call?.childForFieldName('arguments')?.text).toBe(`(${argument})`);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
      } finally {
        tree.delete();
      }
    }
    for (const name of ['x', 'va_arg']) {
      const tree = parser.parse(`typedef int G; F(name)\nG(${name});`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.namedChildren.at(-1)?.type).toBe('declaration');
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe(`G(${name});`);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('composes directives and attributes in direct parameter declarators', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      '*\n#line 50\nvolatile x',
      '*const\n#line 50\nvolatile x',
      '*\n#line 50\nrestrict x',
      '*\n#line 50\n_Atomic x',
      '*\n#line 50\n__attribute__((unused)) x',
      '*\n#line 50\n[[gnu::unused]] x',
      '**\n#line 50\nvolatile x',
      '*\n#line 50\nvolatile x(void)',
      '*\n#line 50\nvolatile x[2]',
      'x\n#line 50\n[2] [[gnu::aligned(8)]]',
      'x\n#line 50\n[2] [[gnu::unused]]',
    ]) {
      const tree = parser.parse(`int f(\n#if WIDE\nlong ${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const declarator = group.descendantsOfType('parameter_declaration')[0]!.childForFieldName('declarator')!;
        expect(declarator.text).toBe(parameter);
        expect(declarator.descendantsOfType('identifier').map((node) => node.text)).toContain('x');
        expect(declarator.descendantsOfType('preproc_call')[0]?.text).toBe('#line 50\n');
        if (parameter.startsWith('x')) expect(declarator.descendantsOfType('attribute_declaration').length).toBe(1);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps successor call ranges across complete conditional groups', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const groups = [
      '#if WIDE\n#endif',
      '#if WIDE\n#pragma once\n#endif',
      '#if WIDE\n#define U 1\n#elif OTHER\n#line 2\n#else\n#define U 2\n#endif',
      '#if WIDE\nint branch(void);\n#else\nint fallback(void);\n#endif',
    ];
    for (const group of groups) {
      for (const argument of ['sizeof', '_Generic', 'int', 'void', '_Alignas', 'typeof', '__asm__']) {
        const source = `#define F(n) extern int n;\n#define G(...) extern int result\nF(name)\n${group}\nG(${argument});\nint following(void);`;
        const tree = parser.parse(source)!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          expect(tree.rootNode.namedChildren.some((node) => node.type === 'preproc_if' && node.text === group)).toBe(
            true
          );
          const call = tree.rootNode
            .descendantsOfType('call_expression')
            .find((node) => node.text === `G(${argument})`);
          expect(call?.childForFieldName('arguments')?.text).toBe(`(${argument})`);
          expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains nested keyword tokens in successor macro calls', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const argument of [
      '(typeof)',
      '(_Alignas)',
      '_Alignas(int)',
      'typeof(int)',
      '__asm__ volatile',
      '('.repeat(24) + 'typeof' + ')'.repeat(24),
    ]) {
      const source = `#define F(n) extern int n;\n#define G(...) extern int result\nF(name)\nG(${argument});\nint following(void);`;
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('header_macro_invocation')[0]?.text).toBe('F(name)');
        const call = tree.rootNode.descendantsOfType('call_expression').find((node) => node.text === `G(${argument})`);
        expect(call?.childForFieldName('arguments')?.text).toBe(`(${argument})`);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps a function header after a call and conditional group', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const tree = parser.parse('FIRST(a)\n#ifdef X\n#endif\nTEST_IMPL(x) { return 0; }')!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      const definition = tree.rootNode.descendantsOfType('function_definition').at(-1)!;
      const declarator = definition.childForFieldName('declarator')!;
      expect(declarator.type).toBe('function_declarator');
      expect(declarator.childForFieldName('declarator')?.text).toBe('TEST_IMPL');
      expect(declarator.childForFieldName('parameters')?.text).toBe('(x)');
      expect(definition.childForFieldName('body')?.text).toBe('{ return 0; }');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('composes attributes and directives with parameter declarators', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      'x\n#line 50\n[2]\n#line 60\n[[gnu::aligned(8)]]',
      'x\n#line 50\n[2] [[gnu::aligned(8)]][3]',
      'x\n#line 50\n[2] [[gnu::unused]]\n#line 60\n[3]',
      'x[2]\n#line 60\n[[gnu::unused]]',
      'x(void)\n#line 60\n[[gnu::unused]]',
      '*x\n#line 60\n[[gnu::unused]]',
      'x\n#line 50\n[2] [[gnu::unused]]\n#line 60\n__attribute__((unused))',
    ]) {
      const tree = parser.parse(`int f(\n#if WIDE\nlong ${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const declarator = group.descendantsOfType('parameter_declaration')[0]!.childForFieldName('declarator')!;
        expect(declarator.text).toBe(parameter);
        expect(declarator.descendantsOfType('identifier').map((node) => node.text)).toContain('x');
        expect(declarator.descendantsOfType('attribute_declaration').length).toBeGreaterThan(0);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps raw macro arguments inside branches and call chains', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const argument of [
      'x[restrict]',
      'x[alignas(int)]',
      'x[const 2]',
      'sizeof',
      '_Generic',
      'int',
      'void',
      'typeof',
      '_Alignas',
      '(typeof)',
      'typeof(int)',
      '__asm__ volatile',
    ]) {
      for (const context of ['branch', 'chain', 'single']) {
        const call = `G(${argument});`;
        const items =
          context === 'branch'
            ? `F(name)\n#if WIDE\n${call}\n#endif`
            : context === 'chain'
              ? `F(name)\nG(sizeof);\n${call}`
              : call;
        const tree = parser.parse(
          `#define F(n) extern int n;\n#define G(...) extern int result\n${items}\nint following(void);`
        )!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const calls = tree.rootNode
            .descendantsOfType('call_expression')
            .filter((node) => node.text === `G(${argument})`);
          expect(calls.length).toBeGreaterThan(0);
          expect(calls.at(-1)?.childForFieldName('arguments')?.text).toBe(`(${argument})`);
          expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
        } finally {
          tree.delete();
        }
      }
    }
    const tree = parser.parse('D(static, sort, struct S, next, stats.x++, stats.y++);')!;
    try {
      const call = tree.rootNode.descendantsOfType('call_expression')[0]!;
      expect(call.descendantsOfType('type_descriptor').length).toBe(1);
      expect(call.descendantsOfType('update_expression').map((node) => node.text)).toEqual(['stats.x++', 'stats.y++']);
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('keeps leading GNU attributes and direct function suffixes across directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      'x[2] __attribute__((unused))\n#line 50\n__attribute__((unused))',
      '*x __attribute__((unused))\n#line 50\n__attribute__((unused))',
      'x[2] __attribute__((unused))\n#line 50\n[[gnu::aligned(8)]]',
      'x\n#line 50\n[[gnu::unused]](void)',
      'x\n#line 50\n[[gnu::aligned(8)]](int y)',
      'x\n#line 50\n[[gnu::unused]]\n#line 60\n(void)',
    ]) {
      const tree = parser.parse(`int f(\n#if WIDE\nlong ${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const declarator = group.descendantsOfType('parameter_declaration')[0]!.childForFieldName('declarator')!;
        expect(declarator.text).toBe(parameter);
        expect(declarator.descendantsOfType('identifier').map((node) => node.text)).toContain('x');
        expect(declarator.descendantsOfType('preproc_call').length).toBe(parameter.includes('#line 60') ? 2 : 1);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps ungrouped pointers outside attributed array suffixes', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const modifier of ['', 'const ', 'volatile ', 'restrict ', '[[gnu::unused]] ']) {
      for (const suffix of ['x[2] [[gnu::unused]][3]', 'x [[gnu::unused]][2]']) {
        const parameter = `*\n#line 50\n${modifier}${suffix}`;
        const tree = parser.parse(`int f(\n#if WIDE\nlong ${parameter}\n#else\nint x\n#endif\n) { return x != 0; }`)!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
          const declarator = group.descendantsOfType('parameter_declaration')[0]!.childForFieldName('declarator')!;
          expect(declarator.text).toBe(parameter);
          expect(declarator.type).toBe('pointer_declarator');
          expect(declarator.childForFieldName('declarator')?.type).toBe('array_declarator');
        } finally {
          tree.delete();
        }
      }
    }
    const tree = parser.parse('int f(long (*x)\n#line 50\n[2]);')!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0]!;
      expect(parameter.childForFieldName('declarator')?.type).toBe('array_declarator');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('preserves raw keyword arguments and separators at each header call site', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const argument of [
      '(int)',
      '(struct)',
      '(void)',
      '(size_t)',
      '(x[static 2])',
      '((x[const 2]))',
      'sizeof, _test',
      'sizeof,\t_test',
      'sizeof, /* note */ _test',
      '_test, _Generic',
      '__asm__ volatile, _test',
    ]) {
      for (const context of ['adjacent', 'branch', 'independent']) {
        const call = `G(${argument});`;
        const items =
          context === 'adjacent'
            ? `F(name)\n${call}`
            : context === 'branch'
              ? `F(name)\n#if WIDE\n${call}\n#endif`
              : call;
        const tree = parser.parse(
          `#define F(n) extern int n;\n#define G(...) extern int result;\n${items}\nint following(void);`
        )!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          if (context !== 'independent')
            expect(
              tree.rootNode.descendantsOfType('header_macro_invocation').some((node) => node.text === 'F(name)')
            ).toBe(true);
          const parsed = tree.rootNode
            .descendantsOfType(['call_expression', 'header_macro_invocation'])
            .find((node) => node.text === `G(${argument})`);
          expect(parsed?.childForFieldName('arguments')?.text).toBe(`(${argument})`);
          expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('preserves keyword bracket arguments after complete postfix bases', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const base of ['(*x)', 'x[1]', 'x[1][2]', 'x[foo(1)]', '(x)', '(x[1])', 'ptr->member', 'f()', 'arr[i++]']) {
      for (const qualifier of ['static', 'const', 'restrict', 'volatile', '_Atomic']) {
        const argument = `(${base}[${qualifier} 2])`;
        const source = `#define F(n) extern int n;\n#define G(...) extern int result\nF(name)\nG(${argument});\nint following(void);`;
        const tree = parser.parse(source)!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          expect(tree.rootNode.descendantsOfType('header_macro_invocation')[0]?.text).toBe('F(name)');
          const call = tree.rootNode
            .descendantsOfType('call_expression')
            .find((node) => node.text === `G(${argument})`);
          expect(call?.childForFieldName('arguments')?.text).toBe(`(${argument})`);
          expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains nested macro arguments after consecutive header calls', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const bound of ['const static 2', '*']) {
      const argument = `((outer(inner((*x)[${bound}]))))`;
      const tree = parser.parse(
        `#define F(n) extern int n;\n#define G(...) extern int result\nF(name)\nF(another)\nG${argument};\nextern int following(void);`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const call = tree.rootNode.descendantsOfType('call_expression').find((node) => node.text === `G${argument}`);
        expect(call?.childForFieldName('arguments')?.text).toBe(argument);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('extern int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains grouped function declarators after a typedef return type', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const tree = parser.parse('typedef int T; T (f)(void) { return 0; } T (g)(void);')!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      for (const [node, name] of [
        [tree.rootNode.namedChildren[1], 'f'],
        [tree.rootNode.namedChildren[2], 'g'],
      ] as const) {
        expect(node?.childForFieldName('type')?.text).toBe('T');
        const declarator = node?.childForFieldName('declarator');
        expect(declarator?.type).toBe('function_declarator');
        expect(declarator?.childForFieldName('declarator')?.text).toBe(`(${name})`);
        expect(declarator?.childForFieldName('parameters')?.text).toBe('(void)');
      }
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('keeps directives inside conditional array parameter bounds', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const bound of ['\n#line 5\n4', '4\n#line 5\n']) {
      const tree = parser.parse(`void f(\n#if A\nint a[${bound}]\n#else\nint a[8]\n#endif\n);`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const array = group.descendantsOfType('array_declarator')[0]!;
        expect(array.childForFieldName('declarator')?.text).toBe('a');
        expect(array.childForFieldName('size')?.text).toBe('4');
        expect(array.descendantsOfType('preproc_call')[0]?.text).toBe('#line 5\n');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('preserves ellipsis and following declarations in header macro arguments', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const tree = parser.parse(
      '#define DECLARE(name, ...) int name(__VA_ARGS__);\nDECLARE(log_message, const char *, ...)\nint following(void);'
    )!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      const invocation = tree.rootNode.descendantsOfType('header_macro_invocation')[0]!;
      expect(invocation.childForFieldName('arguments')?.text).toBe('(log_message, const char *, ...)');
      expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('retains unnamed callback parameters across directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const callback of [
      '(*\n#line 5\n)(void)',
      '(*)\n#line 5\n(void)',
      '(\n#line 5\n*)(void)',
      '(*[2]\n#line 5\n)(void)',
    ]) {
      const tree = parser.parse(`void f(\n#if A\nint ${callback}\n#else\nint\n#endif\n);`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const parameter = group.descendantsOfType('parameter_declaration')[0]!;
        expect(parameter.childForFieldName('declarator')?.type).toBe('abstract_function_declarator');
        expect(parameter.childForFieldName('declarator')?.text).toBe(callback);
        expect(parameter.descendantsOfType('preproc_call')[0]?.text).toBe('#line 5\n');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('binds directive-bearing callback parameters in every conditional arm', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const tree = parser.parse(
      'typedef char T[12];\nint f(\n#if A\nint (*\n#line 5\nT)(void)\n#else\nlong (*\n#line 9\nT)(void)\n#endif\n) { return sizeof(T); }'
    )!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      const size = tree.rootNode.descendantsOfType('sizeof_expression')[0]!;
      expect(size.childForFieldName('value')?.descendantsOfType('identifier')[0]?.text).toBe('T');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('retains uppercase parameter names before directive-separated suffixes', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const suffix of ['[4]', '(void)', '__attribute__((unused))', '[[maybe_unused]]']) {
      const tree = parser.parse(`int f(\n#if A\nint VALUE\n#line 5\n${suffix}\n#else\nint other\n#endif\n);`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const parameter = group.descendantsOfType('parameter_declaration')[0]!;
        expect(parameter.childForFieldName('declarator')?.text).toContain('VALUE');
        expect(parameter.descendantsOfType('preproc_call')[0]?.text).toBe('#line 5\n');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('preserves typedef interpretation across grouped parameter directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const grouped of ['(\n#line 7\nT)', '(T\n#line 7\n)']) {
      const tree = parser.parse(`typedef int T; void f(\n#if A\nint ${grouped}\n#else\nint\n#endif\n);`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const parameter = group.descendantsOfType('parameter_declaration')[0]!;
        const declarator = parameter.childForFieldName('declarator');
        expect(declarator?.type).toBe('abstract_function_declarator');
        expect(declarator?.descendantsOfType('type_identifier')[0]?.text).toBe('T');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains parameter qualifiers across directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const specifiers of ['char\n#line 8\nconst', 'const\n#line 8\nchar']) {
      const tree = parser.parse(`int f(\n#if A\n${specifiers} value\n#else\nint value\n#endif\n);`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const group = tree.rootNode.descendantsOfType('preproc_parameter_group')[0]!;
        const parameter = group.descendantsOfType('parameter_declaration')[0]!;
        expect(parameter.childForFieldName('declarator')?.text).toBe('value');
        expect(parameter.descendantsOfType('type_qualifier')[0]?.text).toBe('const');
        expect(parameter.descendantsOfType('preproc_call')[0]?.text).toBe('#line 8\n');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains a shared function body after conditional suffix attributes', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const tree = parser.parse(
      'int f(int x)\n#if DEBUG\n__attribute__((noinline))\n#else\n__attribute__((unused))\n#endif\n{ return x; }\nint after;'
    )!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      const definition = tree.rootNode.descendantsOfType('function_definition')[0]!;
      expect(definition.childForFieldName('body')?.text).toBe('{ return x; }');
      expect(definition.descendantsOfType('preproc_if')[0]?.text).toContain('__attribute__((noinline))');
      expect(definition.descendantsOfType('preproc_else')[0]?.text).toContain('__attribute__((unused))');
      expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int after;');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('keeps conditional qualifiers with their shared parameter', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const tree = parser.parse(
      'int count(\n#if ENABLE\nconst\n#else\nvolatile\n#endif\nint *value, int offset) { return value[offset]; }'
    )!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0]!;
      const group = parameter.descendantsOfType('preproc_parameter_group')[0]!;
      expect(group.text).toContain('const');
      expect(group.text).toContain('volatile');
      expect(parameter.childForFieldName('declarator')?.text).toBe('*value');
      expect(tree.rootNode.descendantsOfType('parameter_declaration')[1]?.text).toBe('int offset');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('retains named fields after macro-annotated parameters', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const type of ['WORD', 'word', 'Word']) {
      for (const parameter of [
        `IN ${type} value`,
        `${type} IN value`,
        `IN OUT ${type} value`,
        `${type} IN OUT value`,
        `${type} IN OUT OPT value`,
        `IN ${type} OUT value`,
        `IN OUT const ${type} value`,
        `IN OUT ${type} const OUT value`,
        `${type} const IN OUT value`,
      ]) {
        const tree = parser.parse(
          `typedef unsigned long ${type};\n#define IN\n#define OUT\n#define OPT\nvoid f(${parameter}) { struct Item { ${type} size; } item; (void)item.size; }`
        )!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const argument = tree.rootNode.descendantsOfType('parameter_declaration')[0]!;
          expect(argument.childForFieldName('type')?.text).toBe(type);
          expect(argument.childForFieldName('declarator')?.text).toBe('value');
          if (parameter.includes('const')) expect(argument.descendantsOfType('type_qualifier')[0]?.text).toBe('const');
          const field = tree.rootNode.descendantsOfType('field_declaration')[0]!;
          expect(field.childForFieldName('type')?.text).toBe(type);
          expect(field.childForFieldName('declarator')?.text).toBe('size');
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps conditional pointer qualifiers inside parameters', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const group = '\n#if A\nconst\n#else\nvolatile\n#endif\n';
    for (const pointer of [`*${group}x`, `*${group}`, `(*${group}x)(void)`]) {
      const tree = parser.parse(`void f(int ${pointer}, int y);`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0]!;
        const declarator = parameter.childForFieldName('declarator')!;
        expect(declarator.descendantsOfType('preproc_parameter_group')[0]?.text).toContain('const');
        if (pointer.includes('x'))
          expect(declarator.descendantsOfType('identifier').map((node) => node.text)).toContain('x');
        expect(tree.rootNode.descendantsOfType('parameter_declaration').at(-1)?.text).toBe('int y');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps line directives after abstract callback parameters', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const declarator of ['(*)(void)', '(*[2])(void)', '[2]']) {
      const tree = parser.parse(
        `void f(\n#if A\nint ${declarator}\n#line 10\n#else\nint other\n#endif\n);\nint following;`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('preproc_call').map((node) => node.text.trim())).toContain('#line 10');
        expect(tree.rootNode.descendantsOfType('parameter_declaration').map((node) => node.text)).toEqual(
          expect.arrayContaining([expect.stringContaining(declarator), 'int other'])
        );
        expect(tree.rootNode.descendantsOfType('declaration').at(-1)?.text).toBe('int following;');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains variadic macro arguments after a header invocation', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const argument of [
      'const char *, ...',
      'name, const char *, ...',
      'name, const char *fmt, int count, ...',
      'name, register int count, ...',
      'name, int register count, ...',
      'name, word register *ptr, ...',
      'name, word (*callback)(int), ...',
    ]) {
      const tree = parser.parse(
        `typedef int word;\n#define BEFORE(x) extern int x;\n#define DECLARE(...) extern int marker\nBEFORE(tag)\nBEFORE(tag2)\nDECLARE(${argument});\nint following(void);`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('header_macro_invocation').map((node) => node.text)).toEqual([
          'BEFORE(tag)',
          'BEFORE(tag2)',
        ]);
        const call = tree.rootNode
          .descendantsOfType('call_expression')
          .find((node) => node.text === `DECLARE(${argument})`);
        expect(call?.childForFieldName('arguments')?.text).toBe(`(${argument})`);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps macro call boundaries and typedefs across directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(`typedef int T;
#define T(x) int x;
#define DECL(x) int x;
DECL(first)
DECL(second)
DECL(third)
#line 99
;
#undef T
T (value);
`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('header_macro_invocation').map((node) => node.text)).toEqual([
      'DECL(first)',
      'DECL(second)',
      'DECL(third)',
    ]);
    expect(tree.rootNode.descendantsOfType('preproc_call').map((node) => node.text.trim())).toEqual([
      '#line 99',
      '#undef T',
    ]);
    expect(tree.rootNode.descendantsOfType('expression_statement').map((node) => node.text)).toContain(';');
    const declaration = tree.rootNode.namedChildren.at(-1);
    expect(declaration?.childForFieldName('type')?.text).toBe('T');
    expect(declaration?.childForFieldName('declarator')?.text).toBe('(value)');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test.each([
  ['IN OUT WORD (value)', '(value)'],
  ['WORD IN OUT (value)', '(value)'],
  ['IN OUT WORD', undefined],
  ['WORD IN OUT', undefined],
  ['IN\n#if FLAG\nconst\n#else\nvolatile\n#endif\nOUT WORD value', 'value'],
  ['IN OUT WORD\n#if FLAG\nconst\n#else\nvolatile\n#endif\nvalue', 'value'],
  ['WORD\n#if FLAG\nconst\n#else\nvolatile\n#endif\nIN OUT value', 'value'],
])('keeps the type and optional name in annotated parameter %j', async (parameter, name) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(`typedef unsigned long WORD;
#define IN
#define OUT
void f(${parameter});
int following;
`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
    expect(parsed?.childForFieldName('type')?.text).toBe('WORD');
    expect(parsed?.childForFieldName('declarator')?.text).toBe(name);
    if (parameter.includes('#if FLAG')) {
      expect(parsed?.descendantsOfType('preproc_parameter_group')[0]?.text).toBe(
        '#if FLAG\nconst\n#else\nvolatile\n#endif'
      );
    }
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps nested macro argument ranges after a header invocation', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse('EVENT((""))\nEVENT(FORM(FIELD(int, size) FIELD(char text)));')!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('argument_list').map((node) => node.text)).toContain(
      '(FIELD(int, size) FIELD(char text))'
    );
  } finally {
    tree.delete();
    parser.delete();
  }
});

test.each([
  ['in', 'out'],
  ['MarkIn', 'MarkOut'],
])('keeps locally defined annotation names %s and %s separate from a parameter', async (first, second) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [parameter, name] of [
      [`${first} ${second} WORD ((value))`, '((value))'],
      [`WORD ${first} ${second}`, undefined],
      [`WORD ${first}\n#if FLAG\nconst\n#endif\n${second}`, undefined],
    ] as const) {
      const tree = parser.parse(`typedef int WORD;\n#define ${first}\n#define ${second}\nvoid f(${parameter});`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        expect(parsed?.childForFieldName('type')?.text).toBe('WORD');
        expect(parsed?.childForFieldName('declarator')?.text).toBe(name);
        if (parameter.includes('#if FLAG')) {
          expect(parsed?.descendantsOfType('preproc_parameter_group')[0]?.text).toBe('#if FLAG\nconst\n#endif');
        }
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test.each(['', ' *', ' (*)[2]', ' value'])('retains an annotated parameter with declarator %j', async (tail) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(
    `typedef int WORD;\n#define IN(n)\n#define OUT\nvoid f(IN(1) OUT WORD${tail});\nint following;`
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
    const declarator = parsed?.childForFieldName('declarator');
    expect(parsed?.childForFieldName('type')?.text).toBe('WORD');
    expect(declarator?.text).toBe(tail.trim() || undefined);
    expect(parsed?.descendantsOfType('call_expression').some((node) => node.text === 'IN(1)')).toBe(true);
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains an unnamed annotated parameter from an included header', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse('typedef int WORD;\n#include "annotations.h"\nvoid f(IN(1) OUT WORD);\nint following;')!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
    expect(parsed?.childForFieldName('type')?.text).toBe('WORD');
    expect(parsed?.childForFieldName('declarator')).toBeNull();
    expect(parsed?.descendantsOfType('call_expression').some((node) => node.text === 'IN(1)')).toBe(true);
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test.each([
  ['int', ''],
  ['int', 'const '],
  ['long', ''],
  ['struct S', 'const '],
  ['WORD', 'const '],
])('keeps a named parameter after a guarded %s qualifier with prefix %j', async (type, prefix) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(
    `typedef long WORD;\nstruct S { int member; };\n#define IN\n#define OUT\nvoid f(${prefix}${type}\n#if FLAG\nconst\n#else\nvolatile\n#endif\nIN OUT value);`
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
    expect(parsed?.childForFieldName('type')?.text).toBe(type);
    expect(parsed?.childForFieldName('declarator')?.text).toBe('value');
    expect(parsed?.descendantsOfType('preproc_parameter_group')[0]?.text).toBe(
      '#if FLAG\nconst\n#else\nvolatile\n#endif'
    );
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains guarded parameters after directive-separated prefixes', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const type of ['int', 'WORD']) {
      for (const prefix of ['const\n#line 20\n', '#if OTHER\nconst\n#endif\n']) {
        const tree = parser.parse(
          `typedef long WORD;\n#define OUT\n#define OPT\nvoid f(\n${prefix}${type}\n#if FLAG\nvolatile\n#else\nconst\n#endif\nOUT OPT value);`
        )!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
          expect(parameter?.childForFieldName('type')?.text).toBe(type);
          expect(parameter?.childForFieldName('declarator')?.text).toBe('value');
          expect(parameter?.descendantsOfType('preproc_parameter_group').length).toBeGreaterThan(0);
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains variadic arguments whose type comes from an included header', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(
    '#include "types.h"\n#include "markers.h"\nBEFORE(x)\nBEFORE(y)\nDECLARE(message, register External value, ...);\nint following(void);'
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('header_macro_invocation').map((node) => node.text)).toEqual([
      'BEFORE(x)',
      'BEFORE(y)',
    ]);
    const call = tree.rootNode.descendantsOfType('call_expression').find((node) => node.text.startsWith('DECLARE('));
    expect(call?.childForFieldName('arguments')?.text).toBe('(message, register External value, ...)');
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains an unnamed function parameter after annotations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const inner of [
      'int',
      'void',
      'signed',
      'unsigned',
      'long',
      'short',
      '_Atomic(int)',
      'typeof(0)',
      '_BitInt(8)',
    ]) {
      const tree = parser.parse(`typedef int WORD;\n#define IN(n)\n#define OUT\nvoid f(IN(1) OUT WORD (${inner}));`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        const declarator = parameter?.childForFieldName('declarator');
        expect(declarator?.type).toBe('abstract_function_declarator');
        expect(declarator?.descendantsOfType('parameter_declaration')[0]?.childForFieldName('type')?.text).toBe(inner);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps guarded annotations on unnamed parameters', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const type of ['int', 'struct S', 'WORD']) {
      for (const tail of ['', ' *', ' (*)(int)']) {
        const tree = parser.parse(
          `typedef long WORD; struct S { int member; };\n#define OUT\n#define OPT\nvoid f(${type}\n#if FLAG\nvolatile\n#else\nconst\n#endif\nOUT OPT${tail});`
        )!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
          expect(parameter?.childForFieldName('type')?.text).toBe(type);
          const declarator = parameter?.childForFieldName('declarator');
          // `OUT` can belong to the parameter or to its pointer in `int OUT OPT *`.
          if (type !== 'WORD' && tail === ' *') expect(declarator?.text).toMatch(/^(?:OUT )?OPT \*$/);
          else expect(declarator?.text).toBe(tail.trim() || undefined);
          if (declarator) expect(declarator.type.startsWith('abstract_')).toBe(true);
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains a qualifier group between parameter annotations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const tail of ['', ' *', ' value']) {
      const tree = parser.parse(
        `#define OUT\n#define OPT\nvoid f(int OUT\n#if FLAG\nvolatile\n#else\nconst\n#endif\nOPT${tail});`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        expect(parameter?.childForFieldName('type')?.text).toBe('int');
        expect(parameter?.childForFieldName('declarator')?.text).toBe(
          tail === ' *' ? 'OPT *' : tail.trim() || undefined
        );
        expect(parameter?.descendantsOfType('preproc_parameter_group')).toHaveLength(1);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains a known annotation inside a conditional parameter qualifier', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const tail of ['', ' *', ' value']) {
      const tree = parser.parse(
        `#define OUT\n#define OPT\nvoid f(int OUT\n#if FLAG\nconst OPT\n#else\nvolatile\n#endif\nOPT${tail});`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        expect(parameter?.childForFieldName('type')?.text).toBe('int');
        expect(parameter?.childForFieldName('declarator')?.text).toBe(
          tail === ' *' ? 'OPT *' : tail.trim() || undefined
        );
        const group = parameter?.descendantsOfType('preproc_parameter_group')[0];
        expect(group?.descendantsOfType('macro_specifier')[0]?.text).toBe('OPT');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains conditional annotations after callback parameters', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      'int callback(int)\n#if FLAG\nOUT\n#else\nOPT\n#endif',
      'int callback(int) OUT\n#if FLAG\nOPT\n#endif',
    ]) {
      const tree = parser.parse(`#define OUT\n#define OPT\nvoid f(${parameter});`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        const declarator = parsed?.childForFieldName('declarator');
        expect(declarator?.text).toBe('callback(int)');
        const group = parsed?.descendantsOfType('preproc_parameter_group')[0];
        expect(group?.descendantsOfType('macro_specifier')[0]?.text).toBe(
          parameter.includes('#if FLAG\nOUT') ? 'OUT' : 'OPT'
        );
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains conditional annotations after abstract parameter declarators', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const declarator of ['(*)(int)', '[2]']) {
      const tree = parser.parse(
        `typedef int WORD;\n#define OUT\n#define OPT\nvoid f(WORD ${declarator}\n#if FLAG\nOUT\n#else\nOPT\n#endif\n);\nint following(void);`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        expect(parameter?.childForFieldName('declarator')?.text).toBe(declarator);
        expect(parameter?.descendantsOfType('preproc_parameter_group')[0]?.text).toBe(
          '#if FLAG\nOUT\n#else\nOPT\n#endif'
        );
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains trailing annotations on abstract parameter groups', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const declarator of ['(*)(int)', '[2]']) {
      for (const directive of ['', '#line 30\n']) {
        for (const argument of ['2', 'const char *format']) {
          const tree = parser.parse(
            `typedef int WORD;\n#define OUT\n#define OPT\n#define TAIL(...)\nvoid f(WORD ${declarator}\n#if FLAG\nOUT\n#else\nOPT\n#endif\n${directive}TAIL(${argument}), int next);`
          )!;
          try {
            expect(tree.rootNode.hasError).toBe(false);
            const parameters = tree.rootNode.descendantsOfType('parameter_declaration');
            expect(parameters[0]?.childForFieldName('declarator')?.text).toBe(declarator);
            expect(parameters[0]?.descendantsOfType('call_expression')[0]?.text).toBe(`TAIL(${argument})`);
            expect(parameters.at(-1)?.childForFieldName('declarator')?.text).toBe('next');
          } finally {
            tree.delete();
          }
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains named parameters around declaration-shaped annotation calls', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      'TAIL(const char *format) OUT WORD value',
      'WORD OUT TAIL(const char *format) OPT value',
      'OUT TAIL(const char *format) OPT WORD value',
      'EXTRA(2) TAIL(const char *format) OUT WORD value',
      'TAIL(const char *format) OUT EXTRA(int x) WORD value',
    ]) {
      const tree = parser.parse(
        `typedef long WORD;\n#define OUT\n#define OPT\n#define TAIL(...)\n#define EXTRA(...)\nvoid f(${parameter}, int next);`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameters = tree.rootNode
          .descendantsOfType('parameter_list')[0]
          ?.namedChildren.filter((node) => node.type === 'parameter_declaration');
        expect(parameters).toHaveLength(2);
        expect(parameters?.[0]?.childForFieldName('type')?.text).toBe('WORD');
        expect(parameters?.[0]?.childForFieldName('declarator')?.text).toBe('value');
        expect(parameters?.[0]?.descendantsOfType('call_expression').map((node) => node.text)).toContain(
          'TAIL(const char *format)'
        );
        expect(parameters?.[1]?.childForFieldName('declarator')?.text).toBe('next');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains mixed abstract annotation tails across directives', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const declarator of ['*', '[2]']) {
      const tree = parser.parse(
        `typedef long WORD;\n#define OUT\n#define OPT\n#define TAIL(...)\nint f(WORD ${declarator}\n#if FLAG\nOUT\n#else\nOPT\n#endif\nTAIL(2)\n#line 50\nOUT TAIL(3), int next);`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameters = tree.rootNode
          .descendantsOfType('parameter_list')[0]
          ?.namedChildren.filter((node) => node.type === 'parameter_declaration');
        expect(parameters).toHaveLength(2);
        expect(parameters?.[0]?.descendantsOfType('call_expression').map((node) => node.text)).toEqual([
          'TAIL(2)',
          'TAIL(3)',
        ]);
        expect(parameters?.[1]?.childForFieldName('declarator')?.text).toBe('next');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains bracket attributes and qualifiers in abstract annotation tails', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const attribute = '[[clang::annotate_type("owned")]]';
  try {
    for (const [declarator, tail] of [
      ['*', `${attribute} TAIL(3)`],
      ['[2]', `${attribute} OUT`],
      ['*', 'TAIL(2) const OUT'],
      ['*', 'TAIL(2) const\n#line 50\nOUT TAIL(3)'],
      ['*', 'const\n#line 50\nTAIL(2) OUT *'],
    ] as const) {
      const tree = parser.parse(
        `typedef long WORD;\n#define OUT\n#define OPT\n#define TAIL(...)\nint f(WORD ${declarator}\n#if FLAG\nOUT\n#else\nOPT\n#endif\n${tail}, int next);`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameters = tree.rootNode
          .descendantsOfType('parameter_list')[0]
          ?.namedChildren.filter((node) => node.type === 'parameter_declaration');
        expect(parameters).toHaveLength(2);
        expect(parameters?.[0]?.childForFieldName('type')?.text).toBe('WORD');
        expect(parameters?.[0]?.text).toContain(tail);
        if (tail.includes(attribute)) {
          expect(parameters?.[0]?.descendantsOfType('attribute_declaration')[0]?.text).toBe(attribute);
        }
        expect(parameters?.[1]?.childForFieldName('declarator')?.text).toBe('next');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains known call annotations inside conditional parameter groups', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of [
      'int OUT\n#if FLAG\nconst TAIL(int)\n#else\nvolatile\n#endif\nOPT value',
      'int callback(int)\n#if FLAG\nTAIL(int)\n#else\nOUT\n#endif\nOPT',
    ]) {
      const tree = parser.parse(`#define OUT\n#define OPT\n#define TAIL(t)\nvoid f(${parameter});`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        expect(parsed?.childForFieldName('declarator')?.text).toBe(
          parameter.includes('callback') ? 'callback(int)' : 'value'
        );
        const group = parsed?.descendantsOfType('preproc_parameter_group')[0];
        expect(group?.descendantsOfType('call_expression')[0]?.text).toBe('TAIL(int)');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains declaration-shaped annotation arguments inside parameter groups', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(
    '#define TAIL(...)\nvoid f(int\n#if FLAG\nTAIL(const char *format, int (*callback)(int))\n#endif\nvalue);\nint following(void);'
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
    expect(parameter?.childForFieldName('declarator')?.text).toBe('value');
    expect(parameter?.descendantsOfType('call_expression')[0]?.childForFieldName('arguments')?.text).toBe(
      '(const char *format, int (*callback)(int))'
    );
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void);');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains conditional macro table boundaries after a bare marker', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(
    'START(table)\nUNUSED\n#ifdef FLAG\nITEM(one)\n#else\nUNUSED\n#endif\n#if OTHER\nITEM(two)\n#endif\nEND(table)\nint following;'
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('preproc_ifdef')[0]?.text).toBe(
      '#ifdef FLAG\nITEM(one)\n#else\nUNUSED\n#endif'
    );
    expect(tree.rootNode.descendantsOfType('preproc_if')[0]?.text).toBe('#if OTHER\nITEM(two)\n#endif');
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains nested table branches and following definitions', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const group =
    '#if FLAG\nITEM(one)\n#elif OTHER\nUNUSED\n#else\n#ifdef NESTED\nITEM(two)\n#else\nEMPTY\n#endif\n#endif';
  const tree = parser.parse(
    `#define START(n)\n#define ITEM(n) extern int n;\n#define UNUSED\n#define EMPTY\nSTART(table)\nUNUSED\nEMPTY\n#line 50\n${group}\nint following(void) { return 0; }`
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('preproc_if')[0]?.text).toBe(group);
    const definition = tree.rootNode.namedChildren.at(-1);
    expect(definition?.type).toBe('function_definition');
    expect(definition?.childForFieldName('declarator')?.text).toBe('following(void)');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains consecutive macro table groups and following definitions', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const first = '#if FLAG\nITEM(one)\n#else\nUNUSED\n#endif';
  const second = '#if OTHER\nEMPTY\n#else\nITEM(two)\n#endif';
  const tree = parser.parse(
    `#define START(n)\n#define ITEM(n) extern int n;\n#define UNUSED\n#define EMPTY\nSTART(table)\n#line 50\nUNUSED EMPTY\nITEM(zero)\n${first}\n#line 60\nEMPTY\n${second}\nint following(void) { return 0; }`
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('preproc_if').map((node) => node.text)).toEqual([first, second]);
    const definition = tree.rootNode.namedChildren.at(-1);
    expect(definition?.type).toBe('function_definition');
    expect(definition?.childForFieldName('declarator')?.text).toBe('following(void)');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains table calls around conditional groups and the following definition', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const first = '#if FLAG\nITEM(one)\n#else\nUNUSED\n#endif';
  const second = '#if OTHER\nEMPTY\n#else\nITEM(two)\n#endif';
  try {
    for (const prefix of ['UNUSED ITEM(zero)', 'ITEM(zero) EMPTY\nUNUSED', 'UNUSED\nEND(const char *p)']) {
      const tree = parser.parse(
        `#define START(...)\n#define END(...)\n#define ITEM(n) extern int n;\n#define UNUSED\n#define EMPTY\nSTART(table)\n${prefix}\n${first}\nEND(int count, int other)\n${second}\nEND(table)\nint following(void) { return 0; }`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('preproc_if').map((node) => node.text)).toEqual([first, second]);
        expect(tree.rootNode.descendantsOfType('header_macro_invocation').map((node) => node.text)).toContain(
          'END(int count, int other)'
        );
        const definition = tree.rootNode.namedChildren.at(-1);
        expect(definition?.type).toBe('function_definition');
        expect(definition?.childForFieldName('declarator')?.text).toBe('following(void)');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains separate calls in a macro-declared initializer', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(
    'struct X { int a[2]; int b[2]; };\n#define DEFINE_PER_CPU(type, name) type name\n#define BASE_INIT(a, b) {a, b}\nDEFINE_PER_CPU(struct X, table) = { BASE_INIT(1, 2), BASE_INIT(3, 4) };'
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const calls = tree.rootNode.descendantsOfType('call_expression').map((node) => node.text);
    expect(calls).toContain('BASE_INIT(1, 2)');
    expect(calls).toContain('BASE_INIT(3, 4)');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains ordinary file-scope items among macro table groups', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const first = '#if FLAG\nITEM(one)\n#else\nUNUSED\n#endif';
  const second = '#if OTHER\nITEM(two)\n#else\nUNUSED\n#endif';
  try {
    for (const [prefix, middle] of [
      ['extern int zero;', ''],
      ['typedef int count_t;', ''],
      ['', 'struct Count { int i; };'],
      ['', 'static inline int zero(void) { return 1; }'],
      ['', 'static_assert(1, "ok");'],
    ] as const) {
      const tree = parser.parse(
        `#define START(...)\n#define END(...)\n#define ITEM(n) extern int n;\n#define UNUSED\nSTART(table)\nUNUSED\n${prefix}\n${first}\n${middle}\n${second}\nEND(table)\nint following(void) { return 0; }`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('preproc_if').map((node) => node.text)).toEqual([first, second]);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void) { return 0; }');
        if (prefix.startsWith('typedef')) {
          const definition = tree.rootNode.descendantsOfType('type_definition')[0];
          expect(definition?.children.some((node) => node.type === 'typedef' && node.text === 'typedef')).toBe(true);
          expect(definition?.childForFieldName('declarator')?.text).toBe('count_t');
          expect(tree.rootNode.descendantsOfType('macro_specifier').some((node) => node.text === 'UNUSED')).toBe(true);
        }
        if (middle.startsWith('struct')) {
          expect(tree.rootNode.descendantsOfType('struct_specifier')[0]?.text).toBe(middle.slice(0, -1));
        }
        if (middle.startsWith('static inline')) {
          expect(tree.rootNode.descendantsOfType('function_definition').map((node) => node.text)).toContain(middle);
        }
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains a conditional before a table marker', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const group = '#if EXTRA\ntypedef int count_t;\n#else\nstruct Forward;\n#endif';
  try {
    for (const [later, close, markers] of [
      ['#if FLAG\nITEM(one)\n#endif', 'END(table)', 'UNUSED'],
      ['', 'END(table)', 'UNUSED'],
      ['', '', 'UNUSED'],
      ['', 'END(table)', 'UNUSED EMPTY'],
      ['', 'END(int (*callback)(int))', 'UNUSED\n#line 50\nEMPTY'],
      ['', 'END(table)', 'UNUSED ITEM(zero) EMPTY'],
      ['', 'DECL(last);', 'UNUSED\nstatic_assert(1, "ok");\nEMPTY'],
      ['', 'DECL(last);', 'UNUSED\nstatic_assert(1, "a");\nstatic_assert(1, "b");\nEMPTY'],
      ['', 'DECL(last);', 'UNUSED\nstatic_assert(1, "a");\nstatic_assert(1, "b");\nEMPTY WRAP_MARK'],
      [
        '',
        'DECL(last)\n#line 60\n#if FLAG\n/* note */\n#endif\n;',
        'UNUSED\nstatic_assert(1, "a");\nstatic_assert(1, "b");\nEMPTY WRAP_MARK',
      ],
      [
        '',
        'DECL(last)\n#line 60\n#if FLAG\n/* note */\n#endif\n;',
        'UNUSED\nstatic_assert(1, "a");\nstatic_assert(1, "b");\nEMPTY\nDECL(middle);\n#if FLAG\n/* gap */\n#endif\nWRAP_MARK',
      ],
      [
        '',
        'DECL(last)\n#line 60\n#if FLAG\n/* note */\n#endif\n;',
        'UNUSED\nDECL(zero);\nDECL(other);\nEMPTY\nDECL(middle);\n#if FLAG\n/* gap */\n#endif',
      ],
      [
        '',
        'DECL(last) [[maybe_unused]]\n#line 60\n#if FLAG\n/* note */\n#endif\n;',
        'UNUSED\nDECL(zero);\nDECL(other);\nEMPTY\nDECL(middle);\n#if FLAG\n/* gap */\n#endif',
      ],
      [
        '',
        'DECL(last) __asm__("real_symbol")\n#line 60\n#if FLAG\n/* note */\n#endif\n;',
        'UNUSED\nDECL(zero);\nDECL(other);\nEMPTY\nDECL(middle);\n#if FLAG\n/* gap */\n#endif',
      ],
      ['', 'END(table)', 'UNUSED\nDECL(zero);\nEMPTY'],
    ] as const) {
      const tree = parser.parse(
        `#define START(...)\n#define END(...)\n#define ITEM(n) extern int n;\n#define DECL(n) extern int n\n#define UNUSED\n#define EMPTY\n#define WRAP_MARK\nSTART(table)\n${group}\n${markers}\n${later}\n${close}\nint following(void) { return 0; }`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        expect(tree.rootNode.descendantsOfType('preproc_if')[0]?.text).toBe(group);
        if (later) {
          expect(tree.rootNode.descendantsOfType('header_macro_invocation').map((node) => node.text)).toContain(
            'ITEM(one)'
          );
        }
        if (close) {
          expect(
            tree.rootNode.descendantsOfType(['header_macro_invocation', 'call_expression']).map((node) => node.text)
          ).toContain(close.startsWith('DECL(last)') ? 'DECL(last)' : close.split('\n')[0]!.replace(/;$/, ''));
        }
        if (markers.includes('WRAP_MARK')) {
          expect(tree.rootNode.descendantsOfType('macro_specifier').map((node) => node.text)).toContain('WRAP_MARK');
        }
        if (close.includes('[[maybe_unused]]')) {
          expect(
            tree.rootNode.descendantsOfType('attribute_declaration').some((node) => node.text === '[[maybe_unused]]')
          ).toBe(true);
        }
        if (close.includes('__asm__')) {
          expect(
            tree.rootNode.descendantsOfType('gnu_asm_expression').some((node) => node.text === '__asm__("real_symbol")')
          ).toBe(true);
        }
        if (close.includes('#line 60')) {
          expect(tree.rootNode.descendantsOfType('preproc_call').some((node) => node.text.trim() === '#line 60')).toBe(
            true
          );
          expect(
            tree.rootNode.descendantsOfType('preproc_if').some((node) => node.text === '#if FLAG\n/* note */\n#endif')
          ).toBe(true);
        }
        if (markers.includes('DECL(middle)')) {
          expect(
            tree.rootNode.descendantsOfType(['header_macro_invocation', 'call_expression']).map((node) => node.text)
          ).toContain('DECL(middle)');
          expect(
            tree.rootNode.descendantsOfType('preproc_if').some((node) => node.text === '#if FLAG\n/* gap */\n#endif')
          ).toBe(true);
        }
        if (markers.includes('ITEM(zero)')) {
          expect(tree.rootNode.descendantsOfType('header_macro_invocation').map((node) => node.text)).toContain(
            'ITEM(zero)'
          );
        }
        const definition = tree.rootNode.descendantsOfType('function_definition').at(-1);
        expect(definition?.childForFieldName('declarator')?.text).toBe('following(void)');
        expect(definition?.childForFieldName('body')?.text).toBe('{ return 0; }');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains a conditional after a semicolon-terminated macro call', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const group = '#ifdef FLAG\nint middle;\n#endif';
  const tree = parser.parse(`#define ATTR(x) extern int x\nATTR(first);\n${group}\nint following(void) { return 0; }`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('call_expression')[0]?.text).toBe('ATTR(first)');
    expect(tree.rootNode.descendantsOfType('preproc_ifdef')[0]?.text).toBe(group);
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following(void) { return 0; }');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains a tagged pointer parameter after an annotation', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse('struct S { int member; }; void f(struct S __user *value);')!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
    expect(parameter?.childForFieldName('type')?.text).toBe('struct S');
    expect(parameter?.childForFieldName('declarator')?.text).toBe('__user *value');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('retains names after repeated call annotations', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const parameter of ['IN(1) SIZE(2) OUT WORD value', 'OUT IN(1) SIZE(2) WORD (*value)(void)']) {
      for (const definitions of ['#define IN(n)\n#define SIZE(n)\n#define OUT', '#include "annotations.h"']) {
        const tree = parser.parse(`typedef long WORD;\n${definitions}\nvoid f(${parameter});\nint following;`)!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
          expect(parsed?.childForFieldName('type')?.text).toBe('WORD');
          expect(parsed?.childForFieldName('declarator')?.text).toContain('value');
          expect(parsed?.descendantsOfType('call_expression').map((node) => node.text)).toEqual(['IN(1)', 'SIZE(2)']);
          expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains call annotations after a known parameter type', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const definitions of ['#define IN(n)\n#define SIZE(n)\n#define OUT', '#include "annotations.h"']) {
      for (const [parameter, declarator] of [
        ['IN(1) OUT WORD SIZE(2)', undefined],
        ['WORD OUT IN(1) *', '*'],
        ['WORD IN(1) OUT value', 'value'],
      ]) {
        const tree = parser.parse(`typedef long WORD;\n${definitions}\nvoid f(${parameter});\nint following;`)!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
          expect(parsed?.childForFieldName('type')?.text).toBe('WORD');
          expect(parsed?.childForFieldName('declarator')?.text).toBe(declarator);
          expect(parsed?.descendantsOfType('call_expression').length).toBeGreaterThan(0);
          expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains a function parameter name before a trailing annotation', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const inner of ['int', 'void', 'WORD', 'int, int', 'int *']) {
      const tree = parser.parse(
        `typedef long WORD;\n#define OUT\nvoid f(WORD callback(${inner}) OUT) { (void)callback; }`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        const declarator = parameter?.childForFieldName('declarator');
        expect(declarator?.type).toBe('function_declarator');
        expect(declarator?.childForFieldName('declarator')?.text).toBe('callback');
        expect(parameter?.descendantsOfType('macro_specifier').some((node) => node.text === 'OUT')).toBe(true);
      } finally {
        tree.delete();
      }
    }
    const annotated = parser.parse('typedef long WORD;\n#define ANN(t)\n#define OUT\nvoid f(WORD ANN(int) OUT);')!;
    try {
      expect(annotated.rootNode.hasError).toBe(false);
      const parameter = annotated.rootNode.descendantsOfType('parameter_declaration')[0];
      expect(parameter?.childForFieldName('declarator')).toBeNull();
      expect(parameter?.descendantsOfType('call_expression')[0]?.text).toBe('ANN(int)');
    } finally {
      annotated.delete();
    }
    for (const suffix of ['\n#line 20\nOUT', ' OUT\n#line 20\nOPT', '\n#line 20\nTAIL(int)']) {
      const tree = parser.parse(
        `typedef long WORD;\n#define OUT\n#define OPT\n#define TAIL(t)\nvoid f(WORD callback(int)${suffix}) { (void)callback; }`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        const declarator = parameter?.childForFieldName('declarator');
        expect(declarator?.type).toBe('function_declarator');
        expect(declarator?.childForFieldName('declarator')?.text).toBe('callback');
        expect(parameter?.descendantsOfType('preproc_call')[0]?.text).toBe('#line 20\n');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains post-type calls after ordinary and qualified types', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const [type, parameter] of [
      ['int', 'int IN(1) OUT SIZE(2) value'],
      ['WORD', 'const WORD IN(1) OUT value'],
      ['struct S', 'struct S IN(1) OUT SIZE(2) *'],
    ] as const) {
      const tree = parser.parse(
        `typedef long WORD; struct S { int member; };\n#define IN(n)\n#define SIZE(n)\n#define OUT\nvoid f(${parameter});`
      )!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        expect(parsed?.childForFieldName('type')?.text).toBe(type);
        expect(parsed?.childForFieldName('declarator')?.text).toBe(parameter.endsWith('*') ? '*' : 'value');
        expect(parsed?.descendantsOfType('call_expression')[0]?.text).toBe('IN(1)');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('retains leading call annotations after directive-separated qualifiers', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const prefix of ['const\n#line 20\n', '#if FLAG\nconst\n#else\nvolatile\n#endif\n']) {
      for (const tail of ['value', '*']) {
        const tree = parser.parse(
          `typedef long WORD;\n#define IN(n)\n#define SIZE(n)\n#define OUT\nvoid f(\n${prefix}IN(1) OUT SIZE(2) WORD ${tail});`
        )!;
        try {
          expect(tree.rootNode.hasError).toBe(false);
          const parameter = tree.rootNode.descendantsOfType('parameter_declaration')[0];
          expect(parameter?.childForFieldName('type')?.text).toBe('WORD');
          expect(parameter?.childForFieldName('declarator')?.text).toBe(tail);
          expect(parameter?.descendantsOfType('call_expression').map((node) => node.text)).toEqual([
            'IN(1)',
            'SIZE(2)',
          ]);
          const directive = prefix.startsWith('const') ? 'preproc_call' : 'preproc_parameter_group';
          expect(parameter?.descendantsOfType(directive)[0]?.text).toContain(
            prefix.startsWith('const') ? '#line 20' : '#if FLAG'
          );
        } finally {
          tree.delete();
        }
      }
    }
  } finally {
    parser.delete();
  }
});

test.each([
  ['int', ''],
  ['int', ' *'],
  ['struct S', ' *'],
])('retains an unnamed %s parameter after a call annotation', async (type, tail) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse(
    `struct S { int member; };\n#define IN(n)\n#define OUT\nvoid f(IN(1) OUT ${type}${tail});\nint following;`
  )!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
    expect(parsed?.childForFieldName('type')?.text).toBe(type);
    expect(parsed?.childForFieldName('declarator')?.text).toBe(tail.trim() || undefined);
    expect(parsed?.descendantsOfType('call_expression').some((node) => node.text === 'IN(1)')).toBe(true);
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test.each([
  ['IN(1) SIZE(2) OUT WORD', ['IN(1)', 'SIZE(2)']],
  ['IN(1) OUT SIZE(2) WORD', ['IN(1)', 'SIZE(2)']],
  ['OUT IN(1) WORD', ['IN(1)']],
])('retains repeated call annotations in %s', async (parameter, calls) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    for (const definitions of ['#define IN(n)\n#define SIZE(n)\n#define OUT', '#include "annotations.h"']) {
      const tree = parser.parse(`typedef int WORD;\n${definitions}\nvoid f(${parameter});\nint following;`)!;
      try {
        expect(tree.rootNode.hasError).toBe(false);
        const parsed = tree.rootNode.descendantsOfType('parameter_declaration')[0];
        expect(parsed?.childForFieldName('type')?.text).toBe('WORD');
        expect(parsed?.childForFieldName('declarator')).toBeNull();
        expect(parsed?.descendantsOfType('call_expression').map((node) => node.text)).toEqual(calls);
        expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('keeps a macro row at the end of a conditional group from swallowing the following declaration', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  try {
    const tree = parser.parse('#define D(n) int x\nD(a);\n#ifdef B\nint y;\nROWS\n#endif\nint following;\n');
    if (!tree) throw new Error('Parsing returned no tree.');
    try {
      const { type, namedChildren } = tree.rootNode;
      expect(type).toBe('translation_unit');
      expect(namedChildren.map((node) => node.type)).toContain('preproc_ifdef');
      expect(namedChildren.at(-1)?.type).toBe('declaration');
      expect(namedChildren.at(-1)?.text).toBe('int following;');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});
