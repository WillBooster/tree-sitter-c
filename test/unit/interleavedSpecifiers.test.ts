import fs from 'node:fs';

import { Language, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

test('preserves declaration types and names when size and signedness specifiers are interleaved', async () => {
  await Parser.init();
  const language = await Language.load('tree-sitter-c.wasm');
  const parser = new Parser().setLanguage(language);
  const original = fs.readFileSync('test/fixtures/interleavedSpecifiers.c', 'utf8');
  const tree = parser.parse(original)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(
      tree.rootNode
        .descendantsOfType([
          'declaration',
          'function_definition',
          'field_declaration',
          'type_definition',
          'parameter_declaration',
          'type_descriptor',
        ])
        .map((node) => [node.type, node.childForFieldName('type')?.text, node.childForFieldName('declarator')?.text])
    ).toEqual([
      ['declaration', 'long static int', 'x'],
      ['declaration', 'int static long', 'y'],
      ['declaration', 'signed static char', 'z'],
      ['declaration', 'unsigned const int', 'qualified'],
      ['declaration', 'unsigned __attribute__((aligned(8))) int', 'aligned'],
      ['function_definition', 'int static long inline long', 'function(void)'],
      ['parameter_declaration', 'void', undefined],
      ['field_declaration', 'unsigned const long', 'field'],
      ['type_definition', 'unsigned const long int', 'Alias'],
      ['declaration', 'unsigned static _BitInt(17)', 'bitValue'],
      ['function_definition', 'int', 'after(register unsigned const int argument)'],
      ['parameter_declaration', 'unsigned const int', 'argument'],
      ['declaration', 'unsigned register long', 'local = argument'],
      ['type_descriptor', 'unsigned const long', undefined],
      ['type_descriptor', '__int128 __attribute__((aligned(8))) unsigned', undefined],
      ['declaration', 'int', 'ordinary'],
      ['declaration', 'long', 'untyped'],
    ]);
    expect(tree.rootNode.descendantsOfType('enum_specifier')[0]?.childForFieldName('underlying_type')?.text).toBe(
      'unsigned __attribute__((aligned(8))) int'
    );
    for (const replacement of ['long int', 'int static long', 'long static int']) {
      const variant = parser.parse(replacement + original.slice(original.indexOf(' x;')))!;
      try {
        expect(variant.rootNode.hasError).toBe(false);
        expect(variant.rootNode.firstNamedChild?.childForFieldName('declarator')?.text).toBe('x');
        expect(variant.rootNode.firstNamedChild?.childForFieldName('type')?.text).toBe(replacement);
      } finally {
        variant.delete();
      }
    }
  } finally {
    tree.delete();
    parser.delete();
  }
});
