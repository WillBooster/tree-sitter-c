import { expect, test } from 'vitest';

import { parseNative } from '../helpers/nativeParse.ts';

test(
  'keeps the translation unit when an unterminated initializer precedes an outer endif',
  { timeout: 300_000 },
  () => {
    // Appending a declaration masks the root-collapse regression; recovery below the root is intentionally unconstrained.
    const result = parseNative(['--no-ranges', 'test/fixtures/initializerRecovery.c']);
    expect([0, 1], result.stderr).toContain(result.status);
    expect(result.stdout, result.stderr).toMatch(/^\(translation_unit\b/);
  }
);
