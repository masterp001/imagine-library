<script lang="ts">
  import { app } from '../app.svelte';
  import CopyPrompt from '../components/CopyPrompt.svelte';
  import Icon from '../components/Icon.svelte';
  import IconButton from '../components/IconButton.svelte';
  import Media from '../components/Media.svelte';
  import { dateTime } from '../format';
  import { sync } from '../sync.svelte';
  import { genLabel, inputsOf, sourceOf } from '../views';
  import { fmtBytes, offline } from '../offline.svelte';
  import { lineage, ORIGIN_LABEL, originOf, promptDiff } from '../lineage';
  import type { Item } from '../types';

  const it = $derived<Item | undefined>(app.byId.get(app.cur) ?? app.items[0]);
  // ---- exact relations from Grok's data ----
  const inputIds = $derived(it ? inputsOf(it) : []);
  const tree = $derived(it ? lineage(it, app.byId, app.usedBy) : { up: [], down: [] });
  const treeSize = $derived([...tree.up, ...tree.down].reduce((n, l) => n + l.items.length + l.more, 0));
  /** The step this one was made from (first input with a prompt) and how the prompt changed. */
  const prevStep = $derived.by(() => {
    if (!it || !it.prompt.trim()) return null;
    for (const id of inputIds) {
      const src = app.byId.get(id);
      const text = src ? app.promptOf(src).text : '';
      if (src && text.trim() && text.trim() !== it.prompt.trim()) return { src, text, diff: promptDiff(text, it.prompt) };
    }
    return null;
  });
  let showDiff = $state(true);
  const sameRequest = $derived(it?.response ? (app.byResponse.get(it.response) ?? []).filter((x) => x.id !== it.id) : []);
  const chainKey = $derived(it ? app.index.chain.get(it.id) : undefined);
  const chainCount = $derived(chainKey ? (app.index.chainSize.get(chainKey) ?? 0) : 0);
  const convCount = $derived(it?.conv ? (app.convSize.get(it.conv) ?? 0) : 0);
  const gen = $derived(genLabel(it?.gen));
  const promptInfo = $derived(it ? app.promptOf(it) : { text: '', from: null });

  // Fetch the full asset record (prompt, type, inputs) when Grok's data so far lacks it.
  const checking = $derived(!!it && sync.available && sync.needsDetail(it));
  $effect(() => {
    const cur = it;
    if (!cur || !sync.available || !sync.needsDetail(cur)) return;
    const t = setTimeout(() => sync.details([cur.id], true), 400);
    return () => clearTimeout(t);
  });
  const itColls = $derived(it ? app.colls.filter((c) => it.colls.includes(c.id)) : []);
  const grokId = $derived(it ? (it.grokUrl.split('/').pop() ?? it.id) : '');

  let scroller = $state<HTMLDivElement>();
  let info = $state<HTMLDivElement>();
  $effect(() => {
    void app.cur;
    scroller?.scrollTo({ top: 0 });
    info?.scrollTo({ top: 0 });
  });

  function setCur(id: string) {
    app.cur = id;
  }

  function pick(p: 'keep' | 'reject') {
    if (!it) return;
    const next = it.pick === p ? undefined : p;
    app.setPick([it.id], next);
    app.say(next === 'keep' ? 'Kept' : next === 'reject' ? 'Rejected · hidden in the library' : 'Decision removed');
  }

  // ---------- horizontal swipe through the list this was opened from ----------
  const order = $derived(it && app.seq.includes(it.id) ? app.seq : app.visible.map((i) => i.id));
  const idx = $derived(it ? order.indexOf(it.id) : -1);
  const prev = $derived(idx > 0 ? app.byId.get(order[idx - 1]) : undefined);
  const next = $derived(idx >= 0 && idx < order.length - 1 ? app.byId.get(order[idx + 1]) : undefined);
  const slots = $derived([prev, it, next]);

  let width = $state(0);
  let dx = $state(0);
  let anim = $state(false);
  let pending = 0;
  let drag: { x: number; y: number; t: number; id: number; on: boolean } | null = null;
  let suppressClick = false;

  function go(dir: -1 | 1) {
    // dir -1 = next (content moves left), +1 = previous
    if (anim || !(dir < 0 ? next : prev)) return;
    pending = dir;
    anim = true;
    dx = dir * width;
  }

  function settle() {
    if (pending) {
      const target = pending < 0 ? next : prev;
      pending = 0;
      anim = false;
      dx = 0;
      if (target) app.cur = target.id;
    } else {
      anim = false;
    }
  }

  function pdown(e: PointerEvent) {
    if (anim || e.button > 0 || !e.isPrimary) return;
    const el = e.target as HTMLElement;
    // Leave the video's own control bar alone.
    if (el.tagName === 'VIDEO' && e.clientY > el.getBoundingClientRect().bottom - 64) return;
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, on: false };
  }

  function pmove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const mx = e.clientX - drag.x, my = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my) * 1.2) {
        drag.on = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } else if (Math.abs(my) > 10) {
        drag = null;
        return;
      } else return;
    }
    const edge = (mx < 0 && !next) || (mx > 0 && !prev);
    dx = edge ? mx * 0.25 : mx;
  }

  function pup(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.on) return;
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 50);
    const v = dx / Math.max(1, performance.now() - d.t);
    const far = Math.abs(dx) > width * 0.22 || Math.abs(v) > 0.45;
    if (far && dx < 0 && next) go(-1);
    else if (far && dx > 0 && prev) go(1);
    else if (dx !== 0) {
      anim = true;
      dx = 0;
    }
  }

  function key(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, [contenteditable]') || app.sheet) return;
    if (e.key === 'ArrowRight') go(-1);
    else if (e.key === 'ArrowLeft') go(1);
    else if (it && e.key === 'k') pick('keep');
    else if (it && e.key === 'x') pick('reject');
  }
