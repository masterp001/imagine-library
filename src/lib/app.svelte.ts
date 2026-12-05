import { chains, inheritedPrompt, inputsOf, sessions } from './views';
import * as db from './db';
import { untrack } from 'svelte';
import { DEMO_COLLS, demoItems } from './demo';
import { mergeIntoLibrary, parseText, type ParsedAsset } from './importer';
import type { Collection, ImportRecord, Item, Picker, Scope, Screen, Settings, SourceFilter } from './types';

interface Frame {
  screen: Screen;
  cur: string;
  coll: string;
}

interface NavExtra extends Partial<Frame> {
  /** Ordered ids the detail view swipes through. */
  seq?: string[];
}

export type Lite = Item & { ref: Item };
function toLite(it: Item): Lite {
  return {
    id: it.id,
    createdAt: it.createdAt,
    kind: it.kind,
    source: it.source,
    mime: it.mime,
    mediaUrl: it.mediaUrl,
    prompt: it.prompt,
    conv: it.conv,
    convTitle: it.convTitle,
    inputs: it.inputs ? [...it.inputs] : undefined,
    parent: it.parent,
    root: it.root,
    w: it.w,
    h: it.h,
    ref: it
  } as Lite;
}

const DEFAULT_SETTINGS: Settings = { layout: 'masonry', hideRRated: false, loadMedia: true, view: 'date', newestFirst: true, tileSize: 160, hideCollected: false, unblur: false };

class App {
  // ---- persisted ----
  items = $state<Item[]>([]);
  colls = $state<Collection[]>([]);
  settings = $state<Settings>({ ...DEFAULT_SETTINGS });
  history = $state<ImportRecord[]>([]);
  recents = $state<string[]>([]);
  lastImport = $state<number | null>(null);
  demo = $state(false);
  ready = $state(false);

  // ---- ui ----
  screen = $state<Screen>('library');
  stack = $state<Frame[]>([]);
  cur = $state('');
  /** Desktop-sized window (≥1024px): side rail, more columns, two-pane detail. */
  wide = $state(false);
  /** Swipe order for the detail view (ids of the list it was opened from). */
  seq = $state.raw<string[]>([]);
  #seqStack: string[][] = [];
  coll = $state('');
  /** Library filters (not persisted). */
  source = $state<SourceFilter>('all');
  kind = $state<'all' | 'image' | 'video'>('all');
  /** Library scroll position + rendered amount, restored when coming back to it. */
  libScroll = { top: 0, limit: 0, key: '' };
  favOnly = $state(false);
  selecting = $state(false);
  selected = $state<string[]>([]);
  sheet = $state(false);
  pasteOpen = $state(false);
  picker = $state<Picker | null>(null);
  /** Library select mode started from a collection's "Add items": selected items go there. */
  addTarget = $state('');
  q = $state('');
  scope = $state<Scope>('all');
  toast = $state<string | null>(null);
  importing = $state(false);
  importPct = $state(0);
  importLine = $state('');

  // ---- derived ----
  visible = $derived(this.settings.hideRRated ? this.items.filter((i) => !i.rRated) : this.items);
  byId = $derived(new Map(this.items.map((i) => [i.id, i])));
  /** id → items generated from it (inputAssets / parent). */
  usedBy = $derived.by(() => {
    const m = new Map<string, Item[]>();
    for (const it of this.items) for (const src of inputsOf(it)) (m.get(src) ?? m.set(src, []).get(src)!).push(it);
    for (const l of m.values()) l.sort((a, b) => a.createdAt - b.createdAt);
    return m;
  });
  /** Own prompt, or the prompt of the nearest source asset when Grok stored none. */
  promptOf(it: Item) {
    return inheritedPrompt(it, this.byId);
  }

  /** id → session key / chain key, for "open this session / chain" from the detail view. */
  index = $derived.by(() => {
    const session = new Map<string, string>(), chain = new Map<string, string>();
    const sessionSize = new Map<string, number>(), chainSize = new Map<string, number>();
    for (const s of sessions(this.visible)) {
      const k = 's:' + s[0].createdAt;
      sessionSize.set(k, s.length);
      for (const it of s) session.set(it.id, k);
    }
    for (const c of chains(this.visible)) {
      const k = 'ch:' + c.items[0].id;
      chainSize.set(k, c.items.length);
      for (const it of c.items) chain.set(it.id, k);
    }
    return { session, chain, sessionSize, chainSize };
  });
  /** responseId → items of that request; conversation id → number of visible items. */
  byResponse = $derived.by(() => {
    const m = new Map<string, Item[]>();
    for (const it of this.items) if (it.response) (m.get(it.response) ?? m.set(it.response, []).get(it.response)!).push(it);
    return m;
  });
  convSize = $derived.by(() => {
    const m = new Map<string, number>();
    for (const it of this.visible) if (it.conv) m.set(it.conv, (m.get(it.conv) ?? 0) + 1);
    return m;
  });

