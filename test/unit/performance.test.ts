import fs from 'node:fs';
import path from 'node:path';

import { Language, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { generationInputMtime } from '../helpers/generationInputs.js';

const Root = path.join(import.meta.dirname, '../..');
// The Wasm build is the one the package ships.
const WasmPath = path.join(Root, 'tree-sitter-c.wasm');
await Parser.init();
const parser = new Parser();
parser.setLanguage(await Language.load(WasmPath));

// The tests load the existing Wasm build, so a check against a stale one would miss an edit that restores the slowdown.
test('uses a Wasm build built from the current parser', () => {
  const sources = [
    'grammar.js',
    'src/parser.c',
    'src/scanner.c',
    'src/tree_sitter/parser.h',
    ...(
      JSON.parse(fs.readFileSync(path.join(Root, 'tree-sitter.json'), 'utf8')) as {
        grammars: [{ 'external-files': string[] }];
      }
    ).grammars[0]['external-files'],
  ].map((name) => fs.statSync(path.join(Root, name)).mtimeMs);
  expect(
    Math.max(generationInputMtime(Root), ...sources) > fs.statSync(WasmPath).mtimeMs,
    'generation inputs or src/ changed after the Wasm build was built; run `bun run build/ci`'
  ).toBe(false);
});

test.each([
  ['', '/**/ '],
  ['int before;', '/**/ '],
  ['', '#define VALUE 1\nint value;\n'],
  ['', '#\n/* a */ int value; // b\n'],
  ['', '#if A\n#elif B\n#endif\n'],
])(
  'keeps directive line-position checks approximately linear after %j repeating %j',
  { timeout: 60_000 },
  (prefix, unit) => {
    const source = (count: number): string => `${prefix}${unit.repeat(count)}#define VALUE 1\nint following;\n`;
    const expectedError = prefix.length > 0;
    const small = source(1000);
    const large = source(10_000);
    expectAverageCpuTimeLinear(small, large, expectedError);
  }
);

test('keeps the search for a leading comment approximately linear over slashes', { timeout: 60_000 }, () => {
  const small = `${'/ '.repeat(1000)}/**/\nint following;\n`;
  const large = `${'/ '.repeat(10_000)}/**/\nint following;\n`;
  expectAverageCpuTimeLinear(small, large, true);
});

test.each(['A ', 'A B '])(
  'keeps block marker-prefix recovery approximately linear for %j',
  { timeout: 60_000 },
  (markers) => {
    const source = (count: number): string => `void f(void) { ${markers.repeat(count)}x; }`;
    const small = source(1000);
    const large = source(10_000);
    expectAverageCpuTimeLinear(small, large, true);
  }
);

test('keeps nested ordinary calls approximately linear', { timeout: 60_000 }, () => {
  const small = nestedCallSource(200);
  const large = nestedCallSource(2000);
  expectAverageCpuTimeLinear(small, large);
});

test('keeps nested opaque parameter types approximately linear', { timeout: 60_000 }, () => {
  const small = nestedTypeSource(100);
  const large = nestedTypeSource(1000);
  expectAverageCpuTimeLinear(small, large);
});

test.each([
  ['GNU annotation arguments', 'int item MARK(({ ', '0; })) __attribute__((unused)) = 1; '],
  ['assembler label macro arguments', 'int item __asm__("item" MSG(({ ', '0; }))) __attribute__((unused)) = 1; '],
  ['C23 bracket attributes', 'auto (item [[deprecated(MSG(({ ', '0; })))]] ) MARK(16) = 1; '],
  ['attributes before the object name', 'auto [[gnu::aligned(SIZE(({ ', '0; })))]] item MARK(16) = 1; '],
  ['GNU modifiers before the object name', 'auto __attribute__((aligned(SIZE(({ ', '0; }))))) item MARK(16) = 1; '],
])('reads nested declarations in %s in proportion to their source size', (_label, opening, closing) => {
  expect(nestedObjectInputReads(48, opening, closing)).toBeLessThan(6 * nestedObjectInputReads(12, opening, closing));
});

test.each(['leading', 'post-type', 'trailing', 'object'])(
  'keeps flat %s annotation chains approximately linear',
  { timeout: 60_000 },
  (placement) => {
    const source = (count: number): string => {
      const attributes = Array.from({ length: count }, (_, index) => `A${index}(1)`).join(' ');
      if (placement === 'leading') return `extern ${attributes} int f(void);`;
      if (placement === 'post-type') return `int ${attributes} f(void);`;
      return placement === 'object' ? `int value ${attributes};` : `int f(void) ${attributes};`;
    };
    const small = source(100);
    const large = source(1000);
    const expectedError = placement === 'trailing';
    expectAverageCpuTimeLinear(small, large, expectedError);
  }
);

// Use thread CPU time: wall time includes competing tests, while process CPU time includes the engine's background
// Wasm compilation and garbage collection. A tenfold input takes about 10x locally; 18 leaves a margin while excluding
// growth faster than roughly n^1.25, without depending on a machine's absolute speed.
test('recovers from an error on each line in linear time', { timeout: 60_000 }, () => {
  const small = '$ a\n'.repeat(2000);
  const large = '$ a\n'.repeat(20_000);
  parseCpuTime(large);
  parseCpuTime(large);
  let smallFastest = Infinity;
  let largeFastest = Infinity;
  for (let run = 0; run < 5; run++) {
    smallFastest = Math.min(smallFastest, parseCpuTime(small));
    largeFastest = Math.min(largeFastest, parseCpuTime(large));
  }
  expect(largeFastest / smallFastest).toBeLessThan(18);
});

test('keeps attributed switch statement parsing approximately linear', { timeout: 60_000 }, () => {
  const small = attributedSwitchSource(200);
  const large = attributedSwitchSource(1000);
  parseCpuTime(large, false);
  let smallFastest = Infinity;
  let largeFastest = Infinity;
  for (let run = 0; run < 5; run++) {
    smallFastest = Math.min(smallFastest, parseCpuTime(small, false));
    largeFastest = Math.min(largeFastest, parseCpuTime(large, false));
  }
  expect(largeFastest / smallFastest).toBeLessThan(10);
});

test.each([
  ['ordinary declarations', 'int x[2] ', ';'],
  ['field declarations', 'struct T { int x[2] ', '; };'],
  ['typedef declarations', 'typedef int X[2] ', ';'],
])(
  'keeps consecutive declarator attributes approximately linear in %s',
  { timeout: 60_000 },
  (_name, prefix, suffix) => {
    const small = `${prefix}${'[[a]] '.repeat(200)}${suffix}`;
    const large = `${prefix}${'[[a]] '.repeat(1000)}${suffix}`;
    expectAverageCpuTimeLinear(small, large, false, 10);
  }
);

test.each(
  [
    'int\n',
    'int value ATTR(\n',
    'int *value ATTR(((\n',
    'int value ATTR((1)\n',
    'extern FOO("a" int f(void);\n',
    'extern FOO(R"(a) int f(void);\n',
    'extern FOO(1) BAR(R"(a) int f(void);\n',
    '_Pragma(R"(a) int f(void);\n',
    'extern FOO({ "a" int f(void);\n}\n',
    'extern FOO((struct T){ "a" int f(void);\n}\n',
    'extern FOO(({ int value; value;\n})\n',
    'extern FOO(({ int value; value;\n}\n',
    'const FOO(({ int value; value;\n})\n',
    '__declspec(dllexport) FOO(({ int value; value;\n})\n',
    'extern FOO(({}\n',
    'extern FOO({}\n',
    'extern FOO(,{}\n',
    'extern FOO((int){1}\n',
    'extern FOO((struct T){}\n',
    'extern FOO("a" int f(void)\n',
    'extern FOO(1) int f(void)\n',
    '#if FLAG\nextern FOO("a" int f(void)\n#endif\n',
  ].flatMap((line) => (line.includes('R"') ? ['', ')"', ')")', ')");'] : ['']).map((suffix) => [line, suffix]))
)('keeps unbalanced annotation recovery approximately linear: %s', { timeout: 60_000 }, (line, suffix) => {
  const completeRawType = line.startsWith('extern FOO(R"') && suffix === ')");';
  const expectedError = !completeRawType && (!line.startsWith('_Pragma') || suffix === '' || suffix === ')"');
  const small = line.repeat(100) + suffix;
  const large = line.repeat(1000) + suffix;
  expectAverageCpuTimeLinear(small, large, expectedError);
});

function nestedObjectInputReads(depth: number, opening: string, closing: string): number {
  const source =
    '#define MARK(...) __attribute__((unused))\n#define MSG(...) ""\n#define SIZE(...) 16\nvoid f(void) { ' +
    opening.repeat(depth) +
    'int local = 1; ' +
    closing.repeat(depth) +
    '}\n';
  let reads = 0;
  const tree = parser.parse((index) => {
    reads++;
    return source.slice(index, index + 48);
  })!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('init_declarator')).toHaveLength(depth + 1);
    return reads;
  } finally {
    tree.delete();
  }
}

