import type { Collection, Item, Scope } from './types';
import { dayLabel } from './format';

export interface Seg {
  t: string;
  hit: boolean;
}

export function segs(text: string, q: string): Seg[] {
  if (!q) return [{ t: text, hit: false }];
  const out: Seg[] = [];
  const lt = text.toLowerCase();
  let i = 0;
  for (;;) {
    const j = lt.indexOf(q, i);
    if (j < 0) {
      out.push({ t: text.slice(i), hit: false });
      break;
    }
    if (j > i) out.push({ t: text.slice(i, j), hit: false });
    out.push({ t: text.slice(j, j + q.length), hit: true });
    i = j + q.length;
  }
  return out.filter((s) => s.t);
}

export type Field = 'seed' | 'mode' | 'model' | 'note' | 'prompt' | 'kind' | 'ratio';

export interface ParsedQuery {
  q: string;
  field: Field | null;
  scope: Scope;
}

export function parseQuery(raw: string, scope: Scope): ParsedQuery {
  let q = raw.trim().toLowerCase();
  let field: Field | null = null;
  const m = q.match(/^(seed|mode|model|note|notes|prompt|kind|ratio|aspect):\s*(.*)$/);
  if (m) {
    field = (m[1] === 'notes' ? 'note' : m[1] === 'aspect' ? 'ratio' : m[1]) as Field;
    q = m[2].trim();
  }
  const fieldScope: Record<Field, Scope> = { seed: 'meta', mode: 'meta', model: 'meta', kind: 'meta', ratio: 'meta', note: 'notes', prompt: 'prompt' };
  return { q, field, scope: field ? fieldScope[field] : scope };
}

/** One item, prepared for searching (all plain strings). */
export interface Entry {
  item: Item;
  prompt: string;
  p: string;
  notes: string;
  n: string;
  meta: string;
  /** meta line + model, lower-cased */
  m: string;
  seed: string;
  mode: string;
  kind: string;
  model: string;
  ratio: string;
  /** collection names, lower-cased */
  c: string;
}

export function metaLine(i: Item): string {
  return [i.kind, dayLabel(i.createdAt), i.mode, i.seed != null ? `seed ${i.seed}` : null, `${i.w}:${i.h}`]
    .filter(Boolean)
    .join(' · ');
}

export function buildIndex(items: Item[], collNames: Map<string, string>, promptOf: (i: Item) => string): Entry[] {
  const out: Entry[] = new Array(items.length);
  for (let k = 0; k < items.length; k++) {
    const i = items[k];
    const prompt = promptOf(i);
    const meta = metaLine(i);
    const notes = i.notes ?? '';
    let c = '';
    for (const id of i.colls) {
      const name = collNames.get(id);
      if (name) c += name.toLowerCase() + ' ';
    }
    out[k] = {
      item: i,
      prompt,
      p: prompt.toLowerCase(),
      notes,
      n: notes.toLowerCase(),
      meta,
      m: `${meta} ${i.model}`.toLowerCase(),
      seed: String(i.seed ?? ''),
      mode: (i.mode ?? '').toLowerCase(),
      kind: i.kind,
      model: (i.model ?? '').toLowerCase(),
      ratio: `${i.w}:${i.h}`,
      c
    };
  }
  return out;
}

/** A match; highlighted segments are made only for the rows shown (see `toResult`). */
export interface Hit {
  e: Entry;
  inPrompt: boolean;
  inNote: boolean;
  inMeta: boolean;
}

export interface Result {
  item: Item;
  segs: Seg[];
  noteSegs: Seg[] | null;
  metaSegs: Seg[];
}

export function find(index: Entry[], pq: ParsedQuery): Hit[] {
  const { q, field, scope } = pq;
  if (!q) return [];
  const all = scope === 'all';
  const out: Hit[] = [];
  for (const e of index) {
    const inPrompt = (all || scope === 'prompt') && e.p.includes(q);
    const inNote = (all || scope === 'notes') && e.n.includes(q);
    const hay = field === 'seed' ? e.seed : field === 'mode' ? e.mode : field === 'kind' ? e.kind : field === 'model' ? e.model : field === 'ratio' ? e.ratio : e.m;
    const inMeta = (all || scope === 'meta') && hay.includes(q);
    const inOther = all && e.c.includes(q);
    if (inPrompt || inNote || inMeta || inOther) out.push({ e, inPrompt, inNote, inMeta });
  }
  return out;
}

export function toResult(h: Hit, q: string): Result {
  return {
    item: h.e.item,
    segs: segs(h.e.prompt || '(no prompt)', h.inPrompt ? q : ''),
    noteSegs: h.inNote ? segs(h.e.notes, q) : null,
    metaSegs: segs(h.e.meta, h.inMeta ? q : '')
  };
}
