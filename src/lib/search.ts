import { genLabel } from './views';
import type { Collection, Item, Scope, SearchSort } from './types';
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

// ---------------- sorting and grouping results ----------------

/**
 * Prompt type: Grok's generation type (mediaGenInput: text-to-image, image edit,
 * text-to-video, image-to-video …). Without it (e.g. only from the official export) it's
 * read from the links where they say enough: an image made from another image is an
 * image edit, a video made from an image is image-to-video. Everything else stays unknown
 * until live sync fetches the asset details.
 */
export function promptType(i: Item): string {
  if (i.source === 'upload') return 'Upload';
  const g = genLabel(i.gen);
  if (g) return g;
  const fromSource = (i.inputs?.length ?? 0) > 0 || !!i.parent;
  if (fromSource) return i.kind === 'video' ? 'Image-to-video' : 'Image edit';
  return UNKNOWN[i.kind];
}
const UNKNOWN = { image: 'Image · type not fetched yet', video: 'Video · type not fetched yet' } as const;
export const isUnknownType = (t: string) => t === UNKNOWN.image || t === UNKNOWN.video;
const TYPE_ORDER = ['Text-to-image', 'Image edit', 'Text-to-video', 'Image-to-video', 'Video edit', 'Video extend', 'Template'];
export function typeRank(t: string): number {
  const n = TYPE_ORDER.indexOf(t);
  return n >= 0 ? n : t === 'Upload' ? 90 : isUnknownType(t) ? 95 : 50;
}

/** Same prompt = same words, ignoring case, spacing and trailing punctuation. */
export function promptKey(prompt: string): string {
  return prompt.toLowerCase().replace(/\s+/g, ' ').replace(/[\s.,;:!]+$/, '').trim();
}

export interface HitGroup {
  key: string;
  hits: Hit[];
  newest: number;
  oldest: number;
  /** prompt types in the group, most frequent first */
  types: string[];
}

export function sortHits(hits: Hit[], sort: SearchSort): Hit[] {
  const out = hits.slice();
  const t = (h: Hit) => h.e.item.createdAt;
  if (sort === 'oldest') out.sort((a, b) => t(a) - t(b));
  else out.sort((a, b) => t(b) - t(a));
  return out;
}

/** Results with the same prompt as one group; groups ordered like `sortHits`. */
export function groupHits(hits: Hit[], sort: SearchSort): HitGroup[] {
  const map = new Map<string, HitGroup>();
  for (const h of sortHits(hits, sort)) {
    const key = promptKey(h.e.prompt) || '\u0000' + h.e.item.id; // no prompt: not grouped together
    let g = map.get(key);
    if (!g) map.set(key, (g = { key, hits: [], newest: 0, oldest: Infinity, types: [] }));
    g.hits.push(h);
    const c = h.e.item.createdAt;
    if (c > g.newest) g.newest = c;
    if (c < g.oldest) g.oldest = c;
  }
  const groups = [...map.values()];
  for (const g of groups) {
    const n = new Map<string, number>();
    for (const h of g.hits) {
      const ty = promptType(h.e.item);
      n.set(ty, (n.get(ty) ?? 0) + 1);
    }
    g.types = [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }
  if (sort === 'oldest') groups.sort((a, b) => a.oldest - b.oldest);
  else groups.sort((a, b) => b.newest - a.newest);
  return groups;
}

/** Prompt types present in `items`, in Grok's order, with counts (for filter chips). */
export function typeCounts<T>(items: T[], item: (x: T) => Item): [string, number][] {
  const n = new Map<string, number>();
  for (const x of items) {
    const t = promptType(item(x));
    n.set(t, (n.get(t) ?? 0) + 1);
  }
  return [...n.entries()].sort((a, b) => typeRank(a[0]) - typeRank(b[0]) || a[0].localeCompare(b[0]));
}
/** Short chip label for a type ("Image · type not fetched yet" → "Image · unknown"). */
export const typeChip = (t: string) => (isUnknownType(t) ? t.replace('type not fetched yet', 'unknown type') : t);
