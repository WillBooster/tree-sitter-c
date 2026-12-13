import { Language, Parser } from '@willbooster/web-tree-sitter';
import runtimeUrl from '@willbooster/web-tree-sitter/web-tree-sitter.wasm?url';
import { expect, test } from 'vitest';

import init, { project } from '../../configuration/index.js';
import configurationUrl from '../../configuration/index_bg.wasm?url';
import cUrl from '../../tree-sitter-c.wasm?url';
import { Source, Tree } from '../fixtures/parse.js';

test('parses C in a browser, loading the Wasm files over HTTP', async () => {
  await Parser.init({ locateFile: () => runtimeUrl });
  const parser = new Parser();
  parser.setLanguage(await Language.load(cUrl));
  expect(parser.parse(Source)?.rootNode.toString()).toBe(Tree);
});

test('selects a C build in a browser, mapping parser indices to original bytes', async () => {
  await Parser.init({ locateFile: () => runtimeUrl });
  const parser = new Parser();
  parser.setLanguage(await Language.load(cUrl));
  await init({ module_or_path: configurationUrl });
  const comment = '// \uD800 and \uDFFF';
  const source = '#if LEVEL > 1\r\nint 💡;\r\n#else\r\nint café;\r\n#endif\r\n' + comment;
  const written = project(source);
  expect(written.code).toBe(source);
  expect(written.excluded).toBeUndefined();
  expect(written.branches).toHaveLength(0);
  expect(written.byteOffsets[source.length]).toBe(new TextEncoder().encode(source).length);
  const build = project(source, ['LEVEL=1']);
  expect(build.source).toBe(source);
  expect(build.code.endsWith(comment)).toBe(true);
  expect(build.branches.map((branch) => branch.active)).toEqual([false, true]);
  expect(build.branches[0]!.condition).toEqual({ start: 4, end: 13 });
  expect(build.branches[1]!.condition).toBeUndefined();
  expect(build.externalSymbols).toEqual(['LEVEL']);
  expect(project('#if \\\n0\n#endif\n', []).code).toBe('     \n \n      \n');
  const tree = parser.parse(build.code)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const name = tree.rootNode.descendantsOfType('identifier')[0]!;
    const bytes = new TextEncoder().encode(source);
    const span = bytes.subarray(build.byteOffsets[name.startIndex], build.byteOffsets[name.endIndex]);
    expect(new TextDecoder().decode(span)).toBe('café');
    expect(build.lineStarts[name.startPosition.row]).toBe(build.branches[1]?.body.start);
  } finally {
    tree.delete();
    parser.delete();
  }
});
