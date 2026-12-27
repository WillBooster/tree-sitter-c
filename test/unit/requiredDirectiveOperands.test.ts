import { Language, Parser } from '@willbooster/web-tree-sitter';
import { beforeAll, expect, test } from 'vitest';

let language: Language;

beforeAll(async () => {
  await Parser.init();
  language = await Language.load('tree-sitter-c.wasm');
});

test.each(['ifdef', 'ifndef'])('keeps the #%s name between initializer macros', (directive) => {
  const entries = '  ENTRY\n'.repeat(5);
  const source = `int table[] = {
  ENTRY BASE+1,
  ENTRY MAKE(a, b),
  PREFIX L"wide", PREFIX u8"bytes", PREFIX R"(raw)",
${entries}#${directive} ACTIVE
  ITEM
#endif
${entries}  0
};
`;
  withTree(source, (tree) => {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('binary_expression')[0]?.text).toBe('BASE+1');
    expect(tree.rootNode.descendantsOfType('concatenated_string').map((node) => node.text)).toEqual([
      'PREFIX L"wide"',
      'PREFIX u8"bytes"',
      'PREFIX R"(raw)"',
    ]);
    const [call] = tree.rootNode.descendantsOfType('call_expression');
    expect(call?.childForFieldName('function')?.text).toBe('MAKE');
    expect(call?.childForFieldName('arguments')?.text).toBe('(a, b)');
    const guard = tree.rootNode.descendantsOfType('preproc_ifdef')[0]!;
    expect(guard.childForFieldName('name')?.text).toBe('ACTIVE');
    expect(guard.lastNamedChild?.text).toBe('ITEM');
  });
});

test.each(['ifdef', 'ifndef', 'elifdef', 'elifndef'])('keeps the entire #%s initializer value', (directive) => {
  const opener = directive.startsWith('elif') ? '#if 0\n0\n' : '';
  for (const gap of ['/* first\nsecond */', '\\\n ', '_Pragma("once") ']) {
    const value = `${opener}#${directive} ${gap}ACTIVE
  PRIMARY
#else
  SECONDARY
#endif`;
    const source = `int item =
${value}
;
`;
    withTree(source, (tree) => {
      expect(tree.rootNode.hasError, source).toBe(false);
      const [initializer] = tree.rootNode.descendantsOfType('init_declarator');
      expect(initializer?.childForFieldName('value')?.text).toBe(value);
      const [guard] = tree.rootNode.descendantsOfType(['preproc_ifdef', 'preproc_elifdef']);
      expect(guard?.childForFieldName('name')?.text).toBe('ACTIVE');
      expect(guard?.childForFieldName('alternative')?.lastNamedChild?.text).toBe('SECONDARY');
    });
  }
});

test.each(['\n', '\r', '\r\n', '\n\r'])(
  'rejects missing directive operands outside conditional groups with newline %j',
  (newline) => {
    for (const name of ['define', 'undef', 'line', 'include', 'include_next', 'embed', 'ifdef', 'ifndef']) {
      const end = name.startsWith('if') ? '#endif\n' : '';
      for (const gap of ['', ' \t', '/**/', '/* first\nsecond */']) {
        const source = `#${name}${gap}\n#\nint following;\n${end}`.replaceAll('\n', newline);
        withTree(source, (tree) => expect(tree.rootNode.hasError, source).toBe(true));
      }
      withTree(`#${name}`, (tree) => expect(tree.rootNode.hasError).toBe(true));
      const spliced = `#${name.slice(0, 2)}\\\n${name.slice(2)}\nint following;\n${end}`.replaceAll('\n', newline);
      withTree(spliced, (tree) => expect(tree.rootNode.hasError, spliced).toBe(true));
    }
  }
);

test.each([
  ['undef', 'NAME'],
  ['undef', '_Pragma'],
  ['undef', '_Pragma("GCC diagnostic push")'],
  ['line', '200'],
  ['line', '200 "path/*literal*/.h"'],
])('preserves an operand after #%s: %s', (name, operand) => {
  for (const gap of [' ', '/**/', '/* first\nsecond */', '\\\n ']) {
    const source = `#${name}${gap}${operand}\nint following;\n`;
    withTree(source, (tree) => {
      expect(tree.rootNode.hasError, source).toBe(false);
      const call = tree.rootNode.descendantsOfType('preproc_call')[0];
      expect(call?.childForFieldName('directive')?.text).toBe(`#${name}`);
      expect(call?.childForFieldName('argument')?.text).toBe(operand);
      expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
    });
  }
  const source = `#${name} ${operand}`;
  withTree(source, (tree) => {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.endIndex).toBe(source.length);
    expect(tree.rootNode.descendantsOfType('preproc_call')[0]?.childForFieldName('argument')?.text).toBe(operand);
  });
});

