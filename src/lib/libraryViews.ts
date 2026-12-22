import { dayKey, dayLabel, ago } from './format';
import type { Item } from './types';
import { chains, inputsOf, sortByTime, sourceOf } from './views';

/**
 * Library views, built on one structure: a flat list of sections that the library renders
 * the same way – a heading (day / conversation / chain / video) and its items, either as a
 * wrapping grid or as a left-to-right row (chains). All functions work on plain copies of
 * the items (app.lite); `ref` on them is the live item.
 *
 *   date      – days
 *   dateConv  – days, inside each day its conversations
 *   chains    – generation chains, most recently updated or longest first
 *   videos    – generated videos by date, each with the chain that led to it
 *   grouped   – collections as stacks (built in Library.svelte)
 */

export type LibView = 'date' | 'dateConv' | 'chains' | 'videos' | 'grouped';
export type ChainSort = 'recent' | 'longest';

export const LIB_VIEWS: [LibView, string][] = [
  ['date', 'Date'],
  ['dateConv', 'Date › Conversation'],
  ['chains', 'Chains'],
  ['videos', 'Videos'],
  ['grouped', 'Grouped']
];

/** Older saved settings → new views. */
export function toLibView(v: unknown): LibView {
  if (v === 'conversation') return 'dateConv';
  if (v === 'chain') return 'chains';
  return LIB_VIEWS.some(([k]) => k === v) ? (v as LibView) : 'date';
}

export interface Section {
  key: string;
  /** 1 = main heading (day, chain, video), 2 = sub heading (conversation inside a day). */
  level: 1 | 2;
  title: string;
  /** Full prompt when the (clipped) title shows one – for the copy button. */
  prompt?: string;
  sub: string;
  /** Items in display order (plain copies; `.ref` is the live item). Empty for a pure heading. */
  items: Item[];
  layout: 'grid' | 'row' | 'none';
  /** Highlighted item (the video in the videos view). */
  focus?: string;
  /** Can be added to a collection as a whole (Group button). */
  groupable: boolean;
  /** Conversation id, linked to the collection when grouped. */
  conv?: string;
  /** Total items before cutting a long row. */
  total?: number;
}

const n = (x: number) => x.toLocaleString('en-US');
const plural = (x: number, w: string) => `${n(x)} ${w}${x === 1 ? '' : 's'}`;

export function countLine(items: Item[]): string {
  let v = 0, up = 0;
  for (const i of items) {
    if (i.kind === 'video') v++;
    if (sourceOf(i) === 'upload') up++;
  }
  const parts = [plural(items.length, 'item')];
  if (v && v !== items.length) parts.push(plural(v, 'video'));
  if (up) parts.push(plural(up, 'upload'));
  return parts.join(' · ');
}

const clip = (s: string, max = 90) => (s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s);
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Days, newest (or oldest) first. */
function days(items: Item[], newest: boolean): { key: number; items: Item[] }[] {
  const out: { key: number; items: Item[] }[] = [];
  for (const it of sortByTime(items, newest)) {
    const k = dayKey(it.createdAt);
    const last = out.at(-1);
    if (last && last.key === k) last.items.push(it);
    else out.push({ key: k, items: [it] });
  }
  return out;
}

// ---------------- 1. date ----------------
export function byDate(items: Item[], newest: boolean): Section[] {
  return days(items, newest).map((d) => ({
    key: 'd:' + d.key,
    level: 1,
    title: dayLabel(d.items[0].createdAt),
    sub: countLine(d.items),
    items: d.items,
    layout: 'grid',
    groupable: true
  }));
}

// ---------------- 2. date › conversation ----------------
export function byDateConversation(items: Item[], newest: boolean): Section[] {
  const out: Section[] = [];
  for (const d of days(items, newest)) {
    const convs = new Map<string, Item[]>();
    const none: Item[] = [];
    for (const it of d.items) {
      if (it.conv) (convs.get(it.conv) ?? convs.set(it.conv, []).get(it.conv)!).push(it);
      else none.push(it);
    }
    out.push({
      key: 'd:' + d.key,
      level: 1,
      title: dayLabel(d.items[0].createdAt),
      sub: `${countLine(d.items)} · ${plural(convs.size, 'conversation')}`,
      items: [],
      layout: 'none',
      groupable: false
    });
    // conversations in the order of their latest (earliest) item that day
    for (const [conv, list] of convs) {
      const named = list.find((i) => i.convTitle)?.convTitle?.trim();
      // named after where it started: the earliest item with a prompt
      const prompt = (newest ? [...list].reverse() : list).find((i) => i.prompt.trim())?.prompt.trim();
      const first = list[0].createdAt, last = list[list.length - 1].createdAt;
      out.push({
        key: `dc:${d.key}:${conv}`,
        level: 2,
        title: clip(named || prompt || 'Untitled conversation'),
        prompt: named ? undefined : prompt,
        sub: `${countLine(list)} · ${time.format(Math.min(first, last))}${first !== last ? '–' + time.format(Math.max(first, last)) : ''}`,
        items: list,
        layout: 'grid',
        groupable: true,
        conv
      });
    }
    if (none.length)
      out.push({
        key: `dc:${d.key}:none`,
        level: 2,
        title: 'No conversation',
        sub: `${countLine(none)} · not in Grok's asset data`,
        items: none,
        layout: 'grid',
        groupable: false
      });
  }
  return out;
}

