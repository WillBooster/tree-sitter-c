import fs from 'node:fs';
import path from 'node:path';

import { Language, Parser, type Tree } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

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
    'tree-sitter.json',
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
    Math.max(...sources) > fs.statSync(WasmPath).mtimeMs,
    'the grammar or src/ changed after the Wasm build was built; run `bun run build/ci`'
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
    expectAverageCpuTimeLinear(small, large, { expectedError });
  }
);

test.each(['#define M R"(\n', '# /* */ define M R"(\n'])(
  'recovers an unclosed macro raw string on each line in linear time: %j',
  { timeout: 60_000 },
  (line) => {
    for (const suffix of ['', '#include <stddef.h>\n']) {
      expectAverageCpuTimeLinear(line.repeat(200) + suffix, line.repeat(2000) + suffix, { expectedError: true });
    }
  }
);

test('keeps the search for a leading comment approximately linear over slashes', { timeout: 60_000 }, () => {
  const small = `${'/ '.repeat(1000)}/**/\nint following;\n`;
  const large = `${'/ '.repeat(10_000)}/**/\nint following;\n`;
  expectAverageCpuTimeLinear(small, large, { expectedError: true });
});

test.each(['A ', 'A B '])(
  'keeps block marker-prefix recovery approximately linear for %j',
  { timeout: 60_000 },
  (markers) => {
    const source = (count: number): string => `void f(void) { ${markers.repeat(count)}x; }`;
    const small = source(1000);
    const large = source(10_000);
    expectAverageCpuTimeLinear(small, large, { expectedError: true });
  }
);

test.each(['  STEP(a, b)\n', '  MARK\n', '  for_each(a)\n    step(a);\n'])(
  'keeps macro statements that end at a newline approximately linear for %j',
  { timeout: 60_000 },
  (line) => {
    const source = (count: number): string => `void f(void) {\n${line.repeat(count)}}\n`;
    expectAverageCpuTimeLinear(source(1000), source(10_000));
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
    expectAverageCpuTimeLinear(source(100), source(1000));
  }
);

test('finishes recovery before a distant unmatched endif after a malformed enum', () => {
  const source = `enum C thread_local int${'\n'.repeat(80)}#endif`;
  let callbacks = 0;
  const tree = parser.parse(source, { progressCallback: () => ++callbacks > 100 });
  try {
    expect(tree?.rootNode.endIndex).toBe(source.length);
  } finally {
    tree?.delete();
  }
});

test('recovers from an error on each line in linear time', { timeout: 60_000 }, () => {
  expectAverageCpuTimeLinear('$ a\n'.repeat(2000), '$ a\n'.repeat(20_000), { expectedError: true });
});

test.each([
  ['[ ', ''],
  ['[[ ', ''],
  ['[\n', ''],
  ['[[ ', ']] '],
  ['[[', ']]'],
])('recovers from repeated %j and %j in linear time', { timeout: 60_000 }, (open, close) => {
  const source = (count: number): string => open.repeat(count) + close.repeat(count);
  expectAverageCpuTimeLinear(source(1000), source(10_000), { expectedError: true });
});

test('keeps attributed switch statement parsing approximately linear', { timeout: 60_000 }, () => {
  expectAverageCpuTimeLinear(attributedSwitchSource(200), attributedSwitchSource(1000));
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
    expectAverageCpuTimeLinear(small, large);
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
  expectAverageCpuTimeLinear(small, large, { expectedError });
});

test.each([
  ['alternatives of one if', 'if (a) x();\n', '#ifdef D\nelse if (b) x();\n#endif\n', ''],
  ['conditional statements after ifs', '', 'if (a) x();\n#if A /* else */\n#define Q "/*"\ny();\n#endif\n', ''],
  ['alternatives of nested ifs', '', 'if (a) ', 'x();\n'],
])('keeps guarded else clauses approximately linear: %s', { timeout: 60_000 }, (_name, prefix, unit, suffix) => {
  const nested = suffix !== '';
  const alternatives = (count: number): string => (nested ? '#ifdef D\nelse x();\n#endif\n'.repeat(count) : '');
  const source = (count: number): string =>
    `void f(void) {\n${prefix}${unit.repeat(count)}${suffix}${alternatives(count)}}\n`;
  expectAverageCpuTimeLinear(source(200), source(2000));
});

// The runtime balances only the nodes of a repetition, so a right-recursive list makes each step to a sibling longer.
test('walks a long initializer list in approximately linear time', { timeout: 60_000 }, () => {
  expectAverageCpuTimeLinear(guardedListSource(500), guardedListSource(5000), { walk: true });
});

