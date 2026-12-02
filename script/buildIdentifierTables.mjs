// @ts-check
import assert from 'node:assert/strict';

/**
 * @param {string} parserSource
 */
export function buildIdentifierTables(parserSource) {
  const symbolMatch = parserSource.match(/^\s*sym_identifier\s*=\s*(\d+),/m);
  const tableMatch = parserSource.match(/static const uint16_t ts_lex_table\[\]\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(symbolMatch?.[1] && tableMatch?.[1], 'Missing sym_identifier or ts_lex_table in src/parser.c');
  const identifierSymbol = Number(symbolMatch[1]);
  const words = Uint16Array.from(tableMatch[1].match(/\d+/g) ?? [], Number);
  const lex = createLexTableReader(words);
  const { accepting, reachable } = statesReachingIdentifier(lex, identifierSymbol);
  const startStates = new Set(
    [...parserSource.matchAll(/\.lex_state(?:_after_extra)?\s*=\s*(\d+)/g)]
      .map((match) => Number(match[1]))
      .filter((state) => state < lex.stateCount)
  );
  assert.ok(startStates.size, 'Missing lexer modes in src/parser.c');
  const startClasses = classifyIdentifierClasses(lex, [...startStates], reachable, true);
  for (const char of [' ', '\t', '\v', '\f', '\r', '\n']) startClasses[lex.asciiClass(char.codePointAt(0) ?? 0)] = 0;
  const continueClasses = classifyIdentifierClasses(lex, accepting, reachable, false);
  return `${formatCharacterRanges('start', lex, startClasses)}${formatCharacterRanges('continue', lex, continueClasses)}${formatAsciiMask('start', lex, startClasses)}${formatAsciiMask('continue', lex, continueClasses)}\n`;
}

/**
 * @param {ReturnType<typeof createLexTableReader>} lex
 * @param {number} symbol
 */
function statesReachingIdentifier(lex, symbol) {
  const predecessors = identifierPredecessors(lex);
  const reachable = Array.from({ length: lex.stateCount }, () => new Set());
  /** @type {[number,number][]} */
  const pending = [];
  const accepting = [];
  for (let state = 0; state < lex.stateCount; state++) {
    const tag = lex.acceptTag(state, symbol);
    if (tag === undefined) continue;
    pending.push([state, tag]);
    reachable[state]?.add(tag);
    accepting.push(state);
  }
  assert.ok(accepting.length, 'Missing identifier accepting state');
  while (pending.length > 0) {
    const item = pending.pop();
    assert.ok(item);
    const [state, tag] = item;
    for (const [action, origins] of predecessors[state] ?? []) {
      const before = previousTag(action, tag);
      if (before === undefined) continue;
      for (const origin of unseenOrigins(origins, reachable, before)) {
        reachable[origin]?.add(before);
        pending.push([origin, before]);
      }
    }
  }
  return { accepting, reachable };
}

/**
 * @param {Set<number>} origins
 * @param {Set<number>[]} reachable
 * @param {number} tag
 */
function* unseenOrigins(origins, reachable, tag) {
  for (const origin of origins) {
    if (!reachable[origin]?.has(tag)) yield origin;
  }
}

/** @param {ReturnType<typeof createLexTableReader>} lex */
function identifierPredecessors(lex) {
  const predecessors = Array.from({ length: lex.stateCount }, () => new Map());
  for (let state = 0; state < lex.stateCount; state++) {
    for (let cls = 0; cls < lex.classCount; cls++) {
      const action = lex.transition(state, cls);
      if (!action) continue;
      const from = predecessors[action.target];
      assert.ok(from);
      if (!from.has(action)) from.set(action, new Set());
      from.get(action).add(state);
    }
  }
  return predecessors;
}

/**
 * @param {{tags: [number, number][]}} action
 * @param {number} tag
 */
function previousTag(action, tag) {
  for (let i = action.tags.length - 1; i >= 0; i--) {
    const assignment = action.tags[i];
    if (assignment && assignment[0] === tag) {
      if (assignment[1] === 0xff_ff) return;
      tag = assignment[1];
    }
  }
  return tag;
}

/**
 * @param {ReturnType<typeof createLexTableReader>} lex
 * @param {number[]} fromStates
 * @param {Set<number>[]} reachable
 * @param {boolean} atStart
 */
function classifyIdentifierClasses(lex, fromStates, reachable, atStart) {
  return Uint8Array.from({ length: lex.classCount }, (_, cls) =>
    Number(
      fromStates.some((state) => {
        const action = lex.transition(state, cls);
        if (!action) return false;
        const tags = reachable[action.target];
        return !!tags?.size && (atStart || [...tags].some((tag) => previousTag(action, tag) !== undefined));
      })
    )
  );
}

/**
 * @param {string} suffix
 * @param {ReturnType<typeof createLexTableReader>} lex
 * @param {Uint8Array} matchedClasses
 */
function formatCharacterRanges(suffix, lex, matchedClasses) {
  const entries = collectCharacterRanges(lex, matchedClasses);
  let lines = `static const TSCharacterRange preproc_identifier_${suffix}[] = {\n`;
  for (let i = 0; i < entries.length; i++) {
    const column = i % 8;
    lines += `${column ? ' ' : '  '}${entries[i]}${column === 7 || i === entries.length - 1 ? '\n' : ''}`;
  }
  return `${lines}};\n\n`;
}

/**
 * @param {ReturnType<typeof createLexTableReader>} lex
 * @param {Uint8Array} matchedClasses
 */
function collectCharacterRanges(lex, matchedClasses) {
  /** @type {string[]} */
  const entries = [];
  let rangeStart = -1;
  const visit = (/** @type {number} */ start, /** @type {number} */ endExclusive, /** @type {number} */ cls) => {
    if (matchedClasses[cls]) rangeStart = rangeStart < 0 ? start : rangeStart;
    else if (rangeStart >= 0) {
      entries.push(`{0x${rangeStart.toString(16)}, 0x${(start - 1).toString(16)}},`);
      rangeStart = -1;
    }
    return endExclusive;
  };
  let cursor = 0;
  for (let cp = 0; cp < 128; cp++) cursor = visit(cp, cp + 1, lex.asciiClass(cp));
  for (let i = 0; i < lex.unicodeRanges; i++) cursor = visit(cursor, lex.unicodeEnd(i) + 1, lex.unicodeClass(i));
  if (rangeStart >= 0) entries.push(`{0x${rangeStart.toString(16)}, 0x${(cursor - 1).toString(16)}},`);
  return entries;
}

/**
 * @param {string} suffix
 * @param {ReturnType<typeof createLexTableReader>} lex
 * @param {Uint8Array} matchedClasses
 */
function formatAsciiMask(suffix, lex, matchedClasses) {
  let low = 0n;
  let high = 0n;
  for (let cp = 0; cp < 64; cp++) {
    if (matchedClasses[lex.asciiClass(cp)]) low |= 1n << BigInt(cp);
    if (matchedClasses[lex.asciiClass(cp + 64)]) high |= 1n << BigInt(cp);
  }
  const lowHex = low.toString(16).padStart(16, '0');
  const highHex = high.toString(16).padStart(16, '0');
  return `static const uint64_t preproc_identifier_${suffix}_ascii[] = {0x${lowHex}ull, 0x${highHex}ull};\n`;
}

/**
 * @param {Uint16Array} t
 */
function createLexTableReader(t) {
  const word = (/** @type {number} */ i) => t[i] ?? 0;
  const readU32 = (/** @type {number} */ i) => (word(i) | (word(i + 1) << 16)) >>> 0;
  const stateCount = word(2);
  const classCount = word(4);
  const unicodeRanges = word(5);
  const wideBase = (word(6) & 0x40_00) !== 0;
  const combLen = readU32(7);
  const extTransLen = readU32(9);
  const unicodeEndsOff = 141;
  const unicodeClassesOff = unicodeEndsOff + unicodeRanges * 2;
  const stateMetaOff = unicodeClassesOff + unicodeRanges;
  const combOff = stateMetaOff + stateCount * (wideBase ? 5 : 4);
  const extTransOff = combOff + combLen * 2;
  const extAcceptsOff = extTransOff + extTransLen;
  const layout = { word, readU32, wideBase, combLen, stateMetaOff, combOff, extTransOff, extAcceptsOff };
  const asciiClass = (/** @type {number} */ cp) => word(13 + cp);
  /** @type {Map<number, ReturnType<typeof decodeTransition>>} */
  const actions = new Map();
  function transition(/** @type {number} */ state, /** @type {number} */ cls) {
    const action = readAction(layout, state, cls);
    if (!actions.has(action)) actions.set(action, decodeTransition(layout, action));
    return actions.get(action);
  }
  return {
    stateCount,
    classCount,
    unicodeRanges,
    asciiClass,
    unicodeEnd: (/** @type {number} */ i) => readU32(unicodeEndsOff + i * 2),
    unicodeClass: (/** @type {number} */ i) => word(unicodeClassesOff + i),
    transition,
    acceptTag: (/** @type {number} */ state, /** @type {number} */ symbol) => readAcceptTag(layout, state, symbol),
  };
}

/**
 * @typedef {{
 *   word: (i: number) => number,
 *   readU32: (i: number) => number,
 *   wideBase: boolean,
 *   combLen: number,
 *   stateMetaOff: number,
 *   combOff: number,
 *   extTransOff: number,
 *   extAcceptsOff: number,
 * }} LexTableLayout
 */

/**
 * @param {LexTableLayout} layout
 * @param {number} state
 */
function readStateMeta(layout, state) {
  const o = layout.stateMetaOff + state * (layout.wideBase ? 5 : 4);
  return layout.wideBase
    ? { base: layout.readU32(o), tmpl: layout.word(o + 2), def: layout.word(o + 3), acc: layout.word(o + 4) }
    : { base: layout.word(o), tmpl: layout.word(o + 1), def: layout.word(o + 2), acc: layout.word(o + 3) };
}

/**
 * @param {LexTableLayout} layout
 * @param {number} state
 * @param {number} cls
 */
function readAction(layout, state, cls) {
  const sm = readStateMeta(layout, state);
  if (sm.tmpl === 0 || cls === 0xff_ff) return 0;
  const idx = sm.base + cls;
  const inComb = idx < layout.combLen && layout.word(layout.combOff + idx * 2) === sm.tmpl;
  return inComb ? layout.word(layout.combOff + idx * 2 + 1) : sm.def;
}

/**
 * @param {LexTableLayout} layout
 * @param {number} act
 */
function decodeTransition(layout, act) {
  /** @type {[number,number][]} */
  const tags = [];
  if (!act) return;
  if ((act & 0x80_00) === 0) {
    if (act & 0x40_00) return;
    if (act & 0x20_00) tags.push([0, 0xff_ff]);
    return { target: (act & 0x1f_ff) - 1, tags };
  }
  const p = layout.extTransOff + (act & 0x7f_ff);
  const count = layout.word(p + 1);
  if (count & 0x80_00) return;
  for (let i = 0; i < count; i++) tags.push([layout.word(p + 2 + i * 2), layout.word(p + 3 + i * 2)]);
  return { target: layout.word(p), tags };
}

/**
 * @param {LexTableLayout} layout
 * @param {number} state
 * @param {number} symbol
 */
function readAcceptTag(layout, state, symbol) {
  const acc = readStateMeta(layout, state).acc;
  if (!acc) return;
  if ((acc & 0x80_00) === 0) {
    if ((acc & 0x3f_ff) - 1 !== symbol) return;
    return acc & 0x40_00 ? 0 : -1;
  }
  return readExtendedAcceptTag(layout, layout.extAcceptsOff + (acc & 0x7f_ff), symbol);
}

/**
 * @param {LexTableLayout} layout
 * @param {number} p
 * @param {number} symbol
 */
function readExtendedAcceptTag(layout, p, symbol) {
  const flags = layout.word(p++);
  if (flags & 2) {
    if (!(flags & 1) || layout.word(p) !== symbol) return;
    const tag = layout.word(p + 3);
    return tag === 0xff_ff ? -1 : tag;
  }
  if (flags & 1) p += 4;
  if (!(flags & 4) || layout.word(p++) !== symbol) return;
  if (flags & 8) p += 2;
  return flags & 16 ? layout.word(p) : -1;
}
