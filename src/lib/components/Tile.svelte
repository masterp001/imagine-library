<script lang="ts">
  import { app } from '../app.svelte';
  import type { Item } from '../types';
  import Icon from './Icon.svelte';
  import Media from './Media.svelte';

  let { item, selectable = false, seq, badge, size = 160 }: { item: Item; selectable?: boolean; seq?: () => string[]; badge?: string; size?: number } = $props();

  const masonry = $derived(app.settings.layout !== 'grid');
  const radius = $derived(Math.round(Math.min(16, Math.max(4, size / 12))));
  const inSel = $derived(selectable && app.selecting);
  const sel = $derived(inSel && app.selected.includes(item.id));
  const chain = $derived(!inSel && app.index.chain.has(item.id));

  let timer: ReturnType<typeof setTimeout> | undefined;
  let longPressed = false;
  let sx = 0, sy = 0;

  function down(e: PointerEvent) {
    if (!selectable || e.button > 0) return;
    longPressed = false;
    sx = e.clientX;
    sy = e.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => {
      longPressed = true;
      navigator.vibrate?.(20);
      app.startSelect(item.id);
    }, 450);
  }
  function move(e: PointerEvent) {
    if (timer && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) cancel();
  }
  function cancel() {
    clearTimeout(timer);
    timer = undefined;
  }
  function click() {
    if (longPressed) {
      longPressed = false;
      return;
    }
    if (inSel) app.toggleSel(item.id);
    else app.nav('detail', { cur: item.id, seq: seq?.() });
  }
</script>

<div
  role="button"
  tabindex="0"
  aria-label={item.prompt}
  aria-pressed={inSel ? sel : undefined}
  class="no-callout relative h-full w-full cursor-pointer overflow-hidden"
  style:border-radius="{radius}px"
  onclick={click}
  onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), click())}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={cancel}
  onpointercancel={cancel}
  onpointerleave={cancel}
  oncontextmenu={(e) => e.preventDefault()}
>
  <div
    class="relative h-full w-full transition-transform duration-[160ms] ease-out"
    style:border-radius="{radius}px"
    style:overflow="hidden"
    style:transform={sel ? 'scale(0.9)' : 'none'}
    style:opacity={item.pick === 'reject' && !sel ? 0.4 : 1}
    style:outline={sel ? '3px solid var(--color-primary)' : 'none'}
    style:outline-offset="-3px"
  >
    <Media {item} {radius} />
  </div>

  {#if masonry && size >= 150 && !item.gone}
    <span class="pointer-events-none absolute bottom-[9px] left-2.5 font-mono text-[10px] text-white/70 [text-shadow:0_1px_2px_rgba(0,0,0,.5)]">
      {item.kind} · {item.w}:{item.h}
    </span>
  {/if}
  {#if badge && !inSel}
    <div class="pointer-events-none absolute top-1.5 left-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-[11px] bg-primary px-1.5 text-[11px] font-medium text-on-primary" title="Step {badge}">{badge}</div>
  {/if}
  {#if item.kind === 'video'}
    <div class="pointer-events-none absolute top-1.5 right-1.5 flex h-[22px] items-center gap-0.5 rounded-[11px] bg-[rgba(0,0,0,0.72)] pr-[7px] pl-1 text-[11px] font-medium text-white">
      <Icon name="play_arrow" size={15} fill />
      {#if item.dur}<span>{item.dur}</span>{/if}
    </div>
  {/if}
  {#if item.gone && !inSel}
    <span class="pointer-events-none absolute bottom-[7px] left-2 flex h-5 items-center rounded-full bg-[rgba(0,0,0,0.72)] px-1.5 text-[10px] font-medium text-white" title="Deleted on Grok – only here">Archived</span>
  {/if}
  {#if item.fav && !inSel}
    <span class="pointer-events-none absolute right-2 bottom-[7px] text-fav"><Icon name="favorite" size={18} fill /></span>
  {/if}
  {#if chain && !badge}
    <span class="pointer-events-none absolute top-[7px] left-[7px] flex h-[22px] w-[22px] items-center justify-center rounded-[11px] bg-[rgba(0,0,0,0.72)] text-white">
      <Icon name="link" size={14} />
    </span>
  {/if}
  {#if inSel && sel}
    <span class="pointer-events-none absolute top-2 left-2 flex h-[26px] w-[26px] items-center justify-center rounded-[13px] bg-primary text-on-primary">
      <Icon name="check" size={18} weight={600} />
    </span>
  {:else if inSel}
    <span class="pointer-events-none absolute top-2 left-2 h-[26px] w-[26px] rounded-[13px] border-2 border-white/85 bg-[rgba(0,0,0,0.3)]"></span>
  {/if}
</div>
