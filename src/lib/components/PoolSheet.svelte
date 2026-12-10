<script lang="ts">
  import { app } from '../app.svelte';
  import { EMPTY_STRIPE, num } from '../format';
  import Icon from './Icon.svelte';
  import Media from './Media.svelte';
  import Sheet from './Sheet.svelte';

  /** "New film" (name + pool) or "Edit pool" of an existing film. app.poolSheet = 'new' | film id. */
  const editing = $derived(app.poolSheet !== 'new' ? app.filmById(app.poolSheet) : undefined);
  let name = $state('');
  let picked = $state<string[]>([]);
  let query = $state('');
  $effect(() => {
    // (re)initialise whenever the sheet opens
    if (!app.poolSheet) return;
    const f = app.poolSheet !== 'new' ? app.filmById(app.poolSheet) : undefined;
    name = f?.name ?? '';
    picked = f ? [...f.pool] : [];
    query = '';
  });

  const MAX = 60;
  const matches = $derived(
    app.colls.filter((c) => !query.trim() || c.name.toLowerCase().includes(query.trim().toLowerCase()))
  );
  // picked ones first so they stay visible
  const rows = $derived(
    [...matches.filter((c) => picked.includes(c.id)), ...matches.filter((c) => !picked.includes(c.id))].slice(0, MAX).map((c) => {
      const its = app.collItems(c.id);
      return { ...c, count: its.length, videos: its.filter((i) => i.kind === 'video').length, first: its[0] };
    })
  );
  const poolSize = $derived(new Set(picked.flatMap((id) => app.collItems(id).map((i) => i.id))).size);

  function toggle(id: string) {
    picked = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
  }

  function done() {
    if (editing) {
      editing.pool = [...picked];
      if (name.trim()) editing.name = name.trim();
      app.back();
      app.say('Pool updated');
      return;
    }
    const id = app.newFilm(name, picked);
    app.backThen(() => app.nav('film', { film: id }));
  }
</script>

{#if app.poolSheet}
  <Sheet onclose={() => app.back()}>
    <div class="flex flex-col gap-3 px-6 pb-3">
      <div class="text-xl font-medium">{editing ? 'Film pool' : 'New film'}</div>
      <input
        bind:value={name}
        placeholder="Film name"
        class="h-11 w-full rounded-2xl border border-outline-variant bg-surface-2 px-4 text-[15px] text-on-surface outline-none select-text placeholder:text-outline focus:border-outline"
      />
      <div class="flex items-center gap-2 text-[13px] text-on-variant">
        <span class="min-w-0 flex-1">Pool: {picked.length} collection{picked.length === 1 ? '' : 's'} · {num(poolSize)} items</span>
      </div>
      {#if app.colls.length > 8}
        <input
          type="search"
          bind:value={query}
          placeholder="Search {app.colls.length} collections"
          class="h-10 w-full rounded-[20px] border-0 bg-surface-2 px-4 text-sm text-on-surface outline-none select-text placeholder:text-outline"
        />
      {/if}
    </div>
    <div class="max-h-[46vh] overflow-y-auto">
      {#each rows as c (c.id)}
        {@const on = picked.includes(c.id)}
        <button type="button" onclick={() => toggle(c.id)} class="state-layer flex w-full items-center gap-3.5 border-0 bg-transparent px-6 py-2 text-left text-on-surface">
          <div class="relative h-11 w-11 flex-none overflow-hidden rounded-xl" style:background={EMPTY_STRIPE}>
            {#if c.first}<Media item={c.first} radius={12} />{/if}
          </div>
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="truncate text-[15px] font-medium">{c.name}</span>
            <span class="text-[13px] text-outline">{c.count} items{c.videos ? ` · ${c.videos} videos` : ''}</span>
          </div>
          <span style:color={on ? 'var(--color-on-surface)' : 'var(--color-outline)'}><Icon name={on ? 'check_box' : 'check_box_outline_blank'} size={24} fill={on} /></span>
        </button>
      {:else}
        <div class="px-6 py-3 text-sm text-outline">No collections yet – group assets in the library first.</div>
      {/each}
    </div>
    <div class="flex gap-2 px-6 pt-3">
      <button type="button" onclick={() => app.back()} class="h-11 flex-1 rounded-full border border-outline-variant bg-transparent text-[15px] font-medium text-on-surface">Cancel</button>
      <button type="button" onclick={done} class="h-11 flex-1 rounded-full border-0 bg-primary text-[15px] font-medium text-on-primary">
        {editing ? 'Save' : 'Create film'}
      </button>
    </div>
  </Sheet>
{/if}
