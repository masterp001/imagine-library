<script lang="ts">
  import { app } from '../app.svelte';
  import type { Item } from '../types';
  import { sourceOf } from '../views';
  import Icon from './Icon.svelte';
  import Media from './Media.svelte';

  /** One chain / video line, left to right in the order things were made. */
  let { items, focus, size, seq }: { items: Item[]; focus?: string; size: number; seq: () => string[] } = $props();
  const square = $derived(app.settings.layout === 'grid');
  const h = $derived(Math.max(72, Math.min(320, size)));
  // In a video line the steps before / after are smaller, the video itself is full size.
  const k = $derived(focus ? 0.62 : 0.72);

  /** Scroll the row so the highlighted video is in view (it is usually at the end). */
  function reveal(el: HTMLDivElement) {
    if (!focus) return;
    requestAnimationFrame(() => {
      const f = el.querySelector<HTMLElement>('[data-focus]');
      if (f) el.scrollLeft = Math.max(0, f.offsetLeft - el.clientWidth + f.offsetWidth + 16);
    });
  }
</script>

<div use:reveal class="no-scrollbar -mx-3 flex items-center gap-1 overflow-x-auto px-3 py-1">
  {#each items as c, n (c.id)}
    {#if n > 0}<span class="flex-none text-outline-variant"><Icon name="arrow_forward" size={16} /></span>{/if}
    {@const on = c.id === focus}
    <button
      type="button"
      onclick={() => app.nav('detail', { cur: c.id, seq: seq() })}
      class="relative flex-none overflow-hidden border-0 bg-surface-2 p-0"
      data-focus={on ? '' : undefined}
      style:height="{on ? h : Math.round(h * k)}px"
      style:width="{Math.round((on ? h : h * k) * (square ? 1 : Math.min(Math.max(c.w / c.h, 0.5), 2)))}px"
      style:border-radius="14px"
      style:outline={on ? '2px solid var(--color-on-surface)' : 'none'}
      style:outline-offset="2px"
      style:opacity={c.pick === 'reject' && !on ? 0.4 : 1}
      aria-label="Step {n + 1}: {c.prompt || c.kind}"
    >
      <Media item={c} radius={14} />
      <span class="absolute top-1.5 left-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[rgba(0,0,0,0.72)] px-1.5 text-[11px] font-medium text-white">{n + 1}</span>
      {#if c.kind === 'video'}<span class="absolute top-1.5 right-1.5 text-white"><Icon name="play_circle" size={18} fill /></span>{/if}
      {#if sourceOf(c) === 'upload'}
        <span class="absolute bottom-1.5 left-1.5 rounded-full bg-[rgba(0,0,0,0.72)] px-1.5 py-0.5 text-[10px] font-medium text-white">Upload</span>
      {/if}
      {#if c.dur && c.kind === 'video'}
        <span class="absolute right-1.5 bottom-1.5 rounded-full bg-[rgba(0,0,0,0.72)] px-1.5 py-0.5 text-[10px] font-medium text-white">{c.dur}</span>
      {/if}
    </button>
  {/each}
</div>
