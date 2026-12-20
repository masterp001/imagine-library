<script lang="ts">
  import { app } from '../app.svelte';
  import Icon from '../components/Icon.svelte';
  import IconButton from '../components/IconButton.svelte';
  import Media from '../components/Media.svelte';
  import { EMPTY_STRIPE } from '../format';

  // Rendered in steps: auto-grouping can create thousands of collections (4 thumbnails each).
  const STEP = 48;
  let limit = $state(STEP);
  const mine = $derived(app.colls.slice(0, limit).map((c) => ({ ...c, its: app.collItems(c.id).filter((i) => i.pick !== 'reject') })));
  let sentinel = $state<HTMLDivElement>();
  $effect(() => {
    if (!sentinel) return;
    const io = new IntersectionObserver(
      (e) => {
        if (!e[0].isIntersecting || limit >= app.colls.length) return;
        limit += STEP;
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
  const selecting = $derived(app.selecting && app.screen === 'collections');

  function create() {
    const name = `Project ${app.colls.length + 1}`;
    const id = app.newCollection(name);
    app.say(`Created “${name}” · tap its title to rename`);
    app.nav('collection', { coll: id });
  }

  function open(id: string) {
    if (selecting) app.toggleSel(id);
    else app.nav('collection', { coll: id });
  }

  // Long-press a card to start selecting (same gesture as tiles in the library).
  let timer: ReturnType<typeof setTimeout> | undefined;
  let longPressed = false;
  function down(e: PointerEvent, id: string) {
    if (e.button > 0 || selecting) return;
    longPressed = false;
    timer = setTimeout(() => {
      longPressed = true;
      app.startSelect(id);
    }, 450);
  }
  function cancel() {
    clearTimeout(timer);
  }
  function click(id: string) {
    if (longPressed) return void (longPressed = false);
    open(id);
  }
</script>

<div class="relative flex min-h-0 flex-1 flex-col">
  {#if selecting}
    <div class="mb-1.5 flex min-h-16 flex-none items-center gap-1 bg-surface-2 py-2 pr-2 pl-1">
      <IconButton icon="close" label="Cancel selection" color="var(--color-on-surface)" onclick={() => app.back()} />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="text-[17px] font-semibold tracking-[-0.02em]">{app.selected.length} selected</span>
        {#if app.selected.length > 1}
          <span class="truncate text-xs text-on-variant">Merge keeps “{app.colls.find((c) => c.id === app.selected[0])?.name}” (selected first)</span>
        {/if}
      </div>
      <button type="button" onclick={() => (app.selected = app.colls.map((c) => c.id))} class="state-layer h-10 rounded-[20px] border-0 bg-transparent px-3.5 text-sm font-medium text-primary">
        Select all
      </button>
    </div>
  {:else}
    <div class="flex flex-none items-center pt-3 pr-1 pb-3 pl-4 lg:pt-[26px] lg:pr-5 lg:pl-7">
      <h1 class="page-title flex-1">Projects <span class="title-q">{app.colls.length ? `${app.colls.length} project${app.colls.length === 1 ? '' : 's'}` : 'from assets to a film'}</span></h1>
      {#if app.colls.length > 1}
        <IconButton icon="checklist" label="Select projects" onclick={() => app.startSelect()} />
      {/if}
    </div>
  {/if}
  <div class="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-4 pb-[calc(190px+env(safe-area-inset-bottom))] lg:px-7 lg:pb-12">
    <div class="flex flex-col gap-3">
      {#if !selecting}<span class="text-sm font-medium text-on-variant">{app.colls.length} projects · long-press to select and merge</span>{/if}
      {#if mine.length}
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
          {#each mine as c (c.id)}
            {@const order = app.selected.indexOf(c.id)}
            <button
              type="button"
              onpointerdown={(e) => down(e, c.id)}
              onpointerup={cancel}
              onpointerleave={cancel}
              onpointercancel={cancel}
              oncontextmenu={(e) => e.preventDefault()}
              onclick={() => click(c.id)}
              aria-pressed={selecting ? order >= 0 : undefined}
              class="no-callout relative flex flex-col gap-2.5 rounded-3xl border-0 bg-surface-2 px-2 pt-2 pb-3 text-left text-on-surface transition-transform duration-150"
              style:transform={selecting && order >= 0 ? 'scale(0.95)' : 'none'}
              style:outline={selecting && order >= 0 ? '3px solid var(--color-primary)' : 'none'}
            >
              <div class="grid aspect-square grid-cols-2 gap-[3px] overflow-hidden rounded-2xl">
                {#each [0, 1, 2, 3] as n (n)}
                  <div class="relative" style:background={EMPTY_STRIPE}>
                    {#if c.its[n]}<Media item={c.its[n]} />{/if}
                  </div>
                {/each}
              </div>
              <div class="flex flex-col gap-0.5 px-1.5">
                <span class="truncate text-[15px] font-medium">{c.name}</span>
                <span class="text-[13px] text-outline">{c.its.length} items{c.scenes?.length ? ` · ${c.scenes.length} scene${c.scenes.length === 1 ? '' : 's'}` : ''}</span>
                {#if c.note}<span class="line-clamp-2 text-[12px] text-on-variant">{c.note}</span>{/if}
              </div>
              {#if selecting}
                <span
                  class="absolute top-3.5 right-3.5 flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-[13px] font-medium"
                  style:background={order >= 0 ? 'var(--color-primary)' : 'rgba(0,0,0,.45)'}
                  style:color={order >= 0 ? 'var(--color-on-primary)' : 'white'}
                  style:border={order >= 0 ? 'none' : '2px solid white'}
                >{order >= 0 ? order + 1 : ''}</span>
              {/if}
            </button>
          {/each}
        </div>
        {#if limit < app.colls.length}<div bind:this={sentinel} class="h-10"></div>{/if}
      {:else}
        <div class="panel px-5 py-6 text-sm text-outline">
          No projects yet. Long-press tiles in the library to select them, then tap <b class="text-on-variant">Group</b>.
        </div>
      {/if}
    </div>
  </div>

  {#if !selecting}
    <button
      type="button"
      onclick={create}
      class="absolute right-4 bottom-[calc(100px+env(safe-area-inset-bottom))] flex h-12 items-center gap-2 rounded-full border-0 bg-primary-container pr-5 pl-4 text-[15px] font-medium text-on-primary-container lg:right-8 lg:bottom-8"
    >
      <Icon name="add" size={24} />
      <span>New project</span>
    </button>
  {/if}
</div>