test.each([
  ['', 'int following;\n'],
  ['enum E {\n', 'VALUE\n};\n'],
  ['struct S {\n', 'int value;\n};\n'],
  ['void f(void) {\n', 'int following;\n}\n'],
])('preserves ignored directive operands within conditional groups after %j', (prefix, suffix) => {
  const source = `${prefix}#if 0\n#if 1\n#undef\n#undef 1\n#undef X Y\n#endif\n#line\n#endif\n${suffix}`;
  withTree(source, (tree) => {
    expect(tree.rootNode.hasError, source).toBe(false);
    expect(
      tree.rootNode.descendantsOfType('preproc_call').map((node) => node.childForFieldName('directive')?.text)
    ).toEqual(expect.arrayContaining(['#undef', '#line']));
  });
});

test.each([
  '#define _Pragma',
  '#define _Pragma(x)',
  '#define _Pragma(/* comment */x)',
  '#define _Pragma (x)',
  '#undef _Pragma',
  '#ifdef _Pragma\n#endif',
])('accepts _Pragma as the operand of %j', (directive) => {
  withTree(`${directive}\nint following;\n`, (tree) => {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
  });
});

test.each([
  '#include _Pragma("once")',
  '#include_next _Pragma("once")',
  '#embed _Pragma("once")',
  '#line _Pragma("once")',
  '#ifdef _Pragma("once")\n#endif',
  '#ifndef _Pragma("once")\n#endif',
  '#define _Pragma("once")',
  '#define _Pragma ( u8"once" )',
  '#define _Pragma/* comment */(/* comment */"once")',
  '#define _Pragma\v(\fu8R"(once)")',
  '#define _Pragma\\\n("once")',
  '#ifdef _Pragma/* comment */("once")\n#endif',
])('rejects a _Pragma operator in place of the operand of %j', (directive) => {
  withTree(`${directive}\nint following;\n`, (tree) => expect(tree.rootNode.hasError).toBe(true));
});

test('accepts an operand after a _Pragma operator', () => {
  withTree('#line _Pragma("once") 5\nint following;\n', (tree) => {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.namedChildren.at(-1)?.text).toBe('int following;');
  });
});

test('requires operands again after leaving a conditional group', () => {
  withTree('#if 0\n#undef\n#line\n#endif\n#undef\nint following;\n', (tree) => {
    expect(tree.rootNode.hasError).toBe(true);
  });
  for (const closer of [String.raw`endif\u00e9`, String.raw`endif\U000000e9`, 'endifé']) {
    withTree(`#if 0\n#${closer}\n#undef\n#endif\nint following;\n`, (tree) => {
      expect(tree.rootNode.hasError, closer).toBe(false);
    });
  }
  for (const opener of [String.raw`if\u00e9`, String.raw`ifdef\u00e9`, String.raw`ifndef\u00e9`, 'ifé']) {
    withTree(`#if 0\n#${opener}\n#endif\n#undef\nint following;\n`, (tree) => {
      const conditional = tree.rootNode.firstNamedChild!;
      expect([conditional.type, conditional.hasError], opener).toEqual(['preproc_if', false]);
      expect(
        conditional.descendantsOfType('preproc_call').map((node) => node.text.trim()),
        opener
      ).toEqual([`#${opener}`]);
      expect(tree.rootNode.children.find((node) => node.type === 'ERROR')?.text.trim(), opener).toBe('#undef');
    });
  }
  for (const malformed of [
    '#if≤1\nint following;\n',
    '#if–1\nint following;\n',
    String.raw`#if\U00110000` + '\nint following;\n',
    String.raw`#if\uD800` + '\nint following;\n',
    String.raw`#if\u0041` + '\nint following;\n',
    String.raw`#if\u2264` + '\nint following;\n',
  ]) {
    withTree(malformed, (tree) => expect(tree.rootNode.hasError, malformed).toBe(true));
  }
  for (const spaced of [
    '#undef MARKER\\ \n\n#if 0\n#endif\\u00\\ \ne9;\n#undef\nint following;\n',
    '#if 0\n#endif\\\\ \nu00e9;\n#undef\nint following;\n',
    '#if 0\n#endif\\ \n\\u00e9;\n#undef\nint following;\n',
    '#if 0\n#endif\\\t\r\n\\U000000E9;\n#undef\nint following;\n',
  ]) {
    withTree(spaced, (tree) => {
      expect(
        tree.rootNode.children.filter((node) => node.type === 'ERROR').map((node) => node.text.trim()),
        spaced
      ).toContain('#undef');
    });
  }
  for (const symbol of ['≤', '©']) {
    for (const line of [`#define X A${symbol}R"(x"`, `#vendor${symbol}R"(x"`]) {
      withTree(`#if 0\n${line}\n#endif\nint following;\n`, (tree) => {
        expect(tree.rootNode.hasError, line).toBe(false);
        expect(tree.rootNode.namedChildren.at(-1)?.text, line).toBe('int following;');
      });
    }
  }
  for (const prefix of ['/* #if 0 */\n', 'char *text = "#if 0";\n']) {
    withTree(`${prefix}#line\nint following;\n`, (tree) => expect(tree.rootNode.hasError).toBe(true));
  }
});

function withTree(source: string, check: (tree: NonNullable<ReturnType<Parser['parse']>>) => void): void {
  const parser = new Parser().setLanguage(language);
  const tree = parser.parse(source)!;
  try {
    check(tree);
  } finally {
    tree.delete();
    parser.delete();
  }
}