</script>

<svelte:window onkeydown={key} />

{#snippet stage(item: Item, main: boolean)}
  <div
    class="relative flex max-h-full items-center justify-center"
    style:aspect-ratio="{item.w}/{item.h}"
    style:width="min(100cqw, calc(100cqh * {item.w} / {item.h}))"
  >
    <Media {item} full={main} />
    {#if item.kind === 'video' && (!item.mediaUrl || !main)}
      <span class="relative flex h-16 w-16 items-center justify-center rounded-full bg-[rgba(0,0,0,0.6)] text-white">
        <Icon name="play_arrow" size={36} fill />
      </span>
    {/if}
    {#if !item.mediaUrl || (!app.settings.loadMedia && !offline.files[item.id])}
      <span class="absolute bottom-2.5 left-3 font-mono text-[11px] text-white/75">
        {item.kind} · {item.w}:{item.h}{item.dur ? ' · ' + item.dur : ''}
      </span>
    {/if}
  </div>
{/snippet}

{#if it}
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex h-16 flex-none items-center p-1">
      <IconButton icon="arrow_back" label="Back" color="var(--color-on-surface)" onclick={() => app.back()} />
      <div class="flex-1 text-center font-mono text-[12px] text-outline">{idx >= 0 && order.length > 1 ? `${(idx + 1).toLocaleString('en-US')} / ${order.length.toLocaleString('en-US')}` : ''}</div>
      <IconButton
        icon="favorite"
        label={it.fav ? 'Remove favorite' : 'Favorite'}
        fill={it.fav}
        color={it.fav ? 'var(--color-fav)' : 'var(--color-on-surface)'}
        onclick={() => (it.fav = !it.fav)}
      />
      <IconButton icon="share" label="Share" color="var(--color-on-surface)" onclick={() => app.share(it.grokUrl)} />
    </div>

    <div bind:this={scroller} class="min-h-0 flex-1 overflow-y-auto pb-[calc(40px+env(safe-area-inset-bottom))] lg:flex lg:overflow-hidden lg:pb-0">
      <div
        class="relative h-[400px] flex-none touch-pan-y overflow-hidden bg-surface-dim select-none lg:h-auto lg:min-w-0 lg:flex-1 lg:self-stretch"
        bind:clientWidth={width}
        onpointerdown={pdown}
        onpointermove={pmove}
        onpointerup={pup}
        onpointercancel={pup}
        onclickcapture={(e) => suppressClick && (e.stopPropagation(), e.preventDefault())}
        role="region"
        aria-label="Swipe left or right for the next or previous item"
      >
        <div
          class="flex h-full w-full"
          style:transform="translate3d(calc(-100% + {dx}px), 0, 0)"
          style:transition={anim ? 'transform 260ms cubic-bezier(0.2, 0, 0, 1)' : 'none'}
          ontransitionend={(e) => e.target === e.currentTarget && e.propertyName === 'transform' && settle()}
        >
          {#each slots as s, i (s?.id ?? 'empty-' + i)}
            <div class="flex h-full w-full flex-none items-center justify-center [container-type:size]" aria-hidden={i !== 1}>
              {#if s}{@render stage(s, i === 1)}{/if}
            </div>
          {/each}
        </div>
        {#if prev}
          <button
            type="button"
            aria-label="Previous"
            onclick={() => go(1)}
            class="absolute top-1/2 left-2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border-0 bg-[rgba(0,0,0,0.55)] text-white pointer-fine:flex"
          ><Icon name="chevron_left" size={26} /></button>
        {/if}
        {#if next}
          <button
            type="button"
            aria-label="Next"
            onclick={() => go(-1)}
            class="absolute top-1/2 right-2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border-0 bg-[rgba(0,0,0,0.55)] text-white pointer-fine:flex"
          ><Icon name="chevron_right" size={26} /></button>
        {/if}
      </div>

      <div bind:this={info} class="flex flex-col gap-6 px-4 pt-4 lg:w-[440px] lg:flex-none lg:overflow-y-auto lg:px-6 lg:pb-10">
        <div class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="flex h-7 items-center gap-1 rounded-lg bg-secondary-container px-2.5 text-[13px] font-medium text-on-secondary-container">
              <Icon name={it.kind === 'video' ? 'movie' : 'image'} size={16} />
              <span>{it.kind === 'video' ? 'Video' : 'Image'}</span>
            </span>
            <span class="flex h-7 items-center gap-1 rounded-lg border border-outline-variant px-2.5 text-[13px] text-on-variant">
              <Icon name={sourceOf(it) === 'upload' ? 'upload' : 'auto_awesome'} size={16} />
              <span>{sourceOf(it) === 'upload' ? 'Upload' : 'Generated'}</span>
            </span>
            {#if gen}
              <span class="flex h-7 items-center rounded-lg border border-outline-variant px-2.5 text-[13px] text-on-variant">{gen}</span>
            {/if}
            {#if it.mode}
              <span class="flex h-7 items-center rounded-lg border border-outline-variant px-2.5 text-[13px] text-on-variant">{it.mode}</span>
            {/if}
            <span class="text-[13px] text-outline">{dateTime(it.createdAt)}</span>
          </div>
          {#if it.prompt.trim()}
            <div class="flex items-start gap-2">
              <div class="min-w-0 flex-1 text-[19px] leading-[1.45] font-normal text-pretty select-text">{it.prompt}</div>
              <CopyPrompt text={it.prompt} size={40} class="-mt-1.5 -mr-2" />
            </div>
          {:else if promptInfo.from}
            {@const src = promptInfo.from}
            <div class="flex flex-col gap-1.5">
              <button type="button" onclick={() => setCur(src.id)} class="flex items-center gap-1.5 self-start border-0 bg-transparent p-0 text-[13px] text-outline">
                <Icon name="subdirectory_arrow_right" size={16} />
                <span>No own prompt · from the source {src.kind === 'video' ? 'video' : 'image'}</span>
              </button>
              <div class="flex items-start gap-2">
                <div class="min-w-0 flex-1 text-[19px] leading-[1.45] font-normal text-pretty text-on-variant select-text">{promptInfo.text}</div>
                <CopyPrompt text={promptInfo.text} size={40} class="-mt-1.5 -mr-2" />
              </div>
            </div>
          {:else}
            <div class="flex flex-col gap-1">
              <div class="text-[19px] leading-[1.45] text-outline">{checking ? 'Checking Grok for the prompt…' : "No prompt in Grok's data"}</div>
              <div class="text-[13px] leading-normal text-outline">
                {it.kind === 'video' ? 'Probably made from an image without typing a prompt (preset mode).' : 'Probably an edit or remix without a typed prompt.'}
                {inputIds.length ? '' : ' Live sync can link it to its source, whose prompt is then shown here.'}
              </div>
            </div>
          {/if}
        </div>

        {#if prevStep}
          {@const d = prevStep.diff}
          <div class="-mt-3 flex flex-col gap-1.5">
            <button type="button" onclick={() => (showDiff = !showDiff)} class="flex items-center gap-1.5 self-start border-0 bg-transparent p-0 text-[13px] text-outline">
              <Icon name="difference" size={16} />
              <span>{d.similar >= 0.3 ? 'Changed from the step before' : 'Prompt of the step before'}</span>
              <Icon name={showDiff ? 'expand_more' : 'chevron_right'} size={16} />
            </button>
            {#if showDiff}
              <div class="panel flex items-start gap-2 py-2.5 pr-1.5 pl-3.5">
                <div class="min-w-0 flex-1 text-[14px] leading-[1.5] text-on-variant select-text">
                {#if d.similar >= 0.3}
                  {#each d.parts as part, n (n)}
                    {#if part.t === 'add'}<span class="rounded bg-surface-4 px-0.5 text-on-surface">{part.s}</span>{:else if part.t === 'del'}<span class="text-outline line-through">{part.s}</span>{:else}<span>{part.s}</span>{/if}{' '}
                  {/each}
                {:else}
                  <button type="button" onclick={() => setCur(prevStep.src.id)} class="border-0 bg-transparent p-0 text-left text-on-variant">{prevStep.text}</button>
                {/if}
                </div>
                <CopyPrompt text={prevStep.text} label="Copy the prompt of the step before" class="-mt-1.5" />
              </div>
            {/if}
          </div>
        {/if}

        {#if it.gone}
          <div class="flex items-center gap-3 panel py-3 pr-3 pl-4">
            <span class="text-accent"><Icon name="inventory_2" size={22} /></span>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="text-sm">Deleted on Grok</span>
              <span class="text-xs text-outline">Missing from the listing since {dateTime(it.gone)}. {offline.files[it.id] ? 'Your copy here is the only one.' : 'No local copy – it may be gone for good.'}</span>
            </span>
          </div>
        {/if}

        <div class="flex gap-2">
          <a
            href={it.grokUrl}
            target="_blank"
            rel="noopener"
            class="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-medium text-on-primary! hover:text-on-primary!"
          >
            <Icon name="open_in_new" size={20} />
            <span>Open in Grok</span>
          </a>
          <a
            href={it.grokUrl}
            target="_blank"
            rel="noopener"
            onclick={() => app.copy(promptInfo.text, 'Prompt copied · opening Grok to remix')}
            class="flex h-12 flex-1 items-center justify-center gap-2 chip-fill rounded-full text-[15px] font-medium text-on-primary-container! hover:text-on-primary-container!"
          >
            <Icon name="auto_fix" size={20} />
            <span>Remix in Grok</span>
          </a>
        </div>

        {#if it.mediaUrl}
          {@const lf = offline.files[it.id]}
          {@const busy = !!offline.active[it.id]}
          <div class="flex items-center gap-3 panel py-2 pr-2 pl-4">
            <span style:color={lf ? 'var(--color-primary)' : 'var(--color-outline)'}><Icon name={lf ? 'offline_pin' : 'cloud_off'} size={22} fill={!!lf} /></span>
            <div class="flex min-w-0 flex-1 flex-col">
              <span class="text-sm">{lf ? 'Available offline' : busy ? 'Downloading…' : 'Not downloaded'}</span>
              <span class="truncate text-xs text-outline">
                {lf ? `${fmtBytes(lf.bytes)} · ${lf.ext.toUpperCase()}` : (offline.errors[it.id] ?? 'Stored on assets.grok.com')}
              </span>
            </div>
            {#if lf}
              <button type="button" onclick={() => offline.exportItems([it.id], 'Saved')} disabled={offline.exporting} class="flex h-10 items-center gap-1.5 rounded-[20px] border-0 bg-secondary-container px-3.5 text-[13px] font-medium text-on-secondary-container disabled:opacity-60">
                <Icon name="download_2" size={18} /><span>{offline.saveLabel}</span>
              </button>
            {:else}
              <button type="button" disabled={busy} onclick={() => offline.start([it.id])} class="flex h-10 items-center gap-1.5 rounded-[20px] border-0 bg-secondary-container px-3.5 text-[13px] font-medium text-on-secondary-container disabled:opacity-60">
                <Icon name="download_for_offline" size={18} /><span>Download</span>
              </button>
            {/if}
          </div>
        {/if}

        <div class="flex gap-2">
          {#each [['keep', 'Keep', 'thumb_up'], ['reject', 'Reject', 'thumb_down']] as [k, l, ic] (k)}
            {@const on = it.pick === k}
            <button
              type="button"
              onclick={() => pick(k as 'keep' | 'reject')}
              aria-pressed={on}
              class="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border text-[14px] font-medium"
              style:background={on ? 'var(--color-on-surface)' : 'transparent'}
              style:color={on ? 'var(--color-surface)' : 'var(--color-on-variant)'}
              style:border-color={on ? 'transparent' : 'var(--color-outline-variant)'}
            >
              <Icon name={ic as 'thumb_up' | 'thumb_down'} size={18} fill={on} />{on ? (k === 'keep' ? 'Kept' : 'Rejected') : l}
            </button>
          {/each}
        </div>

        <div class="flex items-center justify-between">
          <span class="text-sm text-on-variant">Rating</span>
          <div class="flex">
            {#each [1, 2, 3, 4, 5] as n (n)}
              <button
                type="button"
                aria-label="{n} star{n > 1 ? 's' : ''}"
                onclick={() => (it.rating = it.rating === n ? 0 : n)}
                class="flex h-10 w-10 items-center justify-center border-0 bg-transparent"
                style:color={n <= it.rating ? 'var(--color-primary)' : 'var(--color-outline-variant)'}
              >
                <Icon name="star" size={26} fill={n <= it.rating} />
              </button>
            {/each}
          </div>
        </div>

        {#if it.conv || chainKey}
          <div class="flex flex-col panel py-1.5">

            {#if it.conv}
              <button type="button" onclick={() => app.nav('collection', { coll: 'c:' + it.conv })} class="flex items-center gap-3.5 border-0 bg-transparent px-4 py-2.5 text-left text-on-surface">
                <span class="text-on-variant"><Icon name="forum" size={22} /></span>
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate text-[15px]">{it.convTitle ?? 'Conversation'}</span>
                  <span class="truncate font-mono text-[12px] text-outline">{convCount} items · {it.conv}</span>
                </span>
                <span class="text-outline"><Icon name="chevron_right" size={22} /></span>
              </button>
            {/if}
            {#if chainKey}
              <button type="button" onclick={() => app.nav('collection', { coll: chainKey })} class="flex items-center gap-3.5 border-0 bg-transparent px-4 py-2.5 text-left text-on-surface">
                <span class="text-on-variant"><Icon name="account_tree" size={22} /></span>
                <span class="flex min-w-0 flex-1 flex-col"><span class="text-[15px]">Generation chain</span><span class="text-[13px] text-outline">{chainCount} steps</span></span>
                <span class="text-outline"><Icon name="chevron_right" size={22} /></span>
              </button>
            {/if}
          </div>
        {/if}

        {#snippet strip(title: string, note: string, list: Item[])}
          <div class="flex flex-col gap-3">
            <div class="flex items-baseline justify-between gap-3">
              <span class="section-label">{title}</span>
              <span class="text-right text-[13px] text-outline">{note}</span>
            </div>
            {#if list.length}
              <div class="flex gap-2 overflow-x-auto">
                {#each list as v (v.id)}
                  <button type="button" onclick={() => setCur(v.id)} class="flex w-[112px] flex-none flex-col gap-1.5 border-0 bg-transparent p-0 text-left text-on-variant">
                    <div class="relative h-[112px] w-[112px] overflow-hidden rounded-[14px]">
                      <Media item={v} radius={14} />
                      {#if v.kind === 'video'}<span class="absolute top-[5px] right-[5px] text-white"><Icon name="play_circle" size={16} fill /></span>{/if}
                    </div>
                    <span class="truncate text-xs">{sourceOf(v) === 'upload' ? 'Upload' : (genLabel(v.gen) ?? (v.kind === 'video' ? 'Video' : 'Image'))}</span>
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/snippet}

        {#if tree.up.length || tree.down.length}
          <div class="flex flex-col gap-3">
            <div class="flex items-baseline justify-between gap-3">
              <span class="section-label">Lineage</span>
              <span class="text-right text-[13px] text-outline">
                {tree.up.length} step{tree.up.length === 1 ? '' : 's'} before · {tree.down.length} after
              </span>
            </div>
            <div class="flex flex-col">
              {#snippet level(depth: number, list: Item[], note: string, current = false)}
                <div class="flex items-center gap-2.5">
                  <span class="w-7 flex-none text-right font-mono text-[11px] text-outline">{depth > 0 ? '+' + depth : depth || '·'}</span>
                  <div class="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1">
                    {#each list as v (v.id)}
                      <button
                        type="button"
                        onclick={() => !current && setCur(v.id)}
                        class="relative h-[64px] flex-none overflow-hidden rounded-xl border-0 bg-surface-2 p-0"
                        style:width="{Math.round(64 * Math.min(1.8, Math.max(0.56, v.w / v.h)))}px"
                        style:outline={current ? '2px solid var(--color-on-surface)' : 'none'}
                        style:outline-offset="2px"
                        style:opacity={v.pick === 'reject' && !current ? 0.4 : 1}
                        aria-label={current ? 'This asset' : `Open ${v.kind}`}
                      >
                        <Media item={v} radius={12} />
                        {#if v.kind === 'video'}<span class="absolute top-1 right-1 text-white"><Icon name="play_circle" size={14} fill /></span>{/if}
                        {#if sourceOf(v) === 'upload'}<span class="absolute bottom-1 left-1 rounded-full bg-[rgba(0,0,0,0.72)] px-1 text-[9px] font-medium text-white">Upload</span>{/if}
                      </button>
                    {/each}
                    {#if note}<span class="flex-none px-1 text-[12px] text-outline">{note}</span>{/if}
                  </div>
                </div>
                {#if depth < (tree.down.at(-1)?.depth ?? 0)}
                  <span class="ml-[46px] h-3 w-px bg-outline-variant"></span>
                {/if}
              {/snippet}
              {#each tree.up as l (l.depth)}
                {@render level(l.depth, l.items, [l.more ? `+${l.more}` : '', l.missing ? `${l.missing} not in library` : ''].filter(Boolean).join(' · '))}
              {/each}
              {@render level(0, [it], '', true)}
              {#each tree.down as l (l.depth)}
                {@render level(l.depth, l.items, l.more ? `+${l.more}` : '')}
              {/each}
            </div>
            {#if treeSize > 1 && chainKey}
              <span class="text-[12px] text-outline">Tap a step to open it. The whole chain: “Generation chain” above.</span>
            {/if}
          </div>
        {/if}
        {#if sameRequest.length}
          {@render strip('Same request', `${sameRequest.length + 1} results of one generation`, sameRequest)}
        {/if}

        <div class="flex flex-col gap-3">
          <span class="section-label">Projects</span>
          <div class="flex flex-wrap gap-2">
            {#each itColls as c (c.id)}
              <button
                type="button"
                onclick={() => app.nav('collection', { coll: c.id })}
                class="flex h-8 items-center gap-1.5 rounded-lg border-0 bg-secondary-container px-3 text-[13px] font-medium text-on-secondary-container"
              >
                <Icon name="collections_bookmark" size={16} /><span>{c.name}</span>
              </button>
            {/each}
            <button
              type="button"
              onclick={() => app.openSheet([it.id])}
              class="flex h-8 items-center gap-1 rounded-lg border border-outline-variant bg-transparent px-3 text-[13px] font-medium text-on-variant"
            >
              <Icon name="add" size={18} /><span>Add</span>
            </button>
          </div>
        </div>

        <div class="flex flex-col gap-2">
          <span class="section-label">Notes</span>
          <textarea
            bind:value={it.notes}
            placeholder="Add a note. Notes are searchable."
            rows="3"
            class="w-full resize-none rounded-2xl border-0 bg-surface-2 px-4 py-3.5 text-[15px] leading-[1.45] text-on-surface outline-none select-text placeholder:text-outline"
          ></textarea>
        </div>

        <div class="flex flex-col panel py-1.5">
          {#snippet row(k: string, v: string, mono = false, onCopy?: () => void)}
            <div class="flex min-h-11 items-center justify-between gap-4 px-4 py-2.5">
              <span class="flex-none text-sm text-outline">{k}</span>
              <div class="flex min-w-0 items-center gap-1.5">
                <span class="truncate text-sm text-on-surface" class:font-mono={mono}>{v}</span>
                {#if onCopy}
                  <button type="button" aria-label="Copy {k}" onclick={onCopy} class="flex h-7 w-7 flex-none items-center justify-center rounded-full border-0 bg-transparent text-primary">
                    <Icon name="content_copy" size={18} />
                  </button>
                {/if}
              </div>
            </div>
          {/snippet}
          {@render row('Source', ORIGIN_LABEL[originOf(it)])}
          {@render row('Model', it.model)}
          {#if it.mode}{@render row('Mode', it.mode)}{/if}
          {#if it.seed != null}{@render row('Seed', String(it.seed), true, () => app.copy(String(it.seed), 'Seed copied'))}{/if}
          {@render row('Aspect', `${it.w}:${it.h}`)}
          {@render row('Created', dateTime(it.createdAt))}
          {@render row('Grok ID', grokId, true)}
          {#if it.mediaUrl}{@render row('Asset', it.mediaUrl.replace(/^https?:\/\//, ''), true, () => app.copy(it.mediaUrl!, 'Asset URL copied'))}{/if}
        </div>
      </div>
    </div>
  </div>
{/if}