test.each([
  ['', 'unsigned long ', 'value;'],
  ['enum ', '[[a]] ', 'E { A };'],
  ['enum E : ', 'const ', 'int { A };'],
  ['void f(', 'IN(1) const ', 'T value);'],
  ['void f(T ', 'const OUT ', 'value);'],
  ['void f(int ', 'const ', 'IN(1) value);'],
])('walks a long run of specifiers in approximately linear time: %j %j', { timeout: 60_000 }, (before, run, after) => {
  const source = (count: number): string => `${before}${run.repeat(count)}${after}`;
  expectAverageCpuTimeLinear(source(500), source(5000), { walk: true });
});

test.each(['#if X\n || b\n#endif', '#if 0\n/* b */\n#endif', '#if X\n#else\n#endif', '#if X\n#if Y\n#endif\n#endif'])(
  'keeps conditional groups after list elements approximately linear: %j',
  { timeout: 60_000 },
  (group) => {
    const source = (count: number): string => `int values[] = {\n${`a\n${group}\n,\n`.repeat(count)}};\n`;
    expectAverageCpuTimeLinear(source(200), source(2000));
  }
);

function guardedListSource(count: number): string {
  return `int x[] = {${'1,\n#if A\n2,\n#endif\n'.repeat(count)}};`;
}

function attributedSwitchSource(count: number): string {
  return `void f(int x){switch(x){${Array.from({ length: count }, (_, index) => `case ${index}: [[a]] x++; break;`).join('')}}}`;
}

interface MeasureOptions {
  expectedError?: boolean;
  walk?: boolean;
}

// Linear growth gives exponent 1 and the quadratic growth these tests guard against gives 2. A shared CI runner has
// measured a linear parse at exponent 1.28, so a limit near 1 fails without a regression.
const MaxGrowthExponent = 1.5;
const MinSmallSamples = 5;
const MaxRounds = 20;

// Contention inflates timings. One fast large sample can establish a pass, but we still need several small
// samples to avoid an inflated denominator hiding a regression. A faster small sample can require another large one.
function expectAverageCpuTimeLinear(
  small: string,
  large: string,
  { expectedError = false, walk = false }: MeasureOptions = {}
): void {
  const limit = (large.length / small.length) ** MaxGrowthExponent;
  const options = { expectedError, walk };
  let largeFastest = parseAverageCpuTime(large, options);
  let smallFastest = Infinity;
  for (let round = 0; round < MaxRounds; round++) {
    smallFastest = Math.min(smallFastest, parseAverageCpuTime(small, options));
    if (largeFastest / smallFastest >= limit) {
      largeFastest = Math.min(largeFastest, parseAverageCpuTime(large, options));
    }
    if (round + 1 >= MinSmallSamples && largeFastest / smallFastest < limit) break;
  }
  expect(largeFastest / smallFastest).toBeLessThan(limit);
}

// Linux CPU accounting can report zero for a short parse. Accumulate enough CPU time before normalizing per parse.
function parseAverageCpuTime(source: string, { expectedError, walk }: Required<MeasureOptions>): number {
  // Wall time includes competing tests. Process CPU time includes background Wasm compilation and garbage collection.
  const start = process.threadCpuUsage();
  let parses = 0;
  let elapsed = 0;
  do {
    const tree = parser.parse(source);
    if (!tree) throw new Error('The parser returned no tree');
    const { hasError } = tree.rootNode;
    if (walk) visitEveryNode(tree);
    tree.delete();
    expect(hasError).toBe(expectedError);
    parses++;
    const { system, user } = process.threadCpuUsage(start);
    elapsed = system + user;
  } while (elapsed < 20_000);
  return elapsed / parses;
}

function visitEveryNode(tree: Tree): void {
  const cursor = tree.walk();
  let done = false;
  while (!done) {
    if (cursor.gotoFirstChild()) continue;
    while (!done && !cursor.gotoNextSibling()) done = !cursor.gotoParent();
  }
  cursor.delete();
}

function nestedCallSource(depth: number): string {
  return `int call(int); void run(void) { ${'call('.repeat(depth)}0${')'.repeat(depth)}; }`;
}

function nestedTypeSource(count: number): string {
  let type = 'int';
  for (let index = 0; index < count; index++) type = `int (*)(const TYPE(${type}))`;
  return `void f(const TYPE(${type}) value);`;
}
