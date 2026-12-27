import path from 'node:path';

import { Language, Parser, type Tree } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { hasSupertype } from '../helpers/ast.ts';

const root = path.resolve(import.meta.dirname, '../..');

test('keeps functions after conditional macro rows outside a later error', async () => {
  const source = String.raw`#define ROW(X) \
    X

ROW(red)
ROW(green)
ROW(blue)
#ifndef SKIP
ROW(orange)
#endif

static int
count(void)
{
    return 0;
}

/* unfinished
`;
  await Parser.init();
  const language = await Language.load(path.join(root, 'tree-sitter-c.wasm'));
  const parser = new Parser().setLanguage(language);
  const tree = parser.parse(source)!;
  try {
    const definition = tree.rootNode.namedChildren.find((node) => node.type === 'function_definition');
    expect(definition?.childForFieldName('declarator')?.text).toBe('count(void)');
  } finally {
    tree.delete();
    parser.delete();
  }
});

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
