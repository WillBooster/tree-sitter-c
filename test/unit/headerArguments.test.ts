import { Language, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

test('keeps a nested header path inside the first argument of a conditional call', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load('tree-sitter-c.wasm'));
  const tree = parser.parse('#if AVAILABLE(vendor/os/api.h, 2)\nint on;\n#else\nint off;\n#endif\n')!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const directive = tree.rootNode.firstNamedChild!;
    const args = directive.childForFieldName('condition')!.childForFieldName('arguments')!;
    expect(args.children.map((node) => node.text)).toEqual(['(', 'vendor/os/api.h', ',', '2', ')']);
    expect(directive.childForFieldName('alternative')?.text.trim()).toBe('#else\nint off;');
  } finally {
    tree.delete();
    parser.delete();
  }
});
