<script lang="ts">
  import { app, type Lite } from '../app.svelte';
  import Chip from '../components/Chip.svelte';
  import Icon from '../components/Icon.svelte';
  import IconButton from '../components/IconButton.svelte';
  import Media from '../components/Media.svelte';
  import TileGrid from '../components/TileGrid.svelte';
  import { num } from '../format';
  import { onMount, tick, untrack } from 'svelte';
  import type { Item } from '../types';
  import { buildGroups, sourceOf, VIEWS, type View } from '../views';

  // ---- filters: favorites / not in a collection → source (generated / uploads) → image / video ----
  const hideCollected = $derived(!!app.settings.hideCollected);
  // Item fields are read inside app.scan(): one dependency instead of ~14k per field.
  // Filtering and grouping run on app.lite (plain copies); i.ref is the live item.
  const base = $derived.by(() => {
    const vis = app.lite, fav = app.favOnly, hc = hideCollected;
    return fav || hc ? app.scan(() => vis.filter((i) => (!fav || i.ref.fav) && (!hc || !i.ref.colls.length)), ...(fav ? (['fav'] as const) : []), ...(hc ? (['coll'] as const) : [])) : vis;
  });
  const bySource = $derived.by(() => {
    const src = app.source, b = base;
    return src === 'all' ? b : b.filter((i) => sourceOf(i) === src);
  });
  const filtered = $derived.by(() => {
    const k = app.kind, b = bySource;
    return k === 'all' ? b : b.filter((i) => i.kind === k);
  });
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

  // ---- view ----
  const view = $derived<View>(app.settings.view ?? 'date');
  const newest = $derived(app.settings.newestFirst ?? true);
  const allGroups = $derived(buildGroups(filtered, view, newest, app.lite));
  const hasConv = $derived(filtered.some((i) => i.conv));
  const inChains = $derived(allGroups.reduce((s, g) => s + (view === 'chain' ? g.items.length : 0), 0));

  // Render progressively so large libraries stay smooth on a phone.
  // Rendered in steps: a phone shows ~15 tiles at a time, more only costs taps.
  const STEP = 60;
  // Coming back to the library (e.g. from another tab) restores where you were.
  const filterKey = $derived([view, newest, app.source, app.kind, app.favOnly, hideCollected].join('|'));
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
  const groups = $derived.by(() => {
    const out: { key: string; title: string; sub: string; items: Item[]; total: number }[] = [];
    let shown = 0;
    for (const g of allGroups) {
      if (shown >= limit) break;
      const take = (g.items.slice(0, Math.max(0, limit - shown)) as Lite[]).map((l) => l.ref);
      shown += take.length;
      out.push({ key: g.key, title: g.title, sub: g.sub, items: take, total: g.items.length });
    }
    return out;
  });
  // ---- a whole group (conversation, session, chain, day) → collection ----
  const groupById = $derived(new Map(allGroups.map((g) => [g.key, g])));
  const VIEW_NOUN: Record<View, string> = { date: 'day', session: 'session', conversation: 'conversation', chain: 'chain' };

  /** Collections that already hold every item of the rendered groups. */
  const groupColls = $derived.by(() => {
    const keys = groups.map((g) => g.key), by = groupById;
    return app.scan(() => {
      const m = new Map<string, string[]>();
      for (const k of keys) {
        const items = by.get(k)?.items as Lite[] | undefined;
        if (!items?.length) continue;
        let common = new Set(items[0].ref.colls);
        for (let i = 1; i < items.length && common.size; i++) {
          const c = items[i].ref.colls;
          common = new Set([...common].filter((x) => c.includes(x)));
        }
        const names = app.colls.filter((c) => common.has(c.id)).map((c) => c.name);
        if (names.length) m.set(k, names);
      }
      return m;
    }, 'coll');
  });

  function groupTo(key: string) {
    const g = groupById.get(key);
    if (!g) return;
    const ids = g.items.map((i) => i.id);
    const noun = VIEW_NOUN[view];
    const name = g.title.length > 60 ? g.title.slice(0, 57) + '…' : g.title;
    app.openPicker({
      title: `Add this ${noun} (${ids.length}) to`,
      exclude: [],
      allowNew: true,
      newName: name,
      run: (id) => {
        app.addToCollection(id, ids);
        app.back();
        app.say(`Added ${num(ids.length)} to “${app.colls.find((c) => c.id === id)?.name}”`);
      }
    });
  }

  const shownTotal = $derived(allGroups.reduce((s, g) => s + g.items.length, 0));

  // Swipe order in the detail view follows the current view.
  const order = $derived(allGroups.flatMap((g) => g.items.map((i) => i.id)));
  const seq = () => order;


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

  function setView(v: View) {
    app.settings.view = v;
  }
</script>