  #toastTimer: ReturnType<typeof setTimeout> | undefined;
  #saveTimer: ReturnType<typeof setTimeout> | undefined;
  #histDepth = 0;
  #ignorePops = 0;

  // ================= lifecycle =================
  async init() {
    const mq = matchMedia('(min-width: 1024px)');
    this.wide = mq.matches;
    mq.addEventListener('change', (e) => (this.wide = e.matches));
    const loaded = await db.load();
    const saved = loaded?.data;
    // Nothing in v2 format yet (first start, demo, or upgrade from v1): the first save writes everything.
    this.#fullSave = !loaded || loaded.migrated;
    this.#migrated = !!loaded?.migrated;
    if (saved) {
      this.items = saved.items;
      this.colls = saved.colls;
      this.settings = { ...DEFAULT_SETTINGS, ...saved.settings };
      this.history = saved.history ?? [];
      this.recents = saved.recents ?? [];
      this.lastImport = saved.lastImport ?? null;
      this.demo = !!saved.demo;
    } else {
      this.loadDemo(false);
    }
    this.ready = true;
    this.#startPersistence();
    if (loaded?.migrated) this.scheduleSave();
    window.addEventListener('popstate', this.#onPop);
    (window as unknown as { ilBack?: () => boolean }).ilBack = () => this.hardwareBack();
    // Don't lose the last change when the app is closed or sent to the background.
    const flush = () => {
      this.flushSave();
      for (const fn of this.#onHide) fn();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
  }

  // ================= persistence =================
  // One effect per storage bucket watches only its own items, so a change (a favorite,
  // a collection edit, a fetched prompt) rewrites ~1/32 of the library instead of all
  // of it. Settings / collections / history are a separate, small value.

  /**
   * Plain (non-reactive) copies of the visible items with the fields that filtering and
   * grouping read; `ref` is the live item. Rebuilt only when such a field changes, so
   * filter / view / sort changes loop over plain objects instead of ~14k proxies.
   */
  lite = $derived.by(() => {
    const vis = this.visible;
    return this.scan(() => vis.map(toLite), 'struct');
  });

  /** Per kind of field, so e.g. a favorite doesn't regroup the whole library. */
  rev = $state({ struct: 0, fav: 0, coll: 0 });

  /**
   * Run `fn` without tracking item fields. It re-runs when the item list changes or when a
   * field of one of the given kinds changes:
   *   struct – createdAt, kind, source/mime, conversation, inputs/parent/root, response, rRated
   *   fav    – favorites
   *   coll   – collection membership
   */
  scan<T>(fn: () => T, ...kinds: ('struct' | 'fav' | 'coll')[]): T {
    void this.items;
    for (const k of kinds.length ? kinds : (['struct'] as const)) void this.rev[k];
    return untrack(fn);
  }

  #buckets = $derived.by(() => {
    const b: Item[][] = Array.from({ length: db.BUCKETS }, () => []);
    for (const it of this.items) b[db.bucketOf(it.id)].push(it);
    return b;
  });
  #dirtyBuckets = new Set<number>();
  #dirtyMeta = false;
  #dirtyOrder = false;
  #fullSave = false;
  #migrated = false;

  #startPersistence() {
    const readItem = (it: Item) => {
      void it.prompt, it.kind, it.w, it.h, it.createdAt, it.model, it.mode, it.seed, it.fav, it.rating, it.parent, it.variant;
      void it.notes, it.dur, it.mediaUrl, it.thumbUrl, it.thumbhash, it.rRated, it.hue, it.grokUrl;
      void it.source, it.mime, it.conv, it.convTitle, it.root, it.response, it.gen, it.detailAt;
      if (it.inputs) for (const x of it.inputs) void x;
      for (const c of it.colls) void c;
    };
    const read = (v: unknown): void => {
      if (v === null || typeof v !== 'object') return;
      if (Array.isArray(v)) for (const x of v) read(x);
      else for (const k in v) read((v as Record<string, unknown>)[k]);
    };
    /** Effect that skips its first run (that's just loading) and then calls `mark`. */
    const watch = (deps: () => void, mark: () => void) => {
      let first = true;
      $effect(() => {
        deps();
        if (first) return void (first = false);
        untrack(() => {
          mark();
          this.scheduleSave();
        });
      });
    };
    $effect.root(() => {
      for (let n = 0; n < db.BUCKETS; n++)
        watch(
          () => {
            for (const it of this.#buckets[n]) readItem(it);
          },
          () => this.#dirtyBuckets.add(n)
        );
      for (let n = 0; n < db.BUCKETS; n++) {
        const bucket = () => this.#buckets[n];
        watch(
          () => {
            for (const it of bucket()) {
              void it.createdAt, it.kind, it.source, it.mime, it.conv, it.convTitle, it.parent, it.variant, it.root, it.response, it.rRated;
              if (it.inputs) for (const x of it.inputs) void x;
            }
          },
          () => this.rev.struct++
        );
        watch(
          () => {
            for (const it of bucket()) void it.fav;
          },
          () => this.rev.fav++
        );
        watch(
          () => {
            for (const it of bucket()) for (const c of it.colls) void c;
          },
          () => this.rev.coll++
        );
      }
      watch(
        () => void (this.items, this.items.length),
        () => (this.#dirtyOrder = true)
      );
      watch(
        () => {
          read(this.colls);
          read(this.settings);
          read(this.history);
          read(this.recents);
          void this.lastImport;
          void this.demo;
        },
        () => (this.#dirtyMeta = true)
      );
    });
  }

  get #dirty() {
    return this.#fullSave || this.#dirtyMeta || this.#dirtyOrder || this.#dirtyBuckets.size > 0;
  }

  #write() {
    if (!this.#dirty) return;
    const full = this.#fullSave;
    const buckets = new Map<number, Item[]>();
    for (const n of full ? this.#buckets.keys() : this.#dirtyBuckets) buckets.set(n, $state.snapshot(this.#buckets[n]) as Item[]);
    const meta: db.Meta | undefined =
      full || this.#dirtyMeta
        ? ($state.snapshot({
            version: 2 as const,
            colls: this.colls,
            settings: this.settings,
            history: this.history,
            recents: this.recents,
            lastImport: this.lastImport,
            demo: this.demo
          }) as db.Meta)
        : undefined;
    const order = full || this.#dirtyOrder ? this.items.map((i) => i.id) : undefined;
    this.#dirtyBuckets.clear();
    this.#dirtyMeta = this.#dirtyOrder = this.#fullSave = false;
    const done = db.save({ meta, order, buckets });
    if (full && this.#migrated) {
      this.#migrated = false;
      done.then(() => db.dropV1());
    }
  }

  flushSave() {
    clearTimeout(this.#saveTimer);
    this.#write();
  }

  scheduleSave() {
    if (!this.ready) return;
    clearTimeout(this.#saveTimer);
    // Write only after things settle, so taps stay instant.
    this.#saveTimer = setTimeout(() => {
      if ('requestIdleCallback' in window) requestIdleCallback(() => this.#write(), { timeout: 2000 });
      else this.#write();
    }, 600);
  }

  loadDemo(announce = true) {
    this.items = demoItems();
    this.colls = DEMO_COLLS.map((c) => ({ ...c }));
    this.demo = true;
    this.lastImport = Date.now() - 4 * 60_000;
    this.history = [];
    this.recents = ['jellyfish', 'seed:4417092', 'mode:fun', 'album cover'];
    if (announce) this.say('Demo library loaded');
  }

  async clearLibrary() {
    this.items = [];
    this.colls = [];
    this.history = [];
    this.recents = [];
    this.lastImport = null;
    this.demo = false;
    this.selected = [];
    this.selecting = false;
    await db.clear();
    this.#fullSave = true;
    this.scheduleSave();
    this.say('Library cleared');
  }

  // ================= feedback =================
  say(msg: string) {
    clearTimeout(this.#toastTimer);
    this.toast = msg;
    this.#toastTimer = setTimeout(() => (this.toast = null), 2600);
  }

  async copy(text: string, msg: string) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch { /* ignore */ }
    }
    this.say(ok ? msg : 'Copy not allowed here');
  }

  async share(url: string) {
    if (navigator.share) {
      try {
        await navigator.share({ url, title: 'Grok Imagine' });
        return;
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') return;
      }
    }
    await this.copy(url, 'Grok link copied');
  }

  // ================= navigation =================
  #push() {
    try {
      history.pushState({ il: true }, '');
      this.#histDepth++;
    } catch { /* sandboxed */ }
  }

  #onPop = () => {
    if (this.#ignorePops > 0) {
      this.#ignorePops--;
      return;
    }
    if (this.#histDepth > 0) this.#histDepth--;
    this.#handleBack();
  };

  /**
   * Back from UI buttons: routes through browser history so Android's back gesture stays in sync.
   * `steps` > 1 closes several layers at once (e.g. picker + selection).
   */
  back(steps = 1) {
    if (steps <= 1) {
      if (this.#histDepth > 0) history.back();
      else this.#handleBack();
      return;
    }
    const k = Math.min(steps, this.#histDepth);
    for (let i = 0; i < steps; i++) this.#handleBack();
    if (k > 0) {
      this.#histDepth -= k;
      this.#ignorePops++;
      try {
        history.go(-k);
      } catch {
        this.#ignorePops = 0;
      }
    }
  }

  #handleBack() {
    if (this.pasteOpen) return void (this.pasteOpen = false);
    if (this.picker) return void (this.picker = null);
    if (this.sheet) return void (this.sheet = false);
    if (this.selecting) {
      this.selecting = false;
      this.selected = [];
      this.addTarget = '';
      return;
    }
    const f = this.stack.at(-1);
    if (f) {
      this.stack = this.stack.slice(0, -1);
      this.seq = this.#seqStack.pop() ?? [];
      this.screen = f.screen;
      this.cur = f.cur;
      this.coll = f.coll;
      return;
    }
    if (this.screen !== 'library') this.screen = 'library';
  }

  #exitArmed = 0;
  #onHide: (() => void)[] = [];
  /** Run `fn` when the app is closed or sent to the background (to write pending data). */
  onHide(fn: () => void) {
    this.#onHide.push(fn);
  }

  /**
   * Android back button / gesture (called from MainActivity). Returns true when the app
   * handled it; false lets Android close the app. At the start screen the first press only
   * shows a hint, a second one within 2 s closes.
   */
  hardwareBack(): boolean {
    if (this.#histDepth > 0) {
      history.back();
      return true;
    }
    if (this.pasteOpen || this.picker || this.sheet || this.selecting || this.stack.length || this.screen !== 'library') {
      this.#handleBack();
      return true;
    }
    if (Date.now() - this.#exitArmed < 2000) return false;
    this.#exitArmed = Date.now();
    this.say('Press back again to close');
    return true;
  }

  nav(screen: Screen, extra: NavExtra = {}) {
    this.stack = [...this.stack, { screen: this.screen, cur: this.cur, coll: this.coll }];
    this.#seqStack.push(this.seq);
    if (extra.seq) this.seq = extra.seq;
    this.screen = screen;
    if (extra.cur !== undefined) this.cur = extra.cur;
    if (extra.coll !== undefined) this.coll = extra.coll;
    this.#push();
  }

  tab(screen: Screen) {
    this.stack = [];
    this.#seqStack = [];
    this.screen = screen;
    this.selecting = false;
    this.selected = [];
    this.sheet = false;
    this.pasteOpen = false;
    this.picker = null;
    this.addTarget = '';
    if (this.#histDepth > 0) {
      this.#ignorePops++;
      const n = this.#histDepth;
      this.#histDepth = 0;
      try { history.go(-n); } catch { this.#ignorePops = 0; }
    }
  }

  openSheet(ids?: string[]) {
    if (ids) this.selected = ids;
    this.sheet = true;
    this.#push();
  }

  openPicker(p: Picker) {
    this.picker = p;
    this.#push();
  }

  openPaste() {
    this.pasteOpen = true;
    this.#push();
  }

  // ================= selection =================
  startSelect(withId?: string) {
    if (!this.selecting) {
      this.selecting = true;
      this.#push();
    }
    if (withId && !this.selected.includes(withId)) this.selected = [...this.selected, withId];
  }

  toggleSel(id: string) {
    this.selected = this.selected.includes(id) ? this.selected.filter((x) => x !== id) : [...this.selected, id];
  }

  // ================= mutations =================
  patch(ids: string[], fn: (i: Item) => Partial<Item>) {
    const set = new Set(ids);
    for (const it of this.items) if (set.has(it.id)) Object.assign(it, fn(it));
  }

  collItems(id: string): Item[] {
    return this.visible.filter((i) => i.colls.includes(id));
  }

  newCollection(name: string, ids: string[] = []): string {
    const id = 'c' + Date.now().toString(36);
    this.colls = [...this.colls, { id, name }];
    if (ids.length) this.patch(ids, (i) => ({ colls: [...new Set([...i.colls, id])] }));
    return id;
  }

  renameCollection(id: string, name: string) {
    const c = this.colls.find((x) => x.id === id);
    if (c && name.trim()) c.name = name.trim();
  }

  deleteCollection(id: string) {
    this.deleteCollections([id]);
  }

  deleteCollections(ids: string[]) {
    const drop = new Set(ids);
    this.colls = this.colls.filter((c) => !drop.has(c.id));
    for (const it of this.items) if (it.colls.some((c) => drop.has(c))) it.colls = it.colls.filter((c) => !drop.has(c));
  }

  setCollectionNote(id: string, note: string) {
    const c = this.colls.find((x) => x.id === id);
    if (c) c.note = note.trim() || undefined;
  }

  addToCollection(id: string, ids: string[]) {
    this.patch(ids, (i) => (i.colls.includes(id) ? {} : { colls: [...i.colls, id] }));
  }

  removeFromCollection(id: string, ids: string[]) {
    this.patch(ids, (i) => ({ colls: i.colls.filter((c) => c !== id) }));
  }

  /** Items leave `from` and land in `to`. */
  moveItems(from: string, to: string, ids: string[]) {
    this.patch(ids, (i) => ({ colls: [...new Set([...i.colls.filter((c) => c !== from), to])] }));
  }

  /**
   * Merge `sources` into `target`: every item of a source ends up in the target
   * (no duplicates), notes are appended, the sources are removed.
   * Returns the number of items in the target afterwards.
   */
  mergeCollections(target: string, sources: string[]): number {
    const src = new Set(sources.filter((s) => s !== target));
    if (!src.size || !this.colls.some((c) => c.id === target)) return this.collItems(target).length;
    for (const it of this.items) {
      if (!it.colls.some((c) => src.has(c))) continue;
      it.colls = [...new Set([...it.colls.filter((c) => !src.has(c)), target])];
    }
    const t = this.colls.find((c) => c.id === target)!;
    const notes = [t.note, ...this.colls.filter((c) => src.has(c.id)).map((c) => (c.note ? `${c.name}: ${c.note}` : ''))].filter(Boolean);
    if (notes.length) t.note = notes.join('\n\n');
    this.colls = this.colls.filter((c) => !src.has(c.id));
    return this.collItems(target).length;
  }

  addRecent(q: string) {
    const v = q.trim();
    if (!v) return;
    this.recents = [v, ...this.recents.filter((r) => r !== v)].slice(0, 8);
  }

  // ================= import =================
  /** Merge parsed assets into the library (import and live sync). */
  mergeParsed(parsed: ParsedAsset[], source: string, record = true) {
    const base = this.demo ? [] : ($state.snapshot(this.items) as Item[]);
    if (this.demo) {
      this.colls = [];
      this.demo = false;
    }
    const { items, added, updated } = mergeIntoLibrary(base, parsed);
    this.items = items;
    if (record) {
      this.lastImport = Date.now();
      this.history = [{ at: this.lastImport, added, updated, source }, ...this.history].slice(0, 20);
    }
    return { added, updated };
  }

  async importText(text: string, source: string) {
    if (this.importing) return;
    this.importing = true;
    this.importPct = 5;
    this.importLine = 'Reading export…';
    try {
      await tick();
      this.importPct = 30;
      this.importLine = 'Parsing assets…';
      await tick();
      const parsed = parseText(text);
      if (!parsed.length) throw new Error('No Grok assets found in this file');
      this.importPct = 70;
      this.importLine = `Merging ${parsed.length.toLocaleString('en-US')} assets…`;
      await tick();
      const { added, updated } = this.mergeParsed(parsed, source);
      this.importPct = 100;
      this.say(`Imported · ${added} new, ${updated} updated`);
    } catch (e) {
      this.say((e as Error).message || 'Import failed');
    } finally {
      setTimeout(() => (this.importing = false), 400);
    }
  }
}

const tick = () => new Promise((r) => setTimeout(r, 30));

export const app = new App();
