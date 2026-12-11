import { chains, inheritedPrompt, inputsOf, sortByTime } from './views';
import { buildIndex } from './search';
import { byChains } from './libraryViews';
import * as db from './db';
import { untrack } from 'svelte';
import { DEMO_COLLS, demoItems } from './demo';
import { mergeIntoLibrary, parseText, type ParsedAsset } from './importer';
import type { AssetPick, Collection, Film, ImportRecord, Item, Picker, Scene, Scope, Screen, Settings, SourceFilter } from './types';

/** A project: stored as a collection; its scenes form the film. */
export type Project = Collection;

interface Frame {
  screen: Screen;
  cur: string;
  coll: string;
  tab?: ProjectTab;
}
export type ProjectTab = 'assets' | 'story';

interface NavExtra extends Partial<Frame> {
  /** Ordered ids the detail view swipes through. */
  seq?: string[];
}

/**
 * Plain copy of an item for storage: own fields read once, nested values (colls, inputs,
 * gen …) copied via JSON. Much cheaper than a generic deep snapshot of ~14k proxies.
 */
function plainItem(it: Item): Item {
  const o: Record<string, unknown> = {};
  for (const k of Object.keys(it)) {
    const v = (it as unknown as Record<string, unknown>)[k];
    o[k] = v !== null && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
  }
  return o as unknown as Item;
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
    response: it.response,
    dur: it.dur,
    rRated: it.rRated,
    root: it.root,
    gone: it.gone,
    w: it.w,
    h: it.h,
    ref: it
  } as Lite;
}

