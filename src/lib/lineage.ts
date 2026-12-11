import type { Item, Origin } from './types';
import { inputsOf } from './views';

/** Where an asset was made; everything without the field comes from Grok Imagine. */
export const originOf = (i: Item): Origin => i.origin ?? 'grok';
export const ORIGIN_LABEL: Record<Origin, string> = { grok: 'Grok Imagine', comfyui: 'ComfyUI', hf: 'Hugging Face Space', local: 'Local' };

export interface Level {
  /** −n = n steps before, +n = n steps after the asset. */
  depth: number;
  items: Item[];
  /** Ids referenced at this level that aren't in the library. */
  missing: number;
  /** More items than shown. */
  more: number;
}

const PER_LEVEL = 12;
const MAX_DEPTH = 6;

/**
 * Family tree of an asset: the levels it was made from (inputs, their inputs …) and the
 * levels made from it (usedBy), each in creation order. Generic: works for any source that
 * fills `inputs` / `parent`.
 */
export function lineage(it: Item, byId: Map<string, Item>, usedBy: Map<string, Item[]>): { up: Level[]; down: Level[] } {
  const seen = new Set([it.id]);
  const up: Level[] = [];
  let ids = inputsOf(it);
  for (let d = 1; d <= MAX_DEPTH && ids.length; d++) {
    const items: Item[] = [];
    let missing = 0;
    const next: string[] = [];
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const x = byId.get(id);
      if (!x) {
        missing++;
        continue;
      }
      items.push(x);
      next.push(...inputsOf(x));
    }
    if (!items.length && !missing) break;
    items.sort((a, b) => a.createdAt - b.createdAt);
    up.unshift({ depth: -d, items: items.slice(0, PER_LEVEL), missing, more: Math.max(0, items.length - PER_LEVEL) });
    ids = next;
  }
  const down: Level[] = [];
  let cur = [it];
  for (let d = 1; d <= MAX_DEPTH && cur.length; d++) {
    const items: Item[] = [];
    for (const c of cur)
      for (const x of usedBy.get(c.id) ?? []) {
        if (seen.has(x.id)) continue;
        seen.add(x.id);
        items.push(x);
      }
    if (!items.length) break;
    items.sort((a, b) => a.createdAt - b.createdAt);
    down.push({ depth: d, items: items.slice(0, PER_LEVEL), missing: 0, more: Math.max(0, items.length - PER_LEVEL) });
    cur = items;
  }
  return { up, down };
}

export type DiffPart = { t: 'same' | 'add' | 'del'; s: string };

/**
 * Word diff of two prompts (LCS). `similar` is the share of words they have in common:
 * a video prompt next to its image prompt is usually a different text, not an edit.
 */
export function promptDiff(from: string, to: string): { parts: DiffPart[]; similar: number } {
  const a = from.trim().split(/\s+/).filter(Boolean).slice(0, 400);
  const b = to.trim().split(/\s+/).filter(Boolean).slice(0, 400);
  const n = a.length, m = b.length;
  const norm = (w: string) => w.toLowerCase().replace(/[.,;:!?"'()]/g, '');
  const L: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) L[i][j] = norm(a[i]) === norm(b[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const parts: DiffPart[] = [];
  const push = (t: DiffPart['t'], w: string) => {
    const last = parts.at(-1);
    if (last && last.t === t) last.s += ' ' + w;
    else parts.push({ t, s: w });
  };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (norm(a[i]) === norm(b[j])) (push('same', b[j]), i++, j++);
    else if (L[i + 1][j] >= L[i][j + 1]) push('del', a[i++]);
    else push('add', b[j++]);
  }
  while (i < n) push('del', a[i++]);
  while (j < m) push('add', b[j++]);
  return { parts, similar: Math.max(n, m) ? L[0][0] / Math.max(n, m) : 1 };
}