// ---------------- 3. chains ----------------
/**
 * Chains are built from `context` (the whole library) and kept when they contain an item
 * that passes the filters, so filtering picks chains without cutting them apart.
 */
export function byChains(items: Item[], context: Item[], sort: ChainSort): Section[] {
  const keep = new Set(items.map((i) => i.id));
  const list = chains(context)
    .filter((c) => c.items.length >= 2 && c.items.some((i) => keep.has(i.id)))
    .map((c) => ({ ...c, updated: c.items[c.items.length - 1].createdAt }));
  list.sort((a, b) => (sort === 'longest' ? b.items.length - a.items.length || b.updated - a.updated : b.updated - a.updated));
  return list.map((c) => {
    const v = c.items.filter((i) => i.kind === 'video').length;
    const root = c.items.find((i) => i.prompt.trim()) ?? c.items[0];
    return {
      key: 'ch:' + c.items[0].id,
      level: 1,
      title: clip(root.prompt.trim() || 'Untitled chain'),
      prompt: root.prompt,
      sub: [plural(c.items.length, 'step'), v ? plural(v, 'video') : '', `updated ${ago(c.updated)}`, c.missing ? `${n(c.missing)} source${c.missing === 1 ? '' : 's'} not in library` : '']
        .filter(Boolean)
        .join(' · '),
      items: c.items,
      layout: 'row',
      groupable: true
    } satisfies Section;
  });
}

// ---------------- 4. videos with their chain ----------------
const ROW_MAX = 40;

/**
 * Every generated video (by date), shown with its whole line: all sources it was made from
 * (inputs / parent, any depth), the video, and what was made from it afterwards.
 */
export function byVideos(items: Item[], context: Item[], newest: boolean): Section[] {
  const byId = new Map(context.map((i) => [i.id, i]));
  const usedBy = new Map<string, Item[]>();
  for (const i of context) for (const s of inputsOf(i)) (usedBy.get(s) ?? usedBy.set(s, []).get(s)!).push(i);

  const walk = (start: Item, next: (i: Item) => Item[]): Item[] => {
    const seen = new Set([start.id]);
    const out: Item[] = [];
    const queue = [start];
    while (queue.length && out.length < 200) {
      for (const x of next(queue.shift()!)) {
        if (seen.has(x.id)) continue;
        seen.add(x.id);
        out.push(x);
        queue.push(x);
      }
    }
    return out;
  };
  const up = (i: Item) => inputsOf(i).map((id) => byId.get(id)).filter((x): x is Item => !!x);
  const down = (i: Item) => usedBy.get(i.id) ?? [];

  const videos = sortByTime(
    items.filter((i) => i.kind === 'video' && sourceOf(i) !== 'upload'),
    newest
  );
  return videos.map((v) => {
    const before = walk(v, up);
    const after = walk(v, down);
    const line = sortByTime([...before, v, ...after], false);
    const missing = inputsOf(v).filter((id) => !byId.has(id)).length;
    const row = line.length > ROW_MAX ? line.slice(Math.max(0, line.indexOf(v) - ROW_MAX + 6), Math.max(0, line.indexOf(v) - ROW_MAX + 6) + ROW_MAX) : line;
    return {
      key: 'v:' + v.id,
      level: 1,
      title: clip(v.prompt.trim() || 'Video'),
      prompt: v.prompt,
      sub: [
        `${dayLabel(v.createdAt)} ${time.format(v.createdAt)}`,
        v.dur ?? '',
        before.length ? `made from ${plural(before.length, 'step')}` : missing ? 'source not in library' : 'no source',
        after.length ? `${plural(after.length, 'follow-up')}` : ''
      ]
        .filter(Boolean)
        .join(' · '),
      items: row,
      layout: 'row',
      focus: v.id,
      groupable: line.length > 1,
      total: line.length
    } satisfies Section;
  });
}
