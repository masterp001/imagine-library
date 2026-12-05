<script lang="ts">
  import { app } from '../app.svelte';
  import type { Item } from '../types';
  import Tile from './Tile.svelte';

  let { items, selectable = false, seq }: { items: Item[]; selectable?: boolean; seq?: () => string[] } = $props();

  /**
   * Rows, left to right (flex-wrap). Every tile has the chosen height; its width
   * follows the aspect ratio ("Aspect") or is square ("Square"), and each row is
   * stretched to fill the width. A spacer keeps the last row from stretching.
   */
  const size = $derived(Math.max(60, Math.min(480, app.settings.tileSize ?? 160)));
  const square = $derived(app.settings.layout === 'grid');
  const gap = $derived(Math.max(2, Math.round(size / 40)));
  const ratio = (it: Item) => (square ? 1 : Math.min(2, Math.max(0.5, it.w / it.h)));
</script>

<div class="flex flex-wrap" style:gap="{gap}px">
  {#each items as item (item.id)}
    {@const r = ratio(item)}
    <div class="relative min-w-0" style:flex="{r} 1 {Math.round(size * r)}px" style:height="{size}px" style:max-width="{Math.round(size * r * 2)}px">
      <Tile {item} {selectable} {size} seq={seq ?? (() => items.map((i) => i.id))} />
    </div>
  {/each}
  <div class="h-0" style:flex="1000000 1 0px" aria-hidden="true"></div>
</div>
