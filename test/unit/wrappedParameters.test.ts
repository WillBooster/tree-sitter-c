import { Language, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

test('keeps complete definitions around export markers and wrapped parameters with header types', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const source = `PUBLIC int API start ARGS((Handle h, int mode,
    const char *name, int size)) { return open(h, mode, name, size); }
PUBLIC int API finish ARGS((Handle h, int flags,
    const char *name, int size)) { if (flags) flush(h); return close(h); }`;
  const tree = parser.parse(source)!;
  try {
    expect(
      tree.rootNode
        .descendantsOfType('function_definition')
        .map((definition) => [
          definition.childForFieldName('declarator')?.childForFieldName('declarator')?.text,
          definition.childForFieldName('body')?.text,
        ])
    ).toEqual([
      ['start', '{ return open(h, mode, name, size); }'],
      ['finish', '{ if (flags) flush(h); return close(h); }'],
    ]);
  } finally {
    tree.delete();
    parser.delete();
  }
});
