<script lang="ts">
  import { app, type Lite } from '../app.svelte';
  import Chip from '../components/Chip.svelte';
  import CopyPrompt from '../components/CopyPrompt.svelte';
  import Icon from '../components/Icon.svelte';
  import IconButton from '../components/IconButton.svelte';
  import StackTile from '../components/StackTile.svelte';
  import Tile from '../components/Tile.svelte';
  import TileGrid from '../components/TileGrid.svelte';
  import { num } from '../format';
  import { onMount, tick, untrack } from 'svelte';
  import type { Item } from '../types';
  import { sortByTime, sourceOf } from '../views';
  import { isUnknownType, promptType, typeChip, typeCounts } from '../search';
  import { byChains, byDate, byDateConversation, byVideos, LIB_VIEWS, toLibView, type ChainSort, type LibView, type Section } from '../libraryViews';
  import ChainRow from '../components/ChainRow.svelte';

  // ---- filters: favorites / not in a collection → source (generated / uploads) → image / video ----
  const hideCollected = $derived(!!app.settings.hideCollected);
  // Item fields are read inside app.scan(): one dependency instead of ~14k per field.
  // Filtering and grouping run on app.lite (plain copies); i.ref is the live item.
  // Rejected items (review) are hidden; the "Rejected" filter shows only them.
  const showRej = $derived(!!app.settings.showRejected);
  // The library stays mounted while other tabs are shown; it doesn't regroup in the
  // background (e.g. for every decision on the review screen), only once it's shown again.
  let lastBase: Lite[] = [];
  let lastKey: unknown[] = [];
  const base = $derived.by(() => {
    if (app.baseScreen !== 'library') return untrack(() => lastBase);
    const vis = app.lite, fav = app.favOnly, hc = hideCollected, rej = showRej, anyRej = app.rejectedCount > 0;
    if (!fav && !hc && !rej && !anyRej) return (lastBase = vis);
    // Same inputs as last time (e.g. just coming back to the tab): keep the same list.
    const key = [vis, fav, hc, rej, app.rev.pick, fav ? app.rev.fav : 0, hc ? app.rev.coll : 0];
    if (key.length === lastKey.length && key.every((k, i) => k === lastKey[i])) return untrack(() => lastBase);
    lastKey = key;
    return (lastBase = app.scan(
      () => vis.filter((i) => (rej ? i.ref.pick === 'reject' : i.ref.pick !== 'reject') && (!fav || i.ref.fav) && (!hc || !i.ref.colls.length)),
      'pick',
      ...(fav ? (['fav'] as const) : []),
      ...(hc ? (['coll'] as const) : [])
    ));
  });
  const bySource = $derived.by(() => {
    const src = app.source, b = base;
    return src === 'all' ? b : b.filter((i) => sourceOf(i) === src);
  });
  const byKind = $derived.by(() => {
    const k = app.kind, b = bySource;
    return k === 'all' ? b : b.filter((i) => i.kind === k);
  });
  // Prompt type (text-to-image, image edit, text-to-video, image-to-video …): applies to every view.
  const typeSel = $derived(app.settings.typeFilter ?? []);
  const types = $derived(typeCounts(byKind, (l) => l.ref));
  const filtered = $derived.by(() => {
    const sel = typeSel, b = byKind;
    return sel.length ? b.filter((l) => sel.includes(promptType(l.ref))) : b;
  });
  function toggleType(t: string) {
    app.settings.typeFilter = typeSel.includes(t) ? typeSel.filter((x) => x !== t) : [...typeSel, t];
  }
  const collected = $derived.by(() => {
    const vis = app.visible;
    return app.scan(() => vis.reduce((n, i) => n + (i.colls.length ? 1 : 0), 0), 'coll');
  });

  const sourceCounts = $derived.by(() => {
    const b = base;
    let up = 0;
    for (const i of b) if (sourceOf(i) === 'upload') up++;
    return { all: b.length, generated: b.length - up, upload: up };
  });
  const kinds = $derived.by(() => {
    const b = bySource;
    let v = 0;
    for (const i of b) if (i.kind === 'video') v++;
    return { image: b.length - v, video: v };
  });

  const totals = $derived.by(() => {
    const vis = app.lite;
    let v = 0, up = 0;
    for (const i of vis) {
      if (i.kind === 'video') v++;
      if (sourceOf(i) === 'upload') up++;
    }
    return { all: vis.length, videos: v, images: vis.length - v, uploads: up };
  });

  // ---- view: every view is a list of sections (see libraryViews.ts) ----
  const view = $derived<LibView>(toLibView(app.settings.view));
  const newest = $derived(app.settings.newestFirst ?? true);
  const chainSort = $derived<ChainSort>(app.settings.chainSort ?? 'recent');
  const sections = $derived.by<Section[]>(() => {
    const f = filtered as Item[], ctx = app.lite as Item[];
    if (view === 'dateConv') return byDateConversation(f, newest);
    if (view === 'chains') return byChains(f, ctx, chainSort);
    if (view === 'videos') return byVideos(f, ctx, newest);
    if (view === 'grouped') return [];
    return byDate(f, newest);
  });
  const hasConv = $derived(filtered.some((i) => i.conv));
  const summary = $derived.by(() => {
    if (view === 'date') return `${num(sections.length)} day${sections.length === 1 ? '' : 's'} · ${num(filtered.length)} items`;
    if (view === 'dateConv') {
      const c = sections.filter((s) => s.conv).length, d = sections.filter((s) => s.level === 1).length;
      return `${num(c)} conversation${c === 1 ? '' : 's'} on ${num(d)} day${d === 1 ? '' : 's'}`;
    }
    if (view === 'chains') return `${num(sections.length)} chain${sections.length === 1 ? '' : 's'} · ${num(sections.reduce((a, s) => a + s.items.length, 0))} items`;
    if (view === 'videos') {
      const w = sections.filter((s) => s.items.length > 1).length;
      return `${num(sections.length)} video${sections.length === 1 ? '' : 's'} · ${num(w)} with a chain`;
    }
    return '';
  });

  // Render progressively so large libraries stay smooth on a phone.
  const STEP = 60;
  // Coming back to the library (e.g. from another tab) restores where you were.
  const filterKey = $derived([view, newest, chainSort, app.source, app.kind, app.favOnly, hideCollected, showRej, typeSel.join(',')].join('|'));
  const restore = untrack(() => (app.libScroll.key === filterKey && app.libScroll.limit > 0 ? { ...app.libScroll } : null));
  let limit = $state(restore?.limit ?? STEP);
  let scroller = $state<HTMLDivElement>();
  let firstRun = true;
  $effect(() => {
    void filterKey;
    if (firstRun) {
      firstRun = false;
      return;
    }
    limit = STEP;
    scroller?.scrollTo({ top: 0 });
  });
  onMount(async () => {
    if (!restore) return;
    await tick();
    if (scroller) scroller.scrollTop = restore.top;
  });
  function onScroll() {
    if (scroller) app.libScroll = { top: scroller.scrollTop, limit, key: filterKey };
  }

  // ---- "Add items" from a collection ----
  const addTo = $derived(app.addTarget ? app.colls.find((c) => c.id === app.addTarget) : undefined);
  function addSelected() {
    if (!addTo) return;
    if (!app.selected.length) return app.say('Select items first');
    const n = app.selected.length;
    app.addToCollection(addTo.id, [...app.selected]);
    const name = addTo.name;
    app.back(2); // close selection and go back to the collection
    app.say(`Added ${n} to “${name}”`);
  }

  // ---- tile size ----
  let showSize = $state(false);
  const tileSize = $derived(app.settings.tileSize ?? 160);
  function setSize(v: number) {
    app.settings.tileSize = Math.max(60, Math.min(480, Math.round(v)));
  }
  /** Ctrl/⌘ + mouse wheel resizes tiles on desktop. */
  function onWheel(e: WheelEvent) {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    setSize(tileSize * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }
  // Rendered in steps (a phone shows ~15 tiles at a time); items of a section are mapped to
  // the live items only for what is shown.
  const shown = $derived.by(() => {
    const out: (Section & { live: Item[] })[] = [];
    let count = 0;
    for (const sec of sections) {
      if (count >= limit) break;
      const take = sec.layout === 'grid' ? sec.items.slice(0, Math.max(0, limit - count)) : sec.items;
      count += Math.max(1, take.length);
      out.push({ ...sec, live: (take as Lite[]).map((l) => l.ref) });
    }
    return out;
  });
  const sectionByKey = $derived(new Map(sections.map((s) => [s.key, s])));
  const NOUN: Record<LibView, string> = { date: 'day', dateConv: 'conversation', chains: 'chain', videos: 'chain', grouped: 'group' };

  /** Collections that already hold every item of the shown sections. */
  const groupColls = $derived.by(() => {
    const list = shown.filter((s) => s.groupable && s.items.length), names = app.collNames;
    return app.scan(() => {
      const m = new Map<string, string[]>();
      for (const sec of list) {
        const items = sec.items as Lite[];
        let common = new Set(items[0].ref.colls);
        for (let i = 1; i < items.length && common.size; i++) {
          const c = items[i].ref.colls;
          common = new Set([...common].filter((x) => c.includes(x)));
        }
        const found = [...common].map((c) => names.get(c)).filter((x): x is string => !!x);
        if (found.length) m.set(sec.key, found);
      }
      return m;
    }, 'coll');
  });

  function groupTo(key: string) {
    const sec = sectionByKey.get(key);
    if (!sec) return;
    const ids = sec.items.map((i) => i.id);
    const name = sec.title.length > 60 ? sec.title.slice(0, 57) + '…' : sec.title;
    app.openPicker({
      title: `Add this ${NOUN[view]} (${ids.length}) to`,
      exclude: [],
      allowNew: true,
      newName: name,
      run: (id) => {
        app.addToCollection(id, ids);
        if (sec.conv) app.linkConversation(id, sec.conv);
        app.back();
        app.say(`Added ${num(ids.length)} to “${app.colls.find((c) => c.id === id)?.name}”`);
      }
    });
  }

  // ---- "Grouped" view: each collection as one stack, among the items that aren't in one ----
  type Entry =
    | { kind: 'stack'; key: string; id: string; name: string; cover: Item; count: number; videos: number; at: number; w: number; h: number }
    | { kind: 'item'; key: string; item: Item; at: number; w: number; h: number };
  const grouped = $derived.by(() => {
    if (view !== 'grouped') return { entries: [] as Entry[], stacks: 0, loose: 0, order: [] as string[] };
    const f = filtered, n = newest, colls = app.colls;
    return app.scan(() => {
      const known = new Map(colls.map((c, i) => [c.id, i]));
      const stacks = new Map<string, { list: Lite[]; videos: number }>();
      const loose: Lite[] = [];
      for (const l of f) {
        // Every collection counts all of its items; only items in none stay loose.
        let any = false;
        for (const c of l.ref.colls) {
          if (!known.has(c)) continue;
          any = true;
          const s = stacks.get(c) ?? stacks.set(c, { list: [], videos: 0 }).get(c)!;
          s.list.push(l);
          if (l.kind === 'video') s.videos++;
        }
        if (!any) loose.push(l);
      }
      const entries: Entry[] = [];
      for (const [id, s] of stacks) {
        const sorted = sortByTime(s.list, true) as Lite[];
        const cover = sorted[0];
        entries.push({
          kind: 'stack',
          key: 'g:' + id,
          id,
          name: colls[known.get(id)!].name,
          cover: cover.ref,
          count: s.list.length,
          videos: s.videos,
          at: n ? cover.createdAt : sorted[sorted.length - 1].createdAt,
          w: cover.w,
          h: cover.h
        });
      }
      for (const l of loose) entries.push({ kind: 'item', key: l.id, item: l.ref, at: l.createdAt, w: l.w, h: l.h });
      entries.sort((a, b) => (n ? b.at - a.at : a.at - b.at));
      return { entries, stacks: stacks.size, loose: loose.length, order: entries.filter((e) => e.kind === 'item').map((e) => e.key) };
    }, 'coll');
  });
  const gSize = $derived(Math.max(60, Math.min(480, app.settings.tileSize ?? 160)));
  const gRatio = (e: { w: number; h: number }) => (app.settings.layout === 'grid' ? 1 : Math.min(2, Math.max(0.5, e.w / e.h || 1)));
  const gSeq = () => grouped.order;

  const shownTotal = $derived(view === 'grouped' ? grouped.entries.length : sections.reduce((a, s) => a + Math.max(1, s.items.length), 0));

  // Swipe order in the detail view follows the current view (each item once).
  function seq(): string[] {
    const seen = new Set<string>();
    for (const s of sections) for (const i of s.items) seen.add(i.id);
    return [...seen];
  }


  let sentinel = $state<HTMLDivElement>();
  $effect(() => {
    if (!sentinel) return;
    const io = new IntersectionObserver(
      (e) => {
        if (!e[0].isIntersecting || limit >= shownTotal) return;
        limit += STEP;
        // Still in view after rendering more? Observe again so it fires once more.
        requestAnimationFrame(() => {
          if (!sentinel) return;
          io.unobserve(sentinel);
          io.observe(sentinel);
        });
      },
      { rootMargin: '800px' }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  });

  function selectAll() {
    app.selected = filtered.map((i) => i.id);
  }

  function setView(v: LibView) {
    app.settings.view = v;
  }
</script>

<div class="flex min-h-0 flex-1 flex-col">
  {#if !app.selecting}
    <div class="flex items-center justify-between pt-3 pr-1 pb-2 pl-4 lg:pt-[26px] lg:pr-5 lg:pl-7">
      <div class="flex min-w-0 flex-col gap-1">
        <h1 class="page-title">Library <span class="title-q">{num(totals.all)} items</span></h1>
        <div class="truncate text-[11.5px] text-dim tnum">
          {num(totals.all)} items · {num(totals.images)} images · {num(totals.videos)} videos{totals.uploads ? ` · ${num(totals.uploads)} uploads` : ''}
        </div>
      </div>
      <div class="flex flex-none">
        <IconButton
          icon="favorite"
          fill={app.favOnly}
          label={app.favOnly ? 'Show all' : 'Favorites only'}
          color={app.favOnly ? 'var(--color-fav)' : undefined}
          onclick={() => (app.favOnly = !app.favOnly)}
        />
        <IconButton
          icon="swap_vert"
          label={newest ? 'Newest first (tap for oldest first)' : 'Oldest first (tap for newest first)'}
          onclick={() => {
            app.settings.newestFirst = !newest;
            app.say(app.settings.newestFirst ? 'Newest first' : 'Oldest first');
          }}
        />
        <IconButton icon="photo_size_select_large" label="Tile size" color={showSize ? 'var(--color-primary)' : undefined} onclick={() => (showSize = !showSize)} />
        <IconButton icon="checklist" label="Select" onclick={() => app.startSelect()} />
      </div>
    </div>
  {:else}
    <div class="mb-1.5 flex min-h-16 items-center gap-1 bg-surface-2 py-2 pr-2 pl-1">
      <IconButton icon="close" label="Cancel selection" color="var(--color-on-surface)" onclick={() => app.back(addTo ? 2 : 1)} />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="text-[17px] font-semibold tracking-[-0.02em]">{app.selected.length} selected</span>
        {#if addTo}<span class="truncate text-xs text-on-variant">Adding to “{addTo.name}”</span>{/if}
      </div>
      <button type="button" onclick={selectAll} class="state-layer h-10 rounded-[20px] border-0 bg-transparent px-3.5 text-sm font-medium text-primary">
        Select all
      </button>
      {#if addTo}
        <button type="button" onclick={addSelected} class="h-10 rounded-[20px] border-0 bg-primary px-4 text-sm font-medium text-on-primary">Add</button>
      {/if}
    </div>
  {/if}

  <!-- view switcher -->
  <div class="no-scrollbar flex-none overflow-x-auto px-3 pb-2 lg:px-6">
    <div class="chip-fill flex w-max gap-1 rounded-full p-1" role="tablist" aria-label="View">
      {#each LIB_VIEWS as [v, l] (v)}
        <button
          type="button"
          role="tab"
          aria-selected={view === v}
          onclick={() => setView(v)}
          class="flex h-8 flex-none items-center justify-center rounded-full border-0 px-4 text-[12px] font-semibold whitespace-nowrap transition-colors duration-150"
          style:background={view === v ? 'var(--color-surface-4)' : 'transparent'}
          style:color={view === v ? 'var(--color-on-surface)' : 'var(--color-outline)'}
        >{l}</button>
      {/each}
    </div>
  </div>

  {#if showSize}
    <div class="flex flex-none items-center gap-3 px-4 pb-3 lg:px-7">
      <span class="text-on-variant"><Icon name="photo_size_select_small" size={18} /></span>
      <input
        type="range"
        min="60"
        max="480"
        step="10"
        value={tileSize}
        oninput={(e) => setSize(+(e.currentTarget as HTMLInputElement).value)}
        class="h-1 min-w-0 flex-1 accent-[var(--color-primary)]"
        aria-label="Tile size"
      />
      <span class="text-on-variant"><Icon name="photo_size_select_large" size={22} /></span>
      <span class="w-12 text-right font-mono text-xs text-outline">{tileSize}px</span>
      <div class="chip-fill flex gap-1 rounded-full p-[3px]">
        {#each [['masonry', 'Aspect'], ['grid', 'Square']] as [v, l], n (v)}
          <button
            type="button"
            onclick={() => (app.settings.layout = v as 'masonry' | 'grid')}
            class="h-7 rounded-full border-0 px-3 text-xs font-semibold"
            style:background={app.settings.layout === v ? 'var(--color-surface-4)' : 'transparent'}
            style:color={app.settings.layout === v ? 'var(--color-on-surface)' : 'var(--color-outline)'}
          >{l}</button>
        {/each}
      </div>
    </div>
  {/if}

  <!-- filters: not in a collection, source, image / video -->
  <div class="no-scrollbar flex flex-none items-center gap-1.5 overflow-x-auto px-3 pb-2 lg:px-6">
    <Chip label="Ungrouped · {num(app.visible.length - collected)}" on={hideCollected} onclick={() => (app.settings.hideCollected = !hideCollected)} />
    {#if sourceCounts.upload || app.source !== 'all'}
      <span class="mx-0.5 h-5 w-px flex-none bg-outline-variant"></span>
      <Chip label="Generated · {num(sourceCounts.generated)}" on={app.source === 'generated'} onclick={() => (app.source = app.source === 'generated' ? 'all' : 'generated')} />
      <Chip label="Uploads · {num(sourceCounts.upload)}" on={app.source === 'upload'} onclick={() => (app.source = app.source === 'upload' ? 'all' : 'upload')} />
    {/if}
    <span class="mx-0.5 h-5 w-px flex-none bg-outline-variant"></span>
    <Chip label="Images · {num(kinds.image)}" on={app.kind === 'image'} onclick={() => (app.kind = app.kind === 'image' ? 'all' : 'image')} />
    <Chip label="Videos · {num(kinds.video)}" on={app.kind === 'video'} onclick={() => (app.kind = app.kind === 'video' ? 'all' : 'video')} />
    {#if app.rejectedCount || showRej}
      <span class="mx-0.5 h-5 w-px flex-none bg-outline-variant"></span>
      <Chip label="Rejected · {num(app.rejectedCount)}" on={showRej} onclick={() => (app.settings.showRejected = !showRej)} />
    {/if}
  </div>
  {#if types.length > 1 || typeSel.length}
    <!-- prompt type -->
    <div class="no-scrollbar flex flex-none items-center gap-1.5 overflow-x-auto px-3 pb-2 lg:px-6" role="group" aria-label="Prompt type">
      {#each types as [t, n] (t)}
        <Chip label="{typeChip(t)} · {num(n)}" on={typeSel.includes(t)} onclick={() => toggleType(t)} />
      {/each}
      {#each typeSel.filter((t) => !types.some(([x]) => x === t)) as t (t)}
        <Chip label="{typeChip(t)} · 0" on={true} onclick={() => toggleType(t)} />
      {/each}
    </div>
    {#if typeSel.some(isUnknownType)}
      <div class="px-4 pb-2 text-[11.5px] leading-snug text-dim lg:px-7">
        The export doesn't say how these were made. Live sync fetches it –
        <button type="button" onclick={() => app.tab('sync')} class="border-0 bg-transparent p-0 text-[11.5px] font-semibold text-primary hover:text-link-hover">Import › Fetch details</button>
      </div>
    {/if}
  {/if}

  <div bind:this={scroller} onscroll={onScroll} onwheel={onWheel} class="min-h-0 flex-1 overflow-y-auto px-3 pb-[calc(120px+env(safe-area-inset-bottom))] lg:px-6 lg:pb-12">
    {#if app.items.length === 0}
      <div class="flex flex-col items-center gap-3 px-8 py-16 text-center">
        <span class="text-outline-variant"><Icon name="photo_library" size={48} /></span>
        <span class="text-[17px] font-semibold tracking-[-0.02em]">Your library is empty</span>
        <span class="text-sm text-outline">Import your Grok Imagine export or use live sync to browse and organize your creations.</span>
        <div class="mt-2 flex gap-2">
          <button type="button" onclick={() => app.tab('sync')} class="h-10 rounded-[20px] border-0 bg-primary px-5 text-sm font-medium text-on-primary">Import</button>
          <button type="button" onclick={() => app.loadDemo()} class="h-10 rounded-[20px] chip-fill px-5 text-sm font-medium text-primary">Load demo</button>
        </div>
      </div>
    {:else}
      {#if (view === 'dateConv' && !hasConv && filtered.length) || ((view === 'chains' || view === 'videos') && !sections.some((x) => x.items.length > 1) && filtered.length)}
        <div class="mx-1 mb-5 flex gap-3 panel p-4 text-[13px] leading-normal text-on-variant">
          <span class="flex-none text-on-surface"><Icon name="info" size={20} /></span>
          <span>
            {view === 'dateConv' ? 'No conversation ids yet.' : 'No generation chains yet.'}
            These come from Grok's asset data ({view === 'dateConv' ? 'sourceConversationId' : 'inputAssets / rootAssetId'}), which the official data export doesn't include.
            Run <b class="text-on-surface">Live sync</b> in the Import tab to fetch them.
          </span>
        </div>
      {/if}
      {#if view !== 'grouped' && sections.length}
        <div class="flex min-h-8 items-center gap-2 px-1 pb-3 text-[13px] text-outline">
          <span class="min-w-0 flex-1">{summary}</span>
          {#if view === 'dateConv'}
            <button
              type="button"
              onclick={() => app.setAutoGroup(!app.settings.autoGroupConv)}
              aria-pressed={!!app.settings.autoGroupConv}
              class="flex h-8 flex-none items-center gap-1.5 rounded-full border-0 px-3 text-[13px] font-medium"
              style:background={app.settings.autoGroupConv ? 'var(--color-secondary-container)' : 'var(--color-surface-2)'}
              style:color={app.settings.autoGroupConv ? 'var(--color-on-secondary-container)' : 'var(--color-on-variant)'}
            >
              <Icon name={app.grouping ? 'hourglass_empty' : app.settings.autoGroupConv ? 'check' : 'auto_awesome_motion'} size={16} />{app.grouping ? 'Grouping…' : 'Auto-group'}
            </button>
          {:else if view === 'chains'}
            <div class="flex flex-none gap-0.5 rounded-full bg-surface-2 p-[3px]" role="group" aria-label="Sort chains">
              {#each [['recent', 'Recent'], ['longest', 'Longest']] as [k, l] (k)}
                <button
                  type="button"
                  aria-pressed={chainSort === k}
                  onclick={() => (app.settings.chainSort = k as ChainSort)}
                  class="h-7 rounded-full border-0 px-3 text-[12px] font-medium"
                  style:background={chainSort === k ? 'var(--color-surface-4)' : 'transparent'}
                  style:color={chainSort === k ? 'var(--color-on-surface)' : 'var(--color-outline)'}
                >{l}</button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      {#if view === 'grouped'}
        <div class="px-1 pb-3 text-[13px] text-outline">
          {num(grouped.stacks)} project{grouped.stacks === 1 ? '' : 's'} · {num(grouped.loose)} ungrouped
        </div>
        {#if grouped.entries.length}
          <div class="flex flex-wrap" style:gap="{Math.max(2, Math.round(gSize / 40))}px" style:row-gap="{Math.max(6, Math.round(gSize / 16))}px">
            {#each grouped.entries.slice(0, limit) as e (e.key)}
              {@const r = gRatio(e)}
              <div class="relative min-w-0" style:flex="{r} 1 {Math.round(gSize * r)}px" style:height="{gSize}px" style:max-width="{Math.round(gSize * r * 2)}px">
                {#if e.kind === 'stack'}
                  <StackTile id={e.id} name={e.name} cover={e.cover} count={e.count} videos={e.videos} size={gSize} />
                {:else}
                  <Tile item={e.item} selectable size={gSize} seq={gSeq} />
                {/if}
              </div>
            {/each}
            <div class="h-0" style:flex="1000000 1 0px" aria-hidden="true"></div>
          </div>
        {:else}
          <div class="flex flex-col items-center gap-2 px-8 py-16 text-center">
            <span class="text-outline-variant"><Icon name="search_off" size={40} /></span>
            <span class="text-[17px] font-semibold tracking-[-0.02em]">Nothing here</span>
            <span class="text-sm text-outline">No items match these filters.</span>
          </div>
        {/if}
      {/if}
      {#each shown as sec (sec.key)}
        <section
          class="flex flex-col gap-2 [contain-intrinsic-size:auto_320px] [content-visibility:auto]"
          class:pb-6={sec.level === 1 && sec.layout !== 'none'}
          class:pb-1={sec.layout === 'none'}
          class:pt-1={sec.layout === 'none'}
          class:pb-5={sec.level === 2}
          class:ml-1={sec.level === 2}
          class:border-l-2={sec.level === 2}
          class:border-chip-border={sec.level === 2}
          class:pl-3={sec.level === 2}
        >
          <div class="flex items-start gap-2 pl-1">
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="line-clamp-2 font-semibold {sec.level === 1 ? 'text-[15px] leading-snug tracking-[-0.02em]' : 'text-[13.5px] leading-snug tracking-[-0.015em]'}">{sec.title}</span>
              <span class="text-[11.5px] text-dim">{sec.sub}</span>
              {#if groupColls.get(sec.key)}
                <span class="flex items-center gap-1 self-start rounded-full border border-badge-border bg-badge-bg px-2.5 py-0.5 text-[10.5px] font-semibold tracking-[0.06em] text-accent uppercase">
                  <Icon name="folder" size={13} />
                  <span class="truncate">In {groupColls.get(sec.key)!.join(', ')}</span>
                </span>
              {/if}
            </div>
            {#if !app.selecting}<CopyPrompt text={sec.prompt} size={32} />{/if}
            {#if !app.selecting && sec.groupable}
              <button
                type="button"
                onclick={() => groupTo(sec.key)}
                class="chip-fill flex h-8 flex-none items-center gap-1 rounded-full pr-3.5 pl-2.5 text-[12px] font-semibold text-on-surface hover:bg-chip-border"
                aria-label="Add this {NOUN[view]} to a project"
              >
                <Icon name="library_add" size={16} /><span>Group</span>
              </button>
            {/if}
          </div>
          {#if sec.layout === 'row'}
            <ChainRow items={sec.live} focus={sec.focus} size={tileSize} {seq} />
          {:else if sec.layout === 'grid'}
            <TileGrid items={sec.live} selectable {seq} />
            {#if sec.live.length < sec.items.length}
              <div class="px-1 text-[12px] text-outline">… {num(sec.items.length - sec.live.length)} more below</div>
            {/if}
          {/if}
        </section>
      {:else}
        {#if view !== 'grouped'}
          <div class="flex flex-col items-center gap-2 px-8 py-16 text-center">
            <span class="text-outline-variant"><Icon name="search_off" size={40} /></span>
            <span class="text-[17px] font-semibold tracking-[-0.02em]">Nothing here</span>
            <span class="text-sm text-outline">{view === 'videos' ? 'No generated videos match these filters.' : view === 'chains' ? 'No chains match these filters.' : 'No items match these filters.'}</span>
          </div>
        {/if}
      {/each}
      <div bind:this={sentinel} class="h-px"></div>
    {/if}
  </div>
</div>
