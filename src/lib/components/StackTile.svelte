<script lang="ts">
  import { app } from '../app.svelte';
  import type { Item } from '../types';
  import Icon from './Icon.svelte';
  import Media from './Media.svelte';

  /** A collection shown as a stack in the "Grouped" view: cover, name, item count. */
  let { id, name, cover, count, videos, size = 160 }: { id: string; name: string; cover: Item; count: number; videos: number; size?: number } = $props();
  const radius = $derived(Math.round(Math.min(16, Math.max(4, size / 12))));
</script>

<button
  type="button"
  onclick={() => app.nav('collection', { coll: id })}
  class="group relative h-full w-full cursor-pointer border-0 bg-transparent p-0 text-left"
  aria-label="Collection {name}, {count} items"
>
  <!-- two cards peeking out behind the cover make it read as a stack -->
  <span class="absolute inset-x-[10%] -top-[5px] bottom-[10px] bg-surface-3 opacity-60" style:border-radius="{radius}px"></span>
  <span class="absolute inset-x-[5%] -top-[2.5px] bottom-[5px] bg-surface-3" style:border-radius="{radius}px"></span>
  <span class="absolute inset-0 overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.35)]" style:border-radius="{radius}px">
    <Media item={cover} radius={radius} />
    <span class="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-[rgba(10,8,14,0.85)] to-transparent"></span>
    <span class="absolute top-2 right-2 flex h-6 items-center gap-1 rounded-xl bg-[rgba(20,18,24,0.78)] px-2 text-[12px] font-semibold text-white">
      <Icon name="photo_library" size={14} />{count}
    </span>
    {#if size >= 90}
      <span class="absolute inset-x-2.5 bottom-2 flex min-w-0 flex-col text-white">
        <span class="truncate text-[13px] leading-tight font-semibold">{name}</span>
        {#if size >= 130}<span class="text-[11px] opacity-75">{count} item{count === 1 ? '' : 's'}{videos ? ` · ${videos} video${videos === 1 ? '' : 's'}` : ''}</span>{/if}
      </span>
    {/if}
  </span>
</button>
