import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  interface ProvidedContext {
    nativeLibraryDirectory: string;
  }
}

// Several tests run script/tree-sitter, whose first run downloads the CLI or, when no released binary runs here, builds
// it for over 10 minutes on GitHub's Intel macOS runner. Installing it once before the tests keeps that cost out of
// their timeouts and keeps concurrent tests from building it side by side.
export default function installCli(project: TestProject): () => void {
  const root = path.resolve(import.meta.dirname, '../..');
  execFileSync('script/tree-sitter', ['--version'], { cwd: root, stdio: 'inherit' });
  const directory = fs.mkdtempSync(path.join(root, '.tmp/native-parser-'));
  fs.writeFileSync(path.join(directory, 'config.json'), JSON.stringify({ 'parser-directories': [directory] }));
  project.provide('nativeLibraryDirectory', directory);
  project.onTestsRerun(() => fs.rmSync(path.join(directory, 'lib'), { recursive: true, force: true }));
  return () => fs.rmSync(directory, { recursive: true, force: true });
}
