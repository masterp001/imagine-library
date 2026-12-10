<script lang="ts">
  import { app } from '../app.svelte';
  import { num } from '../format';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';
  import Media from './Media.svelte';

  /** Full-screen grid to pick one asset from a film's pool (start frame / clip). */
  const p = $derived(app.assetPick);
  let kind = $state<'all' | 'image' | 'video'>('all');
  let limit = $state(90);
  $effect(() => {
    if (p) {
      kind = p.kind ?? 'all';
      limit = 90;
    }
  });
  const items = $derived(p ? (kind === 'all' ? p.items : p.items.filter((i) => i.kind === kind)) : []);
  const counts = $derived(p ? { image: p.items.filter((i) => i.kind === 'image').length, video: p.items.filter((i) => i.kind === 'video').length } : { image: 0, video: 0 });

  let sentinel = $state<HTMLDivElement>();
  $effect(() => {
    if (!sentinel) return;
    const io = new IntersectionObserver(
      (e) => {
        if (!e[0].isIntersecting || limit >= items.length) return;
        limit += 90;
        requestAnimationFrame(() => {
          if (!sentinel) return;
          io.unobserve(sentinel);
          io.observe(sentinel);
        });
      },
      { rootMargin: '600px' }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  });
</script>

{#if p}
  <div class="fixed inset-0 z-[12] flex flex-col bg-void pt-safe [animation:fade-in_140ms_ease-out]" role="dialog" aria-modal="true" aria-label={p.title}>
    <div class="flex h-14 flex-none items-center gap-1 pr-3 pl-1">
      <IconButton icon="close" label="Close" color="var(--color-on-surface)" onclick={() => app.back()} />
      <div class="min-w-0 flex-1 truncate text-[17px] font-medium">{p.title}</div>
    </div>
    <div class="no-scrollbar flex flex-none gap-1.5 overflow-x-auto px-3 pb-2.5">
      {#each [['all', `All · ${num(p.items.length)}`], ['image', `Images · ${num(counts.image)}`], ['video', `Videos · ${num(counts.video)}`]] as [k, l] (k)}
        <button
          type="button"
          onclick={() => (kind = k as typeof kind)}
          class="h-8 flex-none rounded-full border px-3.5 text-[13px] font-medium"
          style:background={kind === k ? 'var(--color-primary)' : 'transparent'}
          style:color={kind === k ? 'var(--color-on-primary)' : 'var(--color-on-variant)'}
          style:border-color={kind === k ? 'transparent' : 'var(--color-outline-variant)'}
        >{l}</button>
      {/each}
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-[calc(24px+env(safe-area-inset-bottom))]">
      {#if items.length}
        <div class="grid grid-cols-3 gap-1 sm:grid-cols-4 lg:grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
          {#each items.slice(0, limit) as it (it.id)}
            <button type="button" onclick={() => p.run(it.id)} class="relative aspect-square overflow-hidden rounded-xl border-0 p-0" aria-label="Pick {it.kind}">
              <Media item={it} radius={12} />
              {#if it.kind === 'video'}
                <span class="absolute top-1.5 right-1.5 flex h-5 items-center gap-0.5 rounded-full bg-[rgba(0,0,0,0.7)] px-1.5 text-[11px] font-medium text-white">
                  <Icon name="play_arrow" size={12} weight={500} />{it.dur ?? ''}
                </span>
              {/if}
            </button>
          {/each}
        </div>
        {#if limit < items.length}<div bind:this={sentinel} class="h-10"></div>{/if}
      {:else}
        <div class="px-6 py-16 text-center text-sm text-outline">
          Nothing in the pool yet. Add collections to this film's pool, or items to those collections.
        </div>
      {/if}
    </div>
  </div>
{/if}
