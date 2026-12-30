import path from 'node:path';

import { Language, Parser, type Tree } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { hasSupertype } from '../helpers/ast.ts';

const root = path.resolve(import.meta.dirname, '../..');

test('keeps function boundaries after malformed conditional text and annotations', async () => {
  const branch = '#if COUNT > 2\n  Repeat STEP() COUNT-2 more times\n#endif';
  const fill = `void fill(State *p) {
  prepare(p);
${branch}
  while (p->left) { run(); }
}`;
  const allocate = 'void *ATTR(malloc) SIZE(1) allocate(size_t size) { return 0; }';
  const unlock = 'static inline void RELEASE(lock) async_fn unlock(Node **p) { release(); }';
  const after = 'int after(void) { return 1; }';
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(path.join(root, 'tree-sitter-c.wasm')));
  const tree = parser.parse(`${fill}\n${allocate}\n${unlock}\n${after}`)!;
  try {
    const functions = tree.rootNode.namedChildren.filter((node) => node.type === 'function_definition');
    expect(functions.map((node) => node.text)).toEqual([fill, allocate, unlock, after]);
    const body = functions[0]!.childForFieldName('body')!;
    expect(body.namedChildren.at(-2)?.text).toBe(branch);
    expect(body.lastNamedChild?.type).toBe('while_statement');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps the alternative after a group of functions with macro bodies', async () => {
  const stubs = Array.from({ length: 10 }, (_, i) => `void f${i}(T *p) STUB`);
  const definition = 'void f0(T *p) { run(p); }';
  const source = `#ifdef FEATURE
#define STUB { trap(); }
${stubs.join('\n')}
#undef STUB
#else
${definition}
#endif
`;
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(path.join(root, 'tree-sitter-c.wasm')));
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const group = tree.rootNode.firstNamedChild!;
    const functions = group.namedChildren.filter((node) => node.type === 'function_definition');
    expect(functions.map((node) => node.text)).toEqual(stubs);
    expect(functions[0]?.childForFieldName('body')?.text).toBe('STUB');
    const alternative = group.childForFieldName('alternative');
    expect(alternative?.type).toBe('preproc_else');
    expect(alternative?.firstNamedChild?.text).toBe(definition);
  } finally {
    tree.delete();
    parser.delete();
  }
});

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

test('keeps a function body and nested calls during recovery around macros', async () => {
  const nested = 'IF_ENABLED(, &slot)';
  const body = `{
  prep(ctx);
  result = collect(list, OPTIONS ${nested});
  return finish(ctx, ms);
}`;
  const source = `static Obj *stub(Obj *ctx)
BODY(stub)
static Obj *process(Obj *ctx, int ms)
${body}`;
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(path.join(root, 'tree-sitter-c.wasm')));
  const tree = parser.parse(source)!;
  try {
    const block = tree.rootNode.descendantsOfType('function_definition').at(-1)?.childForFieldName('body');
    expect(block?.text).toBe(body);
    expect(block?.descendantsOfType('call_expression').map((call) => call.text)).toContain(nested);
  } finally {
    tree.delete();
    parser.delete();
  }
});
