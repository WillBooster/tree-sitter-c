import fs from 'node:fs';

import { Language, type Node, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { collectCaptures } from '../helpers/ast.ts';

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
