import { del, delMany, get, getMany, setMany } from 'idb-keyval';
import type { Item, Persisted } from './types';

/**
 * Storage layout (v2): the library is split so a change only rewrites what changed.
 *   il2:meta     collections, settings, history … (small)
 *   il2:order    item ids in library order (rewritten only when items are added / removed)
 *   il2:b:<n>    the items of bucket n (bucket = hash(id) % BUCKETS)
 * v1 kept everything in one value, which meant re-cloning ~14k items after every tap.
 */
const V1 = 'imagine-library:v1';
const META = 'il2:meta';
const ORDER = 'il2:order';
export const BUCKETS = 32;
const bucketKey = (n: number) => `il2:b:${n}`;

export type Meta = Omit<Persisted, 'items' | 'version'> & { version: 2 };

export function bucketOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return (h >>> 0) % BUCKETS;
}

/** Loads v2, or v1 (then `migrated` is true and everything should be written once). */
export async function load(): Promise<{ data: Persisted; migrated: boolean } | null> {
  try {
    const meta = await get<Meta>(META);
    if (meta?.version === 2) {
      const [order, ...buckets] = await getMany<unknown>([ORDER, ...Array.from({ length: BUCKETS }, (_, n) => bucketKey(n))]);
      const byId = new Map<string, Item>();
      for (const b of buckets as (Item[] | undefined)[]) for (const it of b ?? []) byId.set(it.id, it);
      const items: Item[] = [];
      for (const id of (order as string[] | undefined) ?? []) {
        const it = byId.get(id);
        if (it) (items.push(it), byId.delete(id));
      }
      items.push(...byId.values()); // anything missing from the order list
      const { version: _v, ...rest } = meta;
      return { data: { ...rest, version: 1, items }, migrated: false };
    }
  } catch {
    /* fall through to v1 */
  }
  try {
    const v = await get<Persisted>(V1);
    if (v && v.version === 1) return { data: v, migrated: true };
  } catch {
    /* ignore */
  }
  try {
    const raw = localStorage.getItem(V1);
    if (raw) return { data: JSON.parse(raw) as Persisted, migrated: true };
  } catch {
    /* ignore */
  }
  return null;
}

/** Writes the given parts; any of them may be left out. Never throws. */
export async function save(parts: { meta?: Meta; order?: string[]; buckets?: Map<number, Item[]> }): Promise<void> {
  const entries: [IDBValidKey, unknown][] = [];
  if (parts.meta) entries.push([META, parts.meta]);
  if (parts.order) entries.push([ORDER, parts.order]);
  for (const [n, items] of parts.buckets ?? []) entries.push([bucketKey(n), items]);
  if (!entries.length) return;
  try {
    await setMany(entries);
  } catch (e) {
    console.warn('save failed', e);
  }
}

/** Drop the v1 value once v2 has been written. */
export async function dropV1(): Promise<void> {
  try {
    await del(V1);
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem(V1);
  } catch {
    /* ignore */
  }
}

export async function clear(): Promise<void> {
  try {
    await delMany([V1, META, ORDER, ...Array.from({ length: BUCKETS }, (_, n) => bucketKey(n))]);
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem(V1);
  } catch {
    /* ignore */
  }
}
