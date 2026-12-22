<script lang="ts">
  import { app } from '../app.svelte';
  import Chip from '../components/Chip.svelte';
  import CopyPrompt from '../components/CopyPrompt.svelte';
  import Icon from '../components/Icon.svelte';
  import Media from '../components/Media.svelte';
  import { dayLabel, num } from '../format';
  import { find, groupHits, isUnknownType, parseQuery, promptType, sortHits, toResult, typeChip, typeCounts, type Hit, type Seg } from '../search';
  import type { Scope, SearchSort } from '../types';

  const SCOPES: [Scope, string][] = [['all', 'All fields'], ['prompt', 'Prompt'], ['notes', 'Notes'], ['meta', 'Metadata']];
  const SUGGEST = ['mode:fun', 'kind:video', 'note:', 'ratio:9:16'];
  const SORTS: [SearchSort, string][] = [['newest', 'Newest'], ['oldest', 'Oldest']];

  // Debounce the query a little so typing stays smooth on large libraries.
  let dq = $state(app.q);
  $effect(() => {
    const v = app.q;
    const t = setTimeout(() => (dq = v), 180);
    return () => clearTimeout(t);
  });

  const pq = $derived(parseQuery(dq, app.scope));
  // Plain-string index (built once, kept until texts / collections change); matching is one quick pass.
  const all = $derived(pq.q ? find(app.searchIndex, pq) : []);
  // ---- filter by prompt type (text-to-image, image edit …) ----
  const types = $derived(typeCounts(all, (h) => h.e.item));
  const typeSel = $derived(app.settings.searchTypes ?? []);
  const found = $derived(typeSel.length ? all.filter((h) => typeSel.includes(promptType(h.e.item))) : all);
  function toggleType(t: string) {
    app.settings.searchTypes = typeSel.includes(t) ? typeSel.filter((x) => x !== t) : [...typeSel, t];
  }

  // ---- order and grouping ----
  const sort = $derived<SearchSort>(app.settings.searchSort === 'oldest' ? 'oldest' : 'newest');
  const grouped = $derived(!!app.settings.searchGroup);
  const hits = $derived(sortHits(found, sort));
  const groups = $derived(grouped ? groupHits(found, sort) : []);
  /** Detail view steps through results in the order shown. */
  const order = $derived(grouped ? groups.flatMap((g) => g.hits) : hits);
  let open_ = $state<string[]>([]); // expanded groups

  /** Rows: single results or prompt groups. */
  type Row = { kind: 'hit'; key: string; hit: Hit } | { kind: 'group'; key: string; g: (typeof groups)[number] };
  const rows = $derived<Row[]>(grouped ? groups.map((g) => ({ kind: 'group', key: 'g' + g.key, g })) : hits.map((h) => ({ kind: 'hit', key: h.e.item.id, hit: h })));

  // Rows render in steps; highlighting is computed only for those.
  const STEP = 60;
  let shown = $state(STEP);
  $effect(() => {
    void rows;
    shown = STEP;
  });
  const visible = $derived(rows.slice(0, shown));
  const results = $derived.by(() => {
    const m = new Map<string, ReturnType<typeof toResult>>();
    for (const r of visible) {
      if (r.kind === 'hit') m.set(r.key, toResult(r.hit, pq.q));
      else if (r.kind === 'group') m.set(r.key, toResult(r.g.hits[0], pq.q));
    }
    return m;
  });
  let sentinel = $state<HTMLDivElement>();
  $effect(() => {
    if (!sentinel) return;
    const io = new IntersectionObserver(
      (e) => {
        if (!e[0].isIntersecting || shown >= rows.length) return;
        shown += STEP;
        requestAnimationFrame(() => {
          if (!sentinel) return;
          io.unobserve(sentinel);
          io.observe(sentinel);
        });
      },
      { rootMargin: '500px' }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  });
  // Build the index while the screen is idle, before the first keystroke.
  $effect(() => {
    const id = setTimeout(() => void app.searchIndex, 50);
    return () => clearTimeout(id);
  });
  const recents = $derived(app.recents.length ? app.recents : SUGGEST);

  function setScope(k: Scope) {
    if (pq.field) app.q = pq.q;
    app.scope = k;
  }

  function open(id: string) {
    app.addRecent(app.q);
    app.nav('detail', { cur: id, seq: order.map((h) => h.e.item.id) });
  }
  function toggleGroup(k: string) {
    open_ = open_.includes(k) ? open_.filter((x) => x !== k) : [...open_, k];
  }
  const range = (a: number, b: number) => {
    const x = dayLabel(a), y = dayLabel(b);
    return x === y ? x : `${x} – ${y}`;
  };

  let input = $state<HTMLInputElement>();
</script>

{#snippet hl(list: Seg[])}{#each list as s, i (i)}{#if s.hit}<span class="rounded-[3px] bg-[rgba(217,119,87,0.3)] text-on-surface">{s.t}</span>{:else}<span>{s.t}</span>{/if}{/each}{/snippet}

<div class="flex min-h-0 flex-1 flex-col">
  <div class="flex flex-none flex-col gap-4 px-4 pt-3 pb-1 lg:px-7 lg:pt-[26px]">
    <h1 class="page-title">Search <span class="title-q">prompts, notes, seeds</span></h1>
    <form
      class="chip-fill flex h-12 items-center gap-1 rounded-full pr-1.5 pl-4 focus-within:border-primary lg:max-w-[720px]"
      onsubmit={(e) => {
        e.preventDefault();
        app.addRecent(app.q);
        input?.blur();
      }}
    >
      <span class="text-outline"><Icon name="search" size={20} /></span>
      <input
        bind:this={input}
        bind:value={app.q}
        type="search"
        enterkeyhint="search"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        placeholder="Search prompts, notes, seeds…"
        class="h-full min-w-0 flex-1 border-0 bg-transparent px-2 text-[15px] text-on-surface outline-none select-text placeholder:text-outline [&::-webkit-search-cancel-button]:hidden"
      />
      {#if app.q}
        <button
          type="button"
          aria-label="Clear"
          onclick={() => {
            app.q = '';
            input?.focus();
          }}
          class="state-layer flex h-11 w-11 items-center justify-center rounded-full border-0 bg-transparent text-on-variant"
        >
          <Icon name="close" size={22} />
        </button>
      {/if}
    </form>
  </div>

  <div class="no-scrollbar flex flex-none items-center gap-1.5 overflow-x-auto px-4 pt-3 pb-2 lg:px-7">
    {#each SCOPES as [k, l] (k)}
      <Chip label={l} on={pq.scope === k} onclick={() => setScope(k)} />
    {/each}
  </div>
  {#if pq.q}
    <div class="no-scrollbar flex flex-none items-center gap-2 overflow-x-auto px-4 pb-2 lg:px-7">
      <div class="chip-fill flex flex-none gap-1 rounded-full p-1" role="radiogroup" aria-label="Sort results">
        {#each SORTS as [k, l] (k)}
          <button
            type="button"
            role="radio"
            aria-checked={sort === k}
            onclick={() => (app.settings.searchSort = k)}
            class="h-7 rounded-full border-0 px-3.5 text-[12px] font-semibold whitespace-nowrap transition-colors duration-150"
            style:background={sort === k ? 'var(--color-surface-4)' : 'transparent'}
            style:color={sort === k ? 'var(--color-on-surface)' : 'var(--color-outline)'}
          >{l}</button>
        {/each}
      </div>
      <Chip label="Group by prompt" on={grouped} onclick={() => (app.settings.searchGroup = !grouped)} />
    </div>
    {#if types.length > 1 || typeSel.length}
      <div class="no-scrollbar flex flex-none items-center gap-1.5 overflow-x-auto px-4 pb-2 lg:px-7" role="group" aria-label="Prompt type">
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
  {/if}

  <div class="min-h-0 flex-1 overflow-y-auto pb-[calc(110px+env(safe-area-inset-bottom))] lg:pb-12">
    {#if pq.q}
      <div class="px-4 pt-2 pb-2 text-[11.5px] text-dim tnum lg:px-7">
        {num(hits.length)} result{hits.length === 1 ? '' : 's'}{grouped ? ` · ${num(groups.length)} prompt${groups.length === 1 ? '' : 's'}` : ''} for “{pq.q}”{pq.field ? ' in ' + pq.field : ''}
      </div>
      {#each visible as r (r.key)}
        {#if r.kind === 'hit'}
          {@const res = results.get(r.key)}
          {#if res}
            <div class="flex items-center border-b border-row-border pr-2 transition-colors hover:bg-surface-3 lg:pr-5">
            <button type="button" onclick={() => open(res.item.id)} class="flex min-w-0 flex-1 gap-3.5 border-0 bg-transparent py-3 pr-2 pl-4 text-left lg:pl-7">
              <div class="relative h-16 w-16 flex-none overflow-hidden rounded-[14px]">
                <Media item={res.item} radius={14} />
                {#if res.item.kind === 'video'}
                  <span class="absolute right-1 bottom-1 text-white"><Icon name="play_circle" size={16} fill /></span>
                {/if}
              </div>
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <div class="clamp-2 text-[13.5px] leading-[1.45] text-on-surface">{@render hl(res.segs)}</div>
                {#if res.noteSegs}
                  <div class="truncate text-[12px] leading-[1.4] text-on-variant"><span class="text-outline">Note: </span>{@render hl(res.noteSegs)}</div>
                {/if}
                <div class="flex min-w-0 items-center gap-2">
                  <span class="flex-none rounded-full border border-chip-border bg-surface-2 px-2 py-px text-[10.5px] font-semibold text-on-variant">{typeChip(promptType(res.item))}</span>
                  <span class="truncate text-[11.5px] text-dim">{@render hl(res.metaSegs)}</span>
                </div>
              </div>
            </button>
            <CopyPrompt text={app.promptOf(res.item).text} />
            </div>
          {/if}
        {:else}
          {@const res = results.get(r.key)}
          {@const g = r.g}
          {@const exp = open_.includes(g.key)}
          {#if res}
            <div class="flex flex-col gap-2.5 border-b border-row-border px-4 py-3.5 lg:px-7">
              <div class="flex items-start gap-1">
              <button type="button" onclick={() => toggleGroup(g.key)} aria-expanded={exp} class="flex min-w-0 flex-1 items-start gap-3 border-0 bg-transparent p-0 text-left">
                <div class="flex min-w-0 flex-1 flex-col gap-1">
                  <div class="text-[13.5px] leading-[1.45] text-on-surface {exp ? '' : 'clamp-2'}">{@render hl(res.segs)}</div>
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-dim tnum">
                    <span class="font-semibold text-on-variant">{num(g.hits.length)} result{g.hits.length === 1 ? '' : 's'}</span>
                    <span>·</span><span>{g.types.join(', ')}</span>
                    <span>·</span><span>{range(g.oldest, g.newest)}</span>
                  </div>
                </div>
                {#if g.hits.length > 1}
                  <span class="mt-0.5 flex-none text-outline transition-transform duration-150" style:transform={exp ? 'rotate(180deg)' : 'none'}><Icon name="expand_more" size={20} /></span>
                {/if}
              </button>
              <CopyPrompt text={app.promptOf(res.item).text} class="-mt-2 -mr-2" />
              </div>
              <div class="flex gap-1.5 {exp ? 'flex-wrap' : 'no-scrollbar overflow-x-auto'}">
                {#each exp ? g.hits.slice(0, 120) : g.hits.slice(0, 8) as h (h.e.item.id)}
                  <button type="button" onclick={() => open(h.e.item.id)} class="relative h-[72px] flex-none overflow-hidden rounded-[12px] border-0 bg-surface-2 p-0" style:width="{Math.round(72 * Math.min(1.8, Math.max(0.56, h.e.item.w / h.e.item.h)))}px" aria-label="Open {h.e.item.kind}">
                    <Media item={h.e.item} radius={12} />
                    {#if h.e.item.kind === 'video'}<span class="absolute right-1 bottom-1 text-white"><Icon name="play_circle" size={14} fill /></span>{/if}
                  </button>
                {/each}
                {#if !exp && g.hits.length > 8}
                  <button type="button" onclick={() => toggleGroup(g.key)} class="chip-fill flex h-[72px] w-[60px] flex-none items-center justify-center rounded-[12px] text-[12px] font-semibold text-on-variant">+{num(g.hits.length - 8)}</button>
                {/if}
              </div>
            </div>
          {/if}
        {/if}
      {/each}
      {#if shown < rows.length}<div bind:this={sentinel} class="h-10"></div>{/if}
      {#if hits.length === 0}
        <div class="flex flex-col items-center gap-2 px-8 py-16 text-center">
          <span class="text-outline-variant"><Icon name="search_off" size={40} /></span>
          <span class="text-[17px] font-semibold tracking-[-0.02em]">No matches</span>
          <span class="text-sm text-outline">Try a different word or switch the field filter to All.</span>
        </div>
      {/if}
    {:else}
      <div class="section-label px-4 pt-4 pb-2 lg:px-7">{app.recents.length ? 'Recent' : 'Try'}</div>
      {#each recents as rc (rc)}
        <button
          type="button"
          onclick={() => {
            app.q = rc;
            app.scope = 'all';
          }}
          class="state-layer flex h-[52px] w-full items-center gap-4 border-0 bg-transparent px-5 text-left text-[15px] text-on-surface"
        >
          <span class="text-outline"><Icon name="history" size={22} /></span>
          <span class:font-mono={rc.includes(':')}>{rc}</span>
        </button>
      {/each}
      <div class="px-5 pt-4 text-xs leading-normal text-outline">
        Field filters: <span class="font-mono text-on-variant">seed:</span> <span class="font-mono text-on-variant">mode:</span>
        <span class="font-mono text-on-variant">model:</span> <span class="font-mono text-on-variant">kind:</span>
        <span class="font-mono text-on-variant">ratio:</span> <span class="font-mono text-on-variant">note:</span>
        <span class="font-mono text-on-variant">prompt:</span>
      </div>
    {/if}
  </div>
</div>
