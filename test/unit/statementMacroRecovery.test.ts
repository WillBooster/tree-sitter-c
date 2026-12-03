import fs from 'node:fs';
import path from 'node:path';

import { Language, Parser, type Tree } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { hasSupertype } from '../helpers/ast.ts';
import { parseNativeFiles } from '../helpers/nativeParse.ts';

const root = path.resolve(import.meta.dirname, '../..');
const fixture = 'test/fixtures/statementMacros.c';
const source = fs.readFileSync(path.join(root, fixture), 'utf8');

test('recovers from statement-like macros in Wasm and native builds', { timeout: 300_000 }, async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(path.join(root, 'tree-sitter-c.wasm')));
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(true);
  } finally {
    tree.delete();
    parser.delete();
  }
  const rootNode = parseNativeFiles(root, path.join(root, '.tmp/statement-macro-recovery-lib'), [fixture])[0]!
    .rootNode!;
  expect(rootNode.descendantsOfType(['ERROR', 'MISSING']).length).toBeGreaterThan(0);
});

test.each(['}', 'GENERATE(a)\nGENERATE(b)\nGENERATE(c)\n#define BOUNDARY 1'])(
  'retains ordinary declarations in following bodies after %s',
  async (prefix) => {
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
  }
);