function attributedSwitchSource(count: number): string {
  return `void f(int x){switch(x){${Array.from({ length: count }, (_, index) => `case ${index}: [[a]] x++; break;`).join('')}}}`;
}

function expectAverageCpuTimeLinear(small: string, large: string, expectedError = false, limit = 18): void {
  parseAverageCpuTime(large, expectedError);
  let smallFastest = Infinity;
  let largeFastest = Infinity;
  for (let run = 0; run < 5; run++) {
    smallFastest = Math.min(smallFastest, parseAverageCpuTime(small, expectedError));
    largeFastest = Math.min(largeFastest, parseAverageCpuTime(large, expectedError));
  }
  expect(largeFastest / smallFastest).toBeLessThan(limit);
}

function parseCpuTime(source: string, expectedError = true): number {
  const start = process.threadCpuUsage();
  const tree = parser.parse(source);
  const { system, user } = process.threadCpuUsage(start);
  if (!tree) throw new Error('The parser returned no tree');
  const { hasError } = tree.rootNode;
  tree.delete();
  expect(hasError).toBe(expectedError);
  return system + user;
}

// Linux CPU accounting can report zero for a short parse. Accumulate enough CPU time before normalizing per parse.
function parseAverageCpuTime(source: string, expectedError = false): number {
  const start = process.threadCpuUsage();
  let parses = 0;
  let elapsed = 0;
  do {
    const tree = parser.parse(source);
    if (!tree) throw new Error('The parser returned no tree');
    const { hasError } = tree.rootNode;
    tree.delete();
    expect(hasError).toBe(expectedError);
    parses++;
    const { system, user } = process.threadCpuUsage(start);
    elapsed = system + user;
  } while (elapsed < 20_000);
  return elapsed / parses;
}

function nestedCallSource(depth: number): string {
  return `int call(int); void run(void) { ${'call('.repeat(depth)}0${')'.repeat(depth)}; }`;
}

function nestedTypeSource(count: number): string {
  let type = 'int';
  for (let index = 0; index < count; index++) type = `int (*)(const TYPE(${type}))`;
  return `void f(const TYPE(${type}) value);`;
}
