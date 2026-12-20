// Cached per hour: called for every item when grouping by day.
const dayCache = new Map<number, number>();
const startOfDay = (t: number) => {
  const h = Math.floor(t / 3_600_000);
  let v = dayCache.get(h);
  if (v === undefined) {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    v = d.getTime();
    if (dayCache.size > 50_000) dayCache.clear();
    dayCache.set(h, v);
  }
  return v;
};
const fmtDay = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const fmtDayYear = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const fmtTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export function dayKey(t: number): number {
  return startOfDay(t);
}

export function dayLabel(t: number, now = Date.now()): string {
  const diff = Math.round((startOfDay(now) - startOfDay(t)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return (sameYear ? fmtDay : fmtDayYear).format(d);
}

export function timeLabel(t: number): string {
  return fmtTime.format(t);
}

export function dateTime(t: number): string {
  return `${dayLabel(t)}, ${timeLabel(t)}`;
}

export function ago(t: number | null, now = Date.now()): string {
  if (!t) return 'never';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export const num = (n: number) => n.toLocaleString('en-US');

/** Placeholder while media loads: near-neutral dark stripes, only a hint of the item's hue. */
export const stripe = (h: number) =>
  `repeating-linear-gradient(135deg, oklch(0.22 0.018 ${h}) 0 10px, oklch(0.195 0.018 ${h}) 10px 20px)`;

/** Empty media slot: the Adtron hatch (135°, 8px bands) on the chip fill. */
export const EMPTY_STRIPE = 'repeating-linear-gradient(135deg, rgba(0,0,0,0.13) 0 8px, rgba(255,255,255,0.03) 8px 16px), #262a30';

/** "0:06" / "1:02:03" → seconds (0 when unknown). */
export function secondsOf(dur: string | null | undefined): number {
  if (!dur) return 0;
  return dur.split(':').reduce((a, p) => a * 60 + (Number(p) || 0), 0);
}

/** Seconds → "0:42" / "1:02:03". */
export function fmtDur(s: number): string {
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
