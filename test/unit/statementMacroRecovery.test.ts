import path from 'node:path';

import { Language, Parser, type Tree } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { hasSupertype } from '../helpers/ast.ts';

const root = path.resolve(import.meta.dirname, '../..');

test('retains declarations after standalone calls', async () => {
  const prefix = 'GENERATE(a)\nGENERATE(b)\nGENERATE(c)\n#define BOUNDARY 1';
  await Parser.init();
  const language = await Language.load(path.join(root, 'tree-sitter-c.wasm'));
  const parser = new Parser().setLanguage(language);
  const body = `int f(void) {
const T* const a0 = x+y;
F fn = call(x,y);
T const answer = MIN(x,y);
T const other = x ? y : z;
}
int following(void){return 0;}
`;
  const fullSource = `${prefix}\n${body}`;
  const tree = parser.parse(fullSource)!;
  const check = (current: Tree, text: string): void => {
    const functions = current.rootNode.descendantsOfType('function_definition');
    const block = functions
      .find((node) => node.childForFieldName('declarator')?.text === 'f(void)')!
      .childForFieldName('body')!;
    expect(block.hasError).toBe(false);
    expect(block.namedChildren.map((node) => node.type)).toEqual(Array.from({ length: 4 }, () => 'declaration'));
    expect(block.namedChildren.map((node) => node.childForFieldName('type')?.text)).toEqual(['T', 'F', 'T', 'T']);
    expect(block.namedChildren.map((node) => node.childForFieldName('declarator')?.text)).toEqual([
      '* const a0 = x+y',
      'fn = call(x,y)',
      'answer = MIN(x,y)',
      'other = x ? y : z',
    ]);
    expect(
      block
        .descendantsOfType('declaration')
        .filter((node) => node.childForFieldName('declarator')?.isNamed)
        .map((node) => node.childForFieldName('type'))
        .filter((type) => hasSupertype(language, type, 'type_specifier'))
        .map((type) => type.text)
    ).toEqual(['T', 'F', 'T', 'T']);
    const following = functions.at(-1)!;
    expect([following.text, following.startIndex, following.endIndex]).toEqual([
      'int following(void){return 0;}',
      text.indexOf('int following'),
      text.length - 1,
    ]);
  };
  try {
    check(tree, fullSource);
    const fresh = parser.parse(body)!;
    try {
      check(fresh, body);
      expect(fresh.rootNode.hasError).toBe(false);
    } finally {
      fresh.delete();
    }
  } finally {
    tree.delete();
    parser.delete();
  }
});

test.each([
  ['  f(1)\n  g(2);', true],
  ['  f(1)\n\n  // g\n  g(2);', true],
  ['  g(2);\n  f(1)', true],
  ['  printf("a")\n  return;', true],
  ['  if (x) {\n    printf("a")\n  }', true],
  ['#define CLUSTER_MIN_REJOIN_DELAY 500\n  clusterDoBeforeSleep(1)\n  g(2);', true],
  ['  STEP(1)\n  g(2);', false],
  ['  g(2);\n  swap_items(a, b)', false],
  ['  for_each_item(item, list)\n    visit(item);', false],
  ['  FOR_EACH_ITEM(item, list)\n    visit(item);', false],
  ['  every(1000) visit(item);', false],
])(
  'reports a missing semicolon in %j only after a call that is not known to be a macro',
  async (statements, hasError) => {
    await Parser.init();
    const parser = new Parser().setLanguage(await Language.load(path.join(root, 'tree-sitter-c.wasm')));
    const tree = parser.parse(
      `#define swap_items(x, y) x ^= y;\n#define every(ms) if (due(ms))\nvoid f(void) {\n${statements}\n}\n`
    )!;
    expect(tree.rootNode.hasError).toBe(hasError);
    tree.delete();
    parser.delete();
  }
);
