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

const SOURCE_PREFIX = '#define swap_items(x, y) x ^= y;\n#define every(ms) if (due(ms))\nvoid f(void) {\n';

test.each([
  ['  free(p)', '  return;'],
  ['  free(p)', '  g();'],
  ['  free(p)', '  p = 0;'],
  ['  printf("a")', '  return;'],
  ['  if (x) free(p)', '  g();'],
  ['  f(1)\n\n  // g', '  g(2);'],
  ['  f(1)', '  (*g)(2);'],
  ['  f(1)', '  *p = 2;'],
  ['#define CLUSTER_MIN_REJOIN_DELAY 500\n  clusterDoBeforeSleep(1)', '  g(2);'],
])('reports the missing semicolon of %j and keeps %j', async (call, statement) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(path.join(root, 'tree-sitter-c.wasm')));
  const tree = parser.parse(`${SOURCE_PREFIX}${call}\n${statement}\n}\n`)!;
  const statements = tree.rootNode.descendantsOfType('compound_statement')[0]!.namedChildren;
  const last = statements.at(-1)!;
  expect(statements.slice(0, -1).some((node) => node.hasError)).toBe(true);
  expect([last.text, last.type.endsWith('_statement'), last.hasError]).toEqual([statement.trim(), true, false]);
  tree.delete();
  parser.delete();
});

test('reports a missing semicolon at the end of a block', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(path.join(root, 'tree-sitter-c.wasm')));
  const tree = parser.parse(`${SOURCE_PREFIX}  if (x) {\n    printf("a")\n  }\n  g();\n  free(p)\n}\n`)!;
  const missing = tree.rootNode.descendantsOfType(';').filter((node) => node.isMissing);
  expect(missing.map((node) => node.startPosition.row)).toEqual([4, 7]);
  tree.delete();
  parser.delete();
});

test.each([
  '  STEP(1)\n  g(2);',
  '  _NOTE(ARGUNUSED(a))\n  int *b;',
  '  g(2);\n  swap_items(a, b)',
  '  for_each_item(item, list)\n    visit(item);',
  '  FOR_EACH_ITEM(item, list)\n    visit(item);',
  '  every(1000) visit(item);',
  '  scoped_guard(a)\n  scoped_guard(b) {\n    g();\n  }',
  '  pthread_cleanup_push(g, 0)\n  h(2);\n  pthread_cleanup_pop(1)',
  '  __pragma(warning(push))\n  g();',
  '  if (x) g();\n  _Pragma("once")\n  g();',
  '}\nmodule_init(f)\nvoid g(void) {\n  f();',
  '  struct s {\n    lock_define(, lock)\n    int a;\n    lock_define(, other)\n  };',
])('accepts the macros of %j without a semicolon', async (statements) => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(path.join(root, 'tree-sitter-c.wasm')));
  const tree = parser.parse(`${SOURCE_PREFIX}${statements}\n}\n`)!;
  expect(tree.rootNode.hasError).toBe(false);
  tree.delete();
  parser.delete();
});