<div class="flex min-h-0 flex-1 flex-col">
  {#if !app.selecting}
    <div class="flex items-start justify-between pt-3 pr-2 pb-2 pl-5">
      <div class="flex min-w-0 flex-col gap-0.5">
        <h1 class="m-0 text-[30px] font-semibold tracking-[-0.02em]">Library</h1>
        <div class="truncate text-[13px] text-on-variant">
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
        <span class="text-xl font-medium">{app.selected.length} selected</span>
        {#if addTo}<span class="truncate text-xs text-on-variant">Adding to “{addTo.name}”</span>{/if}
      </div>
      <button type="button" onclick={selectAll} class="state-layer h-10 rounded-[20px] border-0 bg-transparent px-3.5 text-sm font-medium text-primary">
        Select all
      </button>
      {#if addTo}
        <button type="button" onclick={addSelected} class="h-10 rounded-[20px] border-0 bg-primary px-4 text-sm font-semibold text-on-primary">Add</button>
      {/if}
    </div>
  {/if}

  <!-- view switcher -->
  <div class="flex-none px-4 pb-2.5">
    <div class="flex overflow-hidden rounded-[20px] border border-outline" role="tablist" aria-label="View">
      {#each VIEWS as [v, l], n (v)}
        <button
          type="button"
          role="tab"
          aria-selected={view === v}
          onclick={() => setView(v)}
          class="flex h-10 min-w-0 flex-1 items-center justify-center gap-1 border-0 px-1 text-[13px] font-medium"
          style:border-left={n ? '1px solid var(--color-outline)' : undefined}
          style:background={view === v ? 'var(--color-secondary-container)' : 'transparent'}
          style:color={view === v ? 'var(--color-on-secondary-container)' : 'var(--color-on-variant)'}
        >
          {#if view === v}<Icon name="check" size={16} />{/if}
          <span class="truncate">{l}</span>
        </button>
      {/each}
    </div>
  </div>

  {#if showSize}
    <div class="flex flex-none items-center gap-3 px-4 pb-3">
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
      <div class="flex overflow-hidden rounded-[16px] border border-outline">
        {#each [['masonry', 'Aspect'], ['grid', 'Square']] as [v, l], n (v)}
          <button
            type="button"
            onclick={() => (app.settings.layout = v as 'masonry' | 'grid')}
            class="h-8 border-0 px-3 text-xs font-medium"
            style:border-left={n ? '1px solid var(--color-outline)' : undefined}
            style:background={app.settings.layout === v ? 'var(--color-secondary-container)' : 'transparent'}
            style:color={app.settings.layout === v ? 'var(--color-on-secondary-container)' : 'var(--color-on-variant)'}
          >{l}</button>
        {/each}
      </div>
    </div>
  {/if}

  <!-- filters: not in a collection, source, image / video -->
  <div class="flex flex-none items-center gap-2 overflow-x-auto px-4 pb-3">
    <Chip
      label="Not in a collection · {num(app.visible.length - collected)}"
      on={hideCollected}
      onclick={() => (app.settings.hideCollected = !hideCollected)}
    />
    <span class="mx-1 h-6 w-px flex-none bg-outline-variant"></span>
    <Chip label="All · {num(sourceCounts.all)}" on={app.source === 'all'} onclick={() => (app.source = 'all')} />
    <Chip label="Generated · {num(sourceCounts.generated)}" on={app.source === 'generated'} onclick={() => (app.source = app.source === 'generated' ? 'all' : 'generated')} />
    <Chip label="Uploads · {num(sourceCounts.upload)}" on={app.source === 'upload'} onclick={() => (app.source = app.source === 'upload' ? 'all' : 'upload')} />
    <span class="mx-1 h-6 w-px flex-none bg-outline-variant"></span>
    <Chip label="Images · {num(kinds.image)}" on={app.kind === 'image'} onclick={() => (app.kind = app.kind === 'image' ? 'all' : 'image')} />
    <Chip label="Videos · {num(kinds.video)}" on={app.kind === 'video'} onclick={() => (app.kind = app.kind === 'video' ? 'all' : 'video')} />
  </div>

  <div bind:this={scroller} onscroll={onScroll} onwheel={onWheel} class="min-h-0 flex-1 overflow-y-auto px-3 pb-[calc(120px+env(safe-area-inset-bottom))] lg:pb-12">
    {#if app.items.length === 0}
      <div class="flex flex-col items-center gap-3 px-8 py-16 text-center">
        <span class="text-outline-variant"><Icon name="photo_library" size={48} /></span>
        <span class="text-base font-medium">Your library is empty</span>
        <span class="text-sm text-outline">Import your Grok Imagine export or use live sync to browse and organize your creations.</span>
        <div class="mt-2 flex gap-2">
          <button type="button" onclick={() => app.tab('sync')} class="h-10 rounded-[20px] border-0 bg-primary px-5 text-sm font-semibold text-on-primary">Import</button>
          <button type="button" onclick={() => app.loadDemo()} class="h-10 rounded-[20px] border border-outline bg-transparent px-5 text-sm font-semibold text-primary">Load demo</button>
        </div>
      </div>
    {:else}
      {#if (view === 'conversation' && !hasConv && filtered.length) || (view === 'chain' && !allGroups.length && filtered.length)}
        <div class="mx-1 mb-5 flex gap-3 rounded-3xl bg-surface-1 p-4 text-[13px] leading-normal text-on-variant">
          <span class="flex-none text-primary"><Icon name="info" size={20} /></span>
          <span>
            {view === 'conversation' ? 'No conversation ids yet.' : 'No generation chains yet.'}
            These come from Grok's asset data ({view === 'conversation' ? 'sourceConversationId' : 'inputAssets / rootAssetId'}), which the official data export doesn't include.
            Run <b class="text-on-surface">Live sync</b> in the Import tab to fetch them.
          </span>
        </div>
      {/if}
      {#if view === 'chain' && allGroups.length}
        <div class="px-1 pb-3 text-[13px] text-outline">{num(allGroups.length)} chain{allGroups.length === 1 ? '' : 's'} · {num(inChains)} items · left to right in the order they were made</div>
      {/if}

      {#each groups as grp (grp.key)}
        <section class="flex flex-col gap-2.5 pb-6">
          <div class="flex items-start gap-1 pl-1">
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="line-clamp-2 text-base font-semibold">{grp.title}</span>
              <span class="text-[13px] text-outline">{grp.sub}</span>
              {#if groupColls.get(grp.key)}
                <span class="flex items-center gap-1 text-[12px] font-medium text-primary">
                  <Icon name="folder" size={14} />
                  <span class="truncate">In {groupColls.get(grp.key)!.join(', ')}</span>
                </span>
              {/if}
            </div>
            {#if !app.selecting && grp.key !== 'c:none'}
              <button
                type="button"
                onclick={() => groupTo(grp.key)}
                class="flex h-9 flex-none items-center gap-1.5 rounded-[18px] border border-outline-variant bg-transparent pr-3.5 pl-2.5 text-[13px] font-medium text-on-surface"
                aria-label="Add this {VIEW_NOUN[view]} to a collection"
              >
                <Icon name="library_add" size={18} /><span>Group</span>
              </button>
            {/if}
          </div>
          {#if view === 'chain'}
            <!-- A chain reads left to right: input → result → result … -->
            <div class="-mx-3 flex items-center gap-1 overflow-x-auto px-3 pb-1">
              {#each grp.items as c, n (c.id)}
                {#if n > 0}<span class="flex-none text-outline"><Icon name="arrow_forward" size={18} /></span>{/if}
                <button
                  type="button"
                  onclick={() => app.nav('detail', { cur: c.id, seq: order })}
                  class="relative flex-none overflow-hidden rounded-[14px] border-0 bg-surface-2 p-0"
                  style:height="{tileSize}px"
                  style:width="{Math.round(tileSize * (app.settings.layout === 'grid' ? 1 : Math.min(Math.max(c.w / c.h, 0.5), 2)))}px"
                  aria-label="Step {n + 1}: {c.prompt || c.kind}"
                >
                  <Media item={c} radius={14} />
                  <span class="absolute top-1.5 left-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-[11px] bg-primary px-1.5 text-[11px] font-bold text-on-primary">{n + 1}</span>
                  {#if c.kind === 'video'}<span class="absolute top-1.5 right-1.5 text-white"><Icon name="play_circle" size={18} fill /></span>{/if}
                  {#if sourceOf(c) === 'upload'}
                    <span class="absolute bottom-1.5 left-1.5 rounded-md bg-[rgba(20,18,24,0.72)] px-1.5 py-0.5 text-[10px] font-semibold text-white">UPLOAD</span>
                  {/if}
                </button>
              {/each}
            </div>
          {:else}
            <TileGrid items={grp.items} selectable {seq} />
          {/if}
          {#if grp.items.length < grp.total}
            <div class="px-1 text-[13px] text-outline">… {num(grp.total - grp.items.length)} more below</div>
          {/if}
        </section>
      {:else}
        {#if !(view === 'chain' && filtered.length)}
          <div class="flex flex-col items-center gap-2 px-8 py-16 text-center">
            <span class="text-outline-variant"><Icon name="search_off" size={40} /></span>
            <span class="text-base font-medium">Nothing here</span>
            <span class="text-sm text-outline">No items match these filters.</span>
          </div>
        {/if}
      {/each}
      <div bind:this={sentinel} class="h-px"></div>
    {/if}
  </div>
</div>
