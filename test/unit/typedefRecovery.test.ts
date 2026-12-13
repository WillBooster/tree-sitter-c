import path from 'node:path';

import { Language, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

const wasmPath = path.join(import.meta.dirname, '../../tree-sitter-c.wasm');

test('parses typedefs after an unexpanded header macro', async () => {
  await Parser.init();
  const parser = new Parser();
  parser.setLanguage(await Language.load(wasmPath));
  try {
    for (const [declaration, type, declarator] of [
      ['enum { A, B } Level;', 'enum { A, B }', 'Level'],
      ['struct { int value; } Value;', 'struct { int value; }', 'Value'],
      ['union { int value; } Value;', 'union { int value; }', 'Value'],
      ['int Foo;', 'int', 'Foo'],
      ['void (Callback)(int);', 'void', '(Callback)(int)'],
      ['STACK_OF(X509) certs;', 'STACK_OF(X509)', 'certs'],
      ['void (*Fn)(int);', 'void', '(*Fn)(int)'],
      ['unsigned long Wide;', 'unsigned long', 'Wide'],
      ['INT_PTR (FAR WINAPI *FARPROC)();', 'INT_PTR', '(FAR WINAPI *FARPROC)()'],
      ['gboolean (GFunc)(gpointer);', 'gboolean', '(GFunc)(gpointer)'],
      ['long long __int64;', 'long long', '__int64'],
      ['BOOL bool;', 'BOOL', 'bool'],
      ['Existing Alias;', 'Existing', 'Alias'],
    ]) {
      const source = `#ifndef HEADER_H\n#define HEADER_H\nBEGIN_DECLS\ntypedef ${declaration}\nint after(void);\n#endif\n`;
      const tree = parser.parse(source)!;
      try {
        const guard = tree.rootNode.namedChildren[0]!;
        expect(guard.type).toBe('preproc_ifdef');
        expect(tree.rootNode.hasError).toBe(false);
        const parsed = guard.descendantsOfType('type_definition')[0]!;
        expect(parsed.text).toBe(`BEGIN_DECLS\ntypedef ${declaration}`);
        expect(parsed.namedChildren.filter((node) => node.type === 'macro_specifier').map((node) => node.text)).toEqual(
          ['BEGIN_DECLS']
        );
        expect(parsed.children.some((node) => node.type === 'typedef')).toBe(true);
        expect(
          parsed
            .childrenForFieldName('type')
            .map((part) => part.text)
            .join(' ')
        ).toBe(type);
        expect(parsed?.childForFieldName('declarator')?.text).toBe(declarator);
        expect(guard.descendantsOfType('function_declarator').at(-1)?.text).toBe('after(void)');
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});

test('parses qualified implicit-int declarations without losing following declarations', async () => {
  await Parser.init();
  const parser = new Parser();
  parser.setLanguage(await Language.load(wasmPath));
  try {
    const source = 'const x = 1; volatile y = 2; const z; void f(void) { const local = 3; int after; }';
    const tree = parser.parse(source)!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      const declarations = tree.rootNode.descendantsOfType('declaration');
      expect(declarations.map((node) => node.text)).toEqual([
        'const x = 1;',
        'volatile y = 2;',
        'const z;',
        'const local = 3;',
        'int after;',
      ]);
      expect(declarations.map((node) => node.childForFieldName('declarator')?.text)).toEqual([
        'x = 1',
        'y = 2',
        'z',
        'local = 3',
        'after',
      ]);
      expect(declarations.map((node) => node.childForFieldName('type')?.text)).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
        'int',
      ]);
      expect(tree.rootNode.descendantsOfType('number_literal').map((node) => node.text)).toEqual(['1', '2', '3']);
      expect(tree.rootNode.descendantsOfType('function_definition').at(-1)?.childForFieldName('declarator')?.text).toBe(
        'f(void)'
      );
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('keeps conditional alignment modifiers inside their preprocessor branch', async () => {
  await Parser.init();
  const parser = new Parser();
  parser.setLanguage(await Language.load(wasmPath));
  try {
    const source = `#ifndef LIBFFI_H
#ifdef __cplusplus
#ifndef LIBFFI_ASM
FFI_AVAILABLE_APPLE_2019 FFI_API void ffi_raw_to_ptrarray (ffi_cif *cif, ffi_raw *raw, void **args);
#if FFI_CLOSURES
#ifdef _MSC_VER
__declspec(align(8))
#endif
typedef struct {
} ffi_closure;
#endif
#endif
#endif
#endif
`;
    const tree = parser.parse(source)!;
    try {
      const guard = tree.rootNode.namedChildren[0]!;
      expect(guard.type).toBe('preproc_ifdef');
      const alignment = guard
        .descendantsOfType('preproc_ifdef')
        .find((node) => node.childForFieldName('name')?.text === '_MSC_VER')!;
      expect(alignment.text).toBe('#ifdef _MSC_VER\n__declspec(align(8))\n#endif');
      const definition = alignment.parent!.namedChildren.find((node) => node.type === 'type_definition')!;
      expect(definition?.childForFieldName('declarator')?.text).toBe('ffi_closure');
      expect(definition?.text).toBe('typedef struct {\n} ffi_closure;');
      expect(alignment.descendantsOfType('ms_declspec_modifier').map((node) => node.text)).toEqual([
        '__declspec(align(8))',
      ]);
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('keeps the type and enclosing directive when qualifier macros surround the type', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const guard = '#if 1\nATTR(unused)\n#endif';
  const declaration = `ATTR(unused) const A
${guard}
QUAL(tag) typedef *Pointer;`;
  try {
    const tree = parser.parse(`#define ATTR(x) __attribute__((x))
#define QUAL(x) volatile
typedef int A;
${declaration}
Pointer item;`)!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      const definition = tree.rootNode.descendantsOfType('type_definition').at(-1)!;
      expect(definition.text).toBe(declaration);
      expect(definition.childForFieldName('type')?.text).toBe('A');
      expect(definition.childForFieldName('declarator')?.text).toBe('*Pointer');
      expect(definition.descendantsOfType('preproc_if')[0]?.text).toBe(guard);
      expect(definition.descendantsOfType('argument_list').map((node) => node.text)).toEqual([
        '(unused)',
        '(unused)',
        '(tag)',
      ]);
      expect(tree.rootNode.lastNamedChild?.text).toBe('Pointer item;');
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
});

test('keeps imported types and does not absorb a later initializer into a typedef', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const declaration = 'const T item = read_item();';
  const tree = parser.parse(`#include "types.h"
#define QUAL const
#define MARK __attribute__((unused))
const MARK int typedef Result;
Ext QUAL typedef T;
void check(void) {
  T QUAL typedef U;
  const MARK int n = init();
  BEGIN
#define COUNT 1
  ${declaration}
}`)!;
  try {
    const root = tree.rootNode;
    expect(root.descendantsOfType('type_definition').map((node) => node.childForFieldName('type')?.text)).toEqual([
      'int',
      'Ext',
      'T',
    ]);
    expect(root.descendantsOfType('declaration').at(-1)?.text).toBe(declaration);
    const body = root.descendantsOfType('function_definition')[0]?.childForFieldName('body');
    expect(body?.descendantsOfType('call_expression').map((node) => node.text)).toEqual(['init()', 'read_item()']);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps whole macro arguments in a function typedef name', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const tree = parser.parse(`#define OP(x,y) Func
typedef int OP(a+b, c*d)(void);
typedef void NAME(alloc)(unsigned long);
typedef int NAME(size_t)(int);
typedef void *APIENTRY (*PFN)(void);
typedef void fatal_fn(const char *) NORETURN COLD;
typedef err_t handler_t(int) NORETURN COLD;
typedef struct { int x; } ALIGNED(16) Record;`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const definitions = tree.rootNode.descendantsOfType('type_definition').slice(-3);
    expect(definitions.map((node) => node.childForFieldName('declarator')?.text)).toEqual([
      'fatal_fn(const char *)',
      'handler_t(int)',
      'Record',
    ]);
    const calls = tree.rootNode.descendantsOfType('call_expression');
    expect(calls.map((node) => node.text)).toEqual(['OP(a+b, c*d)', 'NAME(alloc)', 'NAME(size_t)']);
    expect(calls[0]?.childForFieldName('arguments')?.namedChildren.map((node) => node.text)).toEqual(['a+b', 'c*d']);
    expect(tree.rootNode.descendantsOfType('parenthesized_declarator')[0]?.text).toBe('(*PFN)');
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('distinguishes functions from typedefs after qualified attribute calls', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const source = `#define ATTR(x) __attribute__((x))
#define MARK __attribute__((unused))
#define ALIGNED(x) __attribute__((aligned(x)))
#define Result int
const ATTR(unused) volatile ANNOTATE(f(a,b), c ? d : e) int typedef *Pointer;
const ATTR(unused) NONNULL(1) int first(T a) { return 1; }
int y1 = h();
const MARK ALIGNED(8) int second(void) { return first(0); }
[[maybe_unused]] IMPORTED(unused) static int third(void) { return second(); }
__declspec(noinline) ALIGN_FROM_HEADER(8) int fourth(void) { return third(); }
ATTR(unused) ATTR(unused) ALIGNED(8) unsigned long fifth(void) { return fourth(); }
const ATTR(unused) int WINAPI sixth(void) { return fifth(); }
__declspec(dllexport) API Result seventh(void) { return sixth(); }
[[maybe_unused]] unsigned const typedef *Index;
typedef MARK _Atomic struct S AtomicS;`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.descendantsOfType('init_declarator')[0]?.text).toBe('y1 = h()');
    const [definition, index, atomic] = tree.rootNode.descendantsOfType('type_definition');
    expect(atomic?.childForFieldName('type')?.text).toBe('struct S');
    expect(atomic?.childForFieldName('declarator')?.text).toBe('AtomicS');
    expect(index?.childForFieldName('declarator')?.text).toBe('*Index');
    expect(definition!.childForFieldName('type')?.text).toBe('int');
    expect(definition!.childForFieldName('declarator')?.text).toBe('*Pointer');
    const argumentsList = definition!.descendantsOfType('argument_list')[1]!;
    expect(argumentsList.namedChildren.map((argument) => argument?.text)).toEqual(['f(a,b)', 'c ? d : e']);
    const functions = tree.rootNode.descendantsOfType('function_definition');
    expect(functions[4]?.childForFieldName('declarator')?.text).toBe('fifth(void)');
    expect(functions[6]?.childForFieldName('type')?.text).toBe('Result');
    expect(tree.rootNode.hasError).toBe(false);
    expect(functions.map((node) => node.text)).toEqual(source.split('\n').filter((line) => line.endsWith('}')));
    expect(functions[1]?.descendantsOfType('attribute_specifier').map((node) => node.text)).toEqual(['ALIGNED(8)']);
  } finally {
    tree.delete();
    parser.delete();
  }
});

test('keeps assignments after a shared type in their conditional arms', async () => {
  await Parser.init();
  const parser = new Parser().setLanguage(await Language.load(wasmPath));
  const tree = parser.parse(`typedef int T;
#define Q volatile
int f(void) {
  T
#define INITIAL 0
  Q
#if FLAG
#define FAST_INIT INITIAL
#if FAST
  x = FAST_INIT;
#else
  x;
#endif
  x = 1;
#else
  x;
  x = 2;
#endif
  return x;
}`)!;
  try {
    const branch = tree.rootNode.descendantsOfType('preproc_if')[0]!;
    expect(branch.descendantsOfType('init_declarator')[0]?.text).toBe('x = FAST_INIT');
    expect(tree.rootNode.descendantsOfType('return_statement')[0]?.text).toBe('return x;');
    const alternative = branch.childForFieldName('alternative')!;
    expect(branch.descendantsOfType('assignment_expression').map((node) => node.text)).toEqual(['x = 1', 'x = 2']);
    expect(alternative.descendantsOfType('assignment_expression')[0]?.text).toBe('x = 2');
    expect(tree.rootNode.hasError).toBe(false);
  } finally {
    tree.delete();
    parser.delete();
  }
});