const DEFAULT_SETTINGS: Settings = { layout: 'masonry', hideRRated: false, loadMedia: true, view: 'date', newestFirst: true, tileSize: 160, hideCollected: false };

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
  screen = $state<Screen>('home');
  stack = $state<Frame[]>([]);
  cur = $state('');
  /** Desktop-sized window (≥1024px): side rail, more columns, two-pane detail. */
  wide = $state(false);
  /** Swipe order for the detail view (ids of the list it was opened from). */
  seq = $state.raw<string[]>([]);
  #seqStack: string[][] = [];
  coll = $state('');
  /** Open project's tab (screen 'collection'): its assets or its storyboard / film. */
  projectTab = $state<ProjectTab>('assets');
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
  assetPick = $state.raw<AssetPick | null>(null);
  /** Project whose film is being played back (id), shown over everything. */
  playing = $state('');
  /** Library select mode started from a collection's "Add items": selected items go there. */
  addTarget = $state('');
  q = $state('');
  scope = $state<Scope>('all');
  toast = $state<string | null>(null);
  importing = $state(false);
  importPct = $state(0);
  importLine = $state('');

  // ---- derived ----
  /** Screen under the detail layer (the detail view opens over the screen it came from). */
  baseScreen = $derived.by<Screen>(() => {
    if (this.screen !== 'detail') return this.screen;
    for (let i = this.stack.length - 1; i >= 0; i--) if (this.stack[i].screen !== 'detail') return this.stack[i].screen;
    return 'library';
  });
  visible = $derived(this.settings.hideRRated ? this.items.filter((i) => !i.rRated) : this.items);
  // Lookup maps are built from plain data (ids never change; `lite` holds the link fields),
  // so they don't register a dependency per item and are cheap to rebuild.
  byId = $derived.by(() => {
    const items = this.items;
    return untrack(() => new Map(items.map((i) => [i.id, i])));
  });
  /** id → items generated from it (inputAssets / parent). */
  usedBy = $derived.by(() => {
    const m = new Map<string, Lite[]>();
    for (const l of this.lite) for (const src of inputsOf(l)) (m.get(src) ?? m.set(src, []).get(src)!).push(l);
    const out = new Map<string, Item[]>();
    for (const [k, l] of m) out.set(k, (sortByTime(l, false) as Lite[]).map((x) => x.ref));
    return out;
  });
  /** Own prompt, or the prompt of the nearest source asset when Grok stored none. */
  promptOf(it: Item) {
    return inheritedPrompt(it, this.byId);
  }

  /**
   * Search index: plain lower-cased text per visible item (prompt incl. inherited, notes,
   * metadata line, collection names). Rebuilt only when such data changes, so a keystroke
   * is one quick pass over plain strings instead of formatting / looking up per item.
   */
  searchIndex = $derived.by(() => {
    const lite = this.lite, names = this.collNames;
    return this.scan(() => buildIndex(lite.map((l) => l.ref), names, (i) => this.promptOf(i).text), 'struct', 'coll', 'text');
  });

  /** id → chain key, for "open this chain" from the detail view. */
  index = $derived.by(() => {
    const chain = new Map<string, string>(), chainSize = new Map<string, number>();
    for (const c of chains(this.lite)) {
      const k = 'ch:' + c.items[0].id;
      chainSize.set(k, c.items.length);
      for (const it of c.items) chain.set(it.id, k);
    }
    return { chain, chainSize };
  });
  /** responseId → items of that request; conversation id → number of visible items. */
  byResponse = $derived.by(() => {
    const m = new Map<string, Item[]>();
    for (const l of this.lite) if (l.response) (m.get(l.response) ?? m.set(l.response, []).get(l.response)!).push(l.ref);
    return m;
  });
  convSize = $derived.by(() => {
    const m = new Map<string, number>();
    for (const l of this.lite) if (l.conv) m.set(l.conv, (m.get(l.conv) ?? 0) + 1);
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
      if (saved.films?.length) {
        this.#migrateFilms(saved.films);
        this.#fullSave = true;
      }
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
    // Build the lookup maps the detail view needs while the app is idle, not on the first tap.
    const warm = () => void (this.lite, this.index, this.usedBy, this.byResponse, this.convSize);
    if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 4000 });
    else setTimeout(warm, 1500);
    if (loaded?.migrated || this.#fullSave) this.scheduleSave();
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
  rev = $state({ struct: 0, fav: 0, coll: 0, text: 0, pick: 0 });

  /**
   * Run `fn` without tracking item fields. It re-runs when the item list changes or when a
   * field of one of the given kinds changes:
   *   struct – createdAt, kind, source/mime, conversation, inputs/parent/root, response, rRated
   *   fav    – favorites
   *   coll   – collection membership
   */
  scan<T>(fn: () => T, ...kinds: ('struct' | 'fav' | 'coll' | 'text' | 'pick')[]): T {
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
      void it.source, it.mime, it.conv, it.convTitle, it.root, it.response, it.gen, it.detailAt, it.pick, it.listed, it.gone, it.origin;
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
      // Per bucket: the same array as before unless its members changed, so adding a few
      // items (sync) only wakes the watchers of the buckets they land in.
      const lists: (() => Item[])[] = [];
      for (let n = 0; n < db.BUCKETS; n++) {
        let prev: Item[] = [];
        const list = $derived.by(() => {
          const next = this.#buckets[n];
          if (next.length === prev.length && next.every((it, i) => it === prev[i])) return prev;
          return (prev = next);
        });
        lists.push(() => list);
      }
      for (let n = 0; n < db.BUCKETS; n++)
        watch(
          () => {
            for (const it of lists[n]()) readItem(it);
          },
          () => this.#dirtyBuckets.add(n)
        );
      for (let n = 0; n < db.BUCKETS; n++) {
        const bucket = lists[n];
        watch(
          () => {
            for (const it of bucket()) {
              void it.createdAt, it.kind, it.source, it.mime, it.conv, it.convTitle, it.parent, it.variant, it.root, it.response, it.rRated, it.gone;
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
            for (const it of bucket()) void it.pick;
          },
          () => this.rev.pick++
        );
        watch(
          () => {
            for (const it of bucket()) for (const c of it.colls) void c;
          },
          () => this.rev.coll++
        );
        watch(
          () => {
            for (const it of bucket()) void it.prompt, it.notes, it.mode, it.seed, it.model, it.w, it.h;
          },
          () => this.rev.text++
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

  /**
   * Write pending changes. Settings / collections / order go at once (small); item buckets
   * are written a few at a time in idle periods, so a change touching every item (e.g.
   * auto-grouping) doesn't freeze the app. `now` (closing / backgrounding) writes all at once.
   */
  #queue: number[] = [];
  #writing = false;
  #write(now = false) {
    if (!this.#dirty && !this.#queue.length) return;
    const full = this.#fullSave;
    const meta: db.Meta | undefined =
      full || this.#dirtyMeta
        ? ($state.snapshot({
            version: 2 as const,
            colls: this.colls,
            films: [],
            settings: this.settings,
            history: this.history,
            recents: this.recents,
            lastImport: this.lastImport,
            demo: this.demo
          }) as db.Meta)
        : undefined;
    const order = full || this.#dirtyOrder ? untrack(() => this.items.map((i) => i.id)) : undefined;
    const add = full ? [...this.#buckets.keys()] : [...this.#dirtyBuckets];
    this.#queue = [...new Set([...this.#queue, ...add])];
    this.#dirtyBuckets.clear();
    this.#dirtyMeta = this.#dirtyOrder = this.#fullSave = false;
    const dropV1 = full && this.#migrated;
    if (dropV1) this.#migrated = false;
    if (meta || order) void db.save({ meta, order });

    const step = (deadline?: IdleDeadline) => {
      if (!this.#queue.length) return void (this.#writing = false); // drained by a flush meanwhile
      const buckets = new Map<number, Item[]>();
      do {
        const n = this.#queue.shift()!;
        buckets.set(n, untrack(() => this.#buckets[n].map(plainItem)));
      } while (this.#queue.length && (now || (deadline && deadline.timeRemaining() > 6)));
      const done = db.save({ buckets });
      if (this.#queue.length) {
        if ('requestIdleCallback' in window) requestIdleCallback(step, { timeout: 1000 });
        else setTimeout(step, 30);
      } else {
        this.#writing = false;
        if (dropV1) done.then(() => db.dropV1());
      }
    };
    if (!this.#queue.length) return;
    if (now) {
      step();
      return;
    }
    if (this.#writing) return; // the running chain picks up the new buckets
    this.#writing = true;
    if ('requestIdleCallback' in window) requestIdleCallback(step, { timeout: 1000 });
    else step();
  }

  flushSave() {
    clearTimeout(this.#saveTimer);
    this.#write(true);
  }

  scheduleSave() {
    if (!this.ready) return;
    clearTimeout(this.#saveTimer);
    // Write only after things settle, so taps stay instant.
    this.#saveTimer = setTimeout(() => this.#write(), 600);
  }

  loadDemo(announce = true) {
    this.items = demoItems();
    this.colls = DEMO_COLLS.map((c) => ({ ...c }));
    this.#demoFilm(this.items);
    this.demo = true;
    this.lastImport = Date.now() - 4 * 60_000;
    this.history = [];
    this.recents = ['jellyfish', 'seed:4417092', 'mode:fun', 'album cover'];
    if (announce) this.say('Demo library loaded');
  }

  /** Example storyboard for the demo library: clips made from images, one waiting for its clip, one only planned. */
  #demoFilm(items: Item[]) {
    const byId = new Map(items.map((i) => [i.id, i]));
    const made = items.filter((v) => v.kind === 'video' && v.parent && byId.get(v.parent)?.kind === 'image');
    const stills = items.filter((i) => i.kind === 'image' && !made.some((v) => v.parent === i.id));
    const scenes: Scene[] = [];
    let n = 0;
    for (const v of made.slice(0, 3)) {
      scenes.push({ id: 'ds' + n++, start: v.parent!, video: n === 3 ? undefined : v.id, prompt: v.prompt });
    }
    if (stills[0]) scenes.push({ id: 'ds' + n++, start: stills[0].id, prompt: 'Slow push-in, light rain, the camera drifts left' });
    const p = this.colls[0];
    if (!p) return;
    p.scenes = scenes;
    // the project holds everything its scenes use
    const ids = scenes.flatMap((s) => [s.start, s.video]).filter((x): x is string => !!x);
    for (const it of items) if (ids.includes(it.id) && !it.colls.includes(p.id)) it.colls = [...it.colls, p.id];
  }

  /**
   * Films used to be separate (collections as their pool). Now a project holds assets and
   * scenes: a film with one pool collection moves its scenes into it; otherwise a new
   * project named after the film gets the pool's items and the scenes.
   */
  #migrateFilms(films: Film[]) {
    const fid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const colls = this.colls.map((c) => ({ ...c }));
    const add = new Map<string, Film>(); // new project id → the film it came from
    for (const f of films) {
      const one = f.pool.length === 1 ? colls.find((c) => c.id === f.pool[0]) : undefined;
      if (one && !one.scenes?.length) {
        one.scenes = f.scenes;
        add.set(one.id, { ...f, pool: [] }); // only the scene assets join
        continue;
      }
      const id = fid();
      colls.push({ id, name: f.name, scenes: f.scenes });
      add.set(id, f);
    }
    this.colls = colls;
    const extra = new Map<string, Set<string>>(); // item id → projects
    for (const [pid, f] of add) {
      const want = new Set(f.pool);
      const sceneIds = new Set(f.scenes.flatMap((s) => [s.start, s.video]).filter(Boolean) as string[]);
      for (const it of this.items) if (it.colls.some((c) => want.has(c)) || sceneIds.has(it.id)) (extra.get(it.id) ?? extra.set(it.id, new Set()).get(it.id)!).add(pid);
    }
    for (const it of this.items) {
      const e = extra.get(it.id);
      if (e) it.colls = [...new Set([...it.colls, ...e])];
    }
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
    const then = this.#afterBack.splice(0);
    for (const fn of then) fn();
  };
  #afterBack: (() => void)[] = [];

  /** Close the top layer, then run `fn` (e.g. navigate somewhere new once a sheet is gone). */
  backThen(fn: () => void) {
    if (this.#histDepth > 0) {
      this.#afterBack.push(fn);
      history.back();
    } else {
      this.#handleBack();
      fn();
    }
  }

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
    if (this.playing) return void (this.playing = '');
    if (this.assetPick) return void (this.assetPick = null);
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
      this.projectTab = f.tab ?? 'assets';
      return;
    }
    if (this.screen !== 'home') this.screen = 'home';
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
    if (this.pasteOpen || this.picker || this.playing || this.assetPick || this.sheet || this.selecting || this.stack.length || this.screen !== 'home') {
      this.#handleBack();
      return true;
    }
    if (Date.now() - this.#exitArmed < 2000) return false;
    this.#exitArmed = Date.now();
    this.say('Press back again to close');
    return true;
  }

  nav(screen: Screen, extra: NavExtra = {}) {
    this.stack = [...this.stack, { screen: this.screen, cur: this.cur, coll: this.coll, tab: this.projectTab }];
    this.#seqStack.push(this.seq);
    if (extra.seq) this.seq = extra.seq;
    this.screen = screen;
    if (extra.cur !== undefined) this.cur = extra.cur;
    if (extra.coll !== undefined) this.coll = extra.coll;
    if (screen === 'collection') this.projectTab = extra.tab ?? 'assets';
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
    this.assetPick = null;
    this.playing = '';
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

  openAssetPick(p: AssetPick) {
    this.assetPick = p;
    this.#push();
  }

  playFilm(id: string) {
    this.playing = id;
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

  /** Collection id → name (plain map: lookups without walking the reactive list). */
  collNames = $derived(new Map(this.colls.map((c) => [c.id, c.name])));

  /** Collection id → its visible items (library order). One pass for all collections. */
  members = $derived.by(() => {
    const lite = this.lite;
    return this.scan(() => {
      const m = new Map<string, Item[]>();
      for (const l of lite) for (const c of l.ref.colls) (m.get(c) ?? m.set(c, []).get(c)!).push(l.ref);
      return m;
    }, 'coll');
  });

  collItems(id: string): Item[] {
    return this.members.get(id) ?? [];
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

  // ================= projects: assets → scenes → film (clips back to back) =================
  #fid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  filmById(id: string): Project | undefined {
    return this.colls.find((f) => f.id === id);
  }

  /**
   * New scene from a pool asset: an image becomes the start frame (prompt prefilled from it),
   * a video is used as the clip directly.
   */
  addScene(filmId: string, assetId?: string, at?: number): Scene | undefined {
    const f = this.filmById(filmId);
    if (!f) return;
    const it = assetId ? this.byId.get(assetId) : undefined;
    const sc: Scene = { id: 's' + this.#fid(), prompt: '', start: it?.id };
    if (it) {
      sc.prompt = it.kind === 'video' ? this.promptOf(it).text : '';
      if (it.kind === 'video') sc.video = it.id;
      if (!it.colls.includes(f.id)) it.colls = [...it.colls, f.id];
    }
    const list = [...(f.scenes ?? [])];
    list.splice(at ?? list.length, 0, sc);
    f.scenes = list;
    return sc;
  }

  updateScene(filmId: string, sceneId: string, patch: Partial<Scene>) {
    const f = this.filmById(filmId);
    const sc = f?.scenes?.find((s) => s.id === sceneId);
    if (!f || !sc) return;
    Object.assign(sc, patch);
    // a clip / start frame picked from elsewhere becomes part of the project
    for (const id of [patch.start, patch.video]) {
      const it = id ? this.byId.get(id) : undefined;
      if (it && !it.colls.includes(f.id)) it.colls = [...it.colls, f.id];
    }
  }

  moveScene(filmId: string, sceneId: string, by: number) {
    const f = this.filmById(filmId);
    if (!f?.scenes) return;
    const i = f.scenes.findIndex((s) => s.id === sceneId), j = i + by;
    if (i < 0 || j < 0 || j >= f.scenes.length) return;
    const list = [...f.scenes];
    [list[i], list[j]] = [list[j], list[i]];
    f.scenes = list;
  }

  removeScene(filmId: string, sceneId: string) {
    const f = this.filmById(filmId);
    if (f?.scenes) f.scenes = f.scenes.filter((s) => s.id !== sceneId);
  }

  /**
   * Videos made from a scene's start frame (inputAssets / parent), newest first: the
   * candidates after generating the scene in Grok and syncing.
   */
  sceneCandidates(sc: Scene): Item[] {
    if (!sc.start) return [];
    const start = this.byId.get(sc.start);
    if (!start || start.kind === 'video') return [];
    return (this.usedBy.get(sc.start) ?? []).filter((x) => x.kind === 'video').slice().reverse();
  }

  /** Scenes that have a clip, in order: what the player / export use. */
  filmClips(f: Project): Item[] {
    const out: Item[] = [];
    for (const s of f.scenes ?? []) {
      const v = s.video ? this.byId.get(s.video) : undefined;
      if (v && v.kind === 'video') out.push(v);
    }
    return out;
  }

  deleteCollection(id: string) {
    this.deleteCollections([id]);
  }

  deleteCollections(ids: string[]) {
    const drop = new Set(ids);
    // Deleted on purpose: auto-grouping must not bring these conversations back.
    const skip = this.colls.filter((c) => drop.has(c.id)).flatMap((c) => c.convs ?? []);
    if (skip.length) this.settings.autoSkip = [...new Set([...(this.settings.autoSkip ?? []), ...skip])];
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
    this.#rememberRemoved(id, ids);
  }

  /** Items leave `from` and land in `to`. */
  moveItems(from: string, to: string, ids: string[]) {
    this.patch(ids, (i) => ({ colls: [...new Set([...i.colls.filter((c) => c !== from), to])] }));
    this.#rememberRemoved(from, ids);
  }

  #rememberRemoved(id: string, ids: string[]) {
    const c = this.colls.find((x) => x.id === id);
    if (c?.convs?.length) c.removed = [...new Set([...(c.removed ?? []), ...ids])];
  }

  /** Link a conversation to a collection (Group button in the conversation view). */
  linkConversation(id: string, conv: string) {
    const c = this.colls.find((x) => x.id === id);
    if (c && !(c.convs ?? []).includes(conv)) c.convs = [...(c.convs ?? []), conv];
    if (this.settings.autoSkip?.includes(conv)) this.settings.autoSkip = this.settings.autoSkip.filter((x) => x !== conv);
  }

  // ---------- auto-grouping of conversations ----------
  grouping = $state(false);
  setAutoGroup(on: boolean) {
    this.settings.autoGroupConv = on;
    if (!on || this.grouping) return;
    // Show that it's working before the (for thousands of conversations, noticeable) work runs.
    this.grouping = true;
    this.say('Grouping conversations…');
    setTimeout(() => {
      try {
        const r = this.autoGroupNow();
        this.say(r.created || r.added ? `Grouped ${r.created} conversation${r.created === 1 ? '' : 's'} · ${r.added} items` : 'No conversations with 2+ items to group yet');
      } finally {
        this.grouping = false;
      }
    }, 60);
  }

  #autoTimer: ReturnType<typeof setTimeout> | undefined;
  /** After an import / sync batch: group again a moment later (batches come in bursts). */
  #autoGroup(_fresh: string[] | null) {
    if (!this.settings.autoGroupConv) return;
    clearTimeout(this.#autoTimer);
    this.#autoTimer = setTimeout(() => {
      const r = this.autoGroupNow();
      if (r.created) this.say(`Auto-grouped ${r.created} new conversation${r.created === 1 ? '' : 's'}`);
    }, 1500);
  }

  /**
   * Every conversation with 2+ items gets a collection (named after it); items of a linked
   * conversation that aren't in its collection yet are added — except ones taken out by hand.
   */
  autoGroupNow(): { created: number; added: number } {
    const byConv = new Map<string, { ids: string[]; title: string; colls: string[][] }>();
    untrack(() => {
      for (const it of this.items) {
        if (!it.conv) continue;
        const g = byConv.get(it.conv) ?? byConv.set(it.conv, { ids: [], title: '', colls: [] }).get(it.conv)!;
        g.ids.push(it.id);
        g.colls.push([...it.colls]);
        if (!g.title) g.title = it.convTitle?.trim() || '';
        if (!g.title && it.prompt.trim()) g.title = it.prompt.trim().slice(0, 50);
      }
    });
    const skip = new Set(this.settings.autoSkip ?? []);
    const owner = new Map<string, string>();
    const removedIn = new Map<string, Set<string>>();
    for (const c of this.colls) {
      for (const v of c.convs ?? []) if (!owner.has(v)) owner.set(v, c.id);
      if (c.removed?.length) removedIn.set(c.id, new Set(c.removed));
    }
    const fresh: Collection[] = [];
    // item id → collections to add; applied in one pass at the end (a pass per collection
    // over ~14k items made this hang with thousands of conversations).
    const extra = new Map<string, string[]>();
    const base = Date.now();
    let n = 0, added = 0;
    for (const [conv, g] of byConv) {
      let id = owner.get(conv);
      if (!id) {
        if (g.ids.length < 2 || skip.has(conv)) continue;
        id = 'c' + (base + n++).toString(36) + Math.random().toString(36).slice(2, 6);
        owner.set(conv, id);
        fresh.push({ id, name: g.title || `Conversation ${conv.slice(0, 8)}`, convs: [conv] });
      }
      const removed = removedIn.get(id);
      for (let i = 0; i < g.ids.length; i++) {
        const x = g.ids[i];
        if (g.colls[i].includes(id) || removed?.has(x)) continue;
        (extra.get(x) ?? extra.set(x, []).get(x)!).push(id);
        added++;
      }
    }
    if (fresh.length) this.colls = [...this.colls, ...fresh];
    if (extra.size) {
      const byId = this.byId;
      for (const [x, cs] of extra) {
        const it = byId.get(x);
        if (it) it.colls = [...new Set([...it.colls, ...cs])];
      }
    }
    return { created: fresh.length, added };
  }

  /**
   * Merge `sources` into `target`: every item of a source ends up in the target
   * (no duplicates), notes are appended, the sources are removed.
   * Returns the number of items in the target afterwards.
   */
  mergeCollections(target: string, sources: string[]): number {
    const src = new Set(sources.filter((s) => s !== target));
    let count = 0;
    if (!src.size || !this.colls.some((c) => c.id === target)) return this.collItems(target).length;
    for (const it of this.items) {
      if (it.colls.some((c) => src.has(c))) it.colls = [...new Set([...it.colls.filter((c) => !src.has(c)), target])];
      if (it.colls.includes(target)) count++;
    }
    const t = this.colls.find((c) => c.id === target)!;
    const srcColls = this.colls.filter((c) => src.has(c.id));
    const convs = [...new Set([...(t.convs ?? []), ...srcColls.flatMap((c) => c.convs ?? [])])];
    if (convs.length) t.convs = convs;
    const removed = [...new Set([...(t.removed ?? []), ...srcColls.flatMap((c) => c.removed ?? [])])];
    if (removed.length) t.removed = removed;
    const scenes = [...(t.scenes ?? []), ...srcColls.flatMap((c) => c.scenes ?? [])];
    if (scenes.length) t.scenes = scenes;
    const notes = [t.note, ...this.colls.filter((c) => src.has(c.id)).map((c) => (c.note ? `${c.name}: ${c.note}` : ''))].filter(Boolean);
    if (notes.length) t.note = notes.join('\n\n');
    this.colls = this.colls.filter((c) => !src.has(c.id));
    return count;
  }

  // ================= review: keep the takes you want, reject the rest =================
  setPick(ids: string[], pick: 'keep' | 'reject' | undefined) {
    const set = new Set(ids);
    for (const it of this.items) if (set.has(it.id) && it.pick !== pick) it.pick = pick;
  }

  /**
   * Requests (responseId) with 2+ results of which at least one isn't decided yet, newest
   * first: what the review screen walks through.
   */
  reviewQueue = $derived.by(() => {
    const groups = this.byResponse;
    return this.scan(() => {
      const out: { id: string; items: Item[]; at: number }[] = [];
      for (const [id, list] of groups) {
        if (list.length < 2 || !list.some((i) => !i.pick)) continue;
        let at = 0;
        for (const i of list) at = Math.max(at, i.createdAt);
        out.push({ id, items: sortByTime(list, false), at });
      }
      return out.sort((a, b) => b.at - a.at);
    }, 'struct', 'pick');
  });
  /** Rejected items (hidden in the library unless asked for). */
  rejectedCount = $derived.by(() => {
    const lite = this.lite;
    return this.scan(() => lite.reduce((n, l) => n + (l.ref.pick === 'reject' ? 1 : 0), 0), 'pick');
  });

  /** Home: the chains that grew last (kept between visits; rebuilt when items change). */
  recentChains = $derived.by(() => {
    const lite = this.lite as Item[];
    return this.scan(() => byChains(lite, lite, 'recent').slice(0, 4));
  });

  // ================= archive: what Grok no longer has =================
  /**
   * After a complete asset listing: everything in it is marked as listed; items that were
   * listed before but aren't anymore were deleted on Grok (kept here, marked `gone`).
   * Items never seen in a listing (e.g. only from an old export) stay unknown.
   */
  markListing(ids: Set<string>): number {
    let gone = 0;
    const now = Date.now();
    for (const it of this.items) {
      if (ids.has(it.id)) {
        if (!it.listed) it.listed = true;
        if (it.gone) delete it.gone;
      } else if (it.listed && !it.gone) {
        it.gone = now;
        gone++;
      }
    }
    return gone;
  }
  goneItems = $derived.by(() => {
    const lite = this.lite;
    return this.scan(() => lite.filter((l) => l.gone).map((l) => l.ref));
  });

  addRecent(q: string) {
    const v = q.trim();
    if (!v) return;
    this.recents = [v, ...this.recents.filter((r) => r !== v)].slice(0, 8);
  }

  // ================= import =================
  /** Merge parsed assets into the library (import and live sync). */
  /**
   * Merge parsed assets into the library in place: only changed fields of affected items are
   * written and new items are added, so a sync batch doesn't rebuild (and re-save) all ~14k.
   */
  mergeParsed(parsed: ParsedAsset[], source: string, record = true) {
    let added = 0, updated = 0;
    if (this.demo) {
      this.colls = [];
      this.demo = false;
      const r = mergeIntoLibrary([], parsed);
      this.items = r.items;
      added = r.added;
    } else {
      const byId = new Map<string, Item>();
      for (const it of this.items) byId.set(it.id, it);
      const affected = [...new Set(parsed.map((p) => p.id))].map((id) => byId.get(id)).filter((x): x is Item => !!x);
      const r = mergeIntoLibrary($state.snapshot(affected) as Item[], parsed, new Set(byId.keys()));
      added = r.added;
      updated = r.updated;
      const fresh: Item[] = [];
      for (const m of r.items) {
        const live = byId.get(m.id);
        if (!live) {
          fresh.push(m);
          continue;
        }
        const target = live as unknown as Record<string, unknown>;
        for (const [k, v] of Object.entries(m)) {
          const cur = target[k];
          if (cur === v) continue;
          if (v !== null && typeof v === 'object' && JSON.stringify(v) === JSON.stringify($state.snapshot(cur))) continue;
          target[k] = v;
        }
      }
      if (fresh.length) this.items = sortByTime([...this.items, ...fresh], true);
      this.#autoGroup(fresh.length ? fresh.map((i) => i.id) : null);
    }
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
