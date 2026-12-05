<script lang="ts">
  import { app } from '../app.svelte';
  import Icon from '../components/Icon.svelte';
  import IconButton from '../components/IconButton.svelte';
  import TileGrid from '../components/TileGrid.svelte';
  import { num } from '../format';
  import { offline } from '../offline.svelte';
  import { findGroup } from '../views';

  const view = $derived.by(() => {
    // Session / conversation / chain opened from the detail view (read-only).
    if (/^(s|c|ch):/.test(app.coll)) {
      const g = findGroup(app.visible, app.coll);
      const kind = app.coll.startsWith('s:') ? 'Session' : app.coll.startsWith('ch:') ? 'Chain' : 'Conversation';
      return { smart: true, name: g?.title ?? kind, kw: [] as string[], its: g?.items ?? [], sub: `${kind} · ${g?.sub ?? 'no items'}` };
    }
    const c = app.colls.find((x) => x.id === app.coll);
    const its = c ? app.collItems(c.id) : [];
    const vids = its.filter((i) => i.kind === 'video').length;
    return { smart: false, name: c?.name ?? 'Collection', kw: [] as string[], its, sub: `${its.length} items · ${vids} video${vids === 1 ? '' : 's'}`, note: c?.note ?? '' };
  });

  const offState = $derived.by(() => {
    const can = offline.eligible(view.its);
    return { can: can.length, have: can.filter((i) => offline.files[i.id]).length };
  });

  async function downloadAll() {
    if (!offState.can) return app.say('Nothing downloadable in here');
    const n = await offline.start(view.its.map((i) => i.id));
    app.say(n ? `Downloading ${n} for offline` : 'Already available offline');
  }

  let editing = $state(false);
  let draft = $state('');
  let confirmDelete = $state(false);

  function startRename() {
    if (view.smart) return;
    draft = view.name;
    editing = true;
  }
  function commitRename() {
    app.renameCollection(app.coll, draft);
    editing = false;
  }
  function save() {
    const id = app.newCollection(view.name, view.its.map((i) => i.id));
    app.coll = id;
    app.say(`Saved “${view.name}” as a collection`);
  }
  function del() {
    if (!confirmDelete) {
      confirmDelete = true;
      app.say('Tap delete again to remove this collection');
      setTimeout(() => (confirmDelete = false), 3000);
      return;
    }
    const name = view.name;
    app.deleteCollection(app.coll);
    app.say(`Deleted “${name}”`);
    app.back();
  }
  const selecting = $derived(app.selecting && app.screen === 'collection');

  // ---- note ----
  let noteDraft = $state('');
  let noteOpen = $state(false);
  function openNote() {
    noteDraft = view.note ?? '';
    noteOpen = true;
  }
  function commitNote() {
    app.setCollectionNote(app.coll, noteDraft);
    noteOpen = false;
  }

  /** Library opens in select mode; "Add" puts the selection into this collection. */
  function addItems() {
    app.addTarget = app.coll;
    app.nav('library');
    app.startSelect();
  }

  function mergeInto() {
    const from = app.coll;
    const name = view.name;
    app.openPicker({
      title: `Merge “${name}” into`,
      exclude: [from],
      run: (to) => {
        const n = app.mergeCollections(to, [from]);
        app.coll = to; // this collection is gone; show the merged one in its place
        app.back();
        app.say(`Merged “${name}” into “${app.colls.find((c) => c.id === to)?.name}” · ${n} items`);
      }
    });
  }

  function focus(el: HTMLInputElement | HTMLTextAreaElement) {
    el.focus();
    el.select();
  }
</script>

<div class="flex min-h-0 flex-1 flex-col">
  {#if selecting}
    <div class="flex min-h-16 flex-none items-center gap-1 bg-surface-2 py-2 pr-2 pl-1">
      <IconButton icon="close" label="Cancel selection" color="var(--color-on-surface)" onclick={() => app.back()} />
      <div class="flex-1 text-xl font-medium">{app.selected.length} selected</div>
      <button type="button" onclick={() => (app.selected = view.its.map((i) => i.id))} class="state-layer h-10 rounded-[20px] border-0 bg-transparent px-3.5 text-sm font-medium text-primary">
        Select all
      </button>
    </div>
  {:else}
  <div class="flex h-16 flex-none items-center p-1">
    <IconButton icon="arrow_back" label="Back" color="var(--color-on-surface)" onclick={() => app.back()} />
    <div class="flex-1"></div>
    <IconButton
      icon={app.settings.layout === 'masonry' ? 'grid_view' : 'dashboard'}
      label="Switch layout"
      color="var(--color-on-surface)"
      onclick={() => (app.settings.layout = app.settings.layout === 'masonry' ? 'grid' : 'masonry')}
    />
    <IconButton
      icon={offState.can && offState.have === offState.can ? 'offline_pin' : 'download_for_offline'}
      label="Download for offline"
      color={offState.can && offState.have === offState.can ? 'var(--color-primary)' : 'var(--color-on-surface)'}
      onclick={downloadAll}
    />
    <IconButton icon="download_2" label={offline.saveLabel} color="var(--color-on-surface)" onclick={() => offline.exportItems(view.its.map((i) => i.id), view.name)} />
    <IconButton
      icon="link"
      label="Copy all Grok links"
      color="var(--color-on-surface)"
      onclick={() => app.copy(view.its.map((i) => i.grokUrl).join('\n'), `${view.its.length} Grok links copied`)}
    />
    {#if !view.smart}
      <IconButton icon="checklist" label="Select items" color="var(--color-on-surface)" onclick={() => app.startSelect()} />
      <IconButton icon="merge" label="Merge into another collection" color="var(--color-on-surface)" onclick={mergeInto} />
      <IconButton icon="delete" label="Delete collection" color={confirmDelete ? 'var(--color-fav)' : 'var(--color-on-surface)'} onclick={del} />
    {/if}
  </div>
  {/if}

  <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-[calc(110px+env(safe-area-inset-bottom))]">
    <div class="flex flex-col gap-2.5 px-2 pt-1 pb-5">
      {#if view.smart}
        <div class="flex items-center gap-1.5 text-[13px] font-medium text-primary"><Icon name="auto_awesome" size={16} /><span>Smart group</span></div>
      {/if}
      {#if editing}
        <input
          bind:value={draft}
          use:focus
          onblur={commitRename}
          onkeydown={(e) => e.key === 'Enter' && commitRename()}
          class="w-full rounded-xl border-0 bg-surface-2 px-2 py-1 text-[30px] leading-[1.15] font-semibold tracking-[-0.02em] text-on-surface outline-none"
        />
      {:else}
        <button
          type="button"
          onclick={startRename}
          class="flex items-center gap-2 border-0 bg-transparent p-0 text-left text-[30px] leading-[1.15] font-semibold tracking-[-0.02em] text-on-surface"
          class:cursor-default={view.smart}
          aria-label={view.smart ? undefined : `Rename “${view.name}”`}
        >
          <span class="min-w-0 break-words">{view.name}</span>
          {#if !view.smart}<span class="flex-none text-outline"><Icon name="edit" size={20} /></span>{/if}
        </button>
      {/if}
      <div class="text-sm text-on-variant">
        {view.sub}{#if offState.can} · <span style:color={offState.have === offState.can ? 'var(--color-primary)' : undefined}>{num(offState.have)}/{num(offState.can)} offline</span>{/if}
      </div>
      {#if !view.smart}
        {#if noteOpen}
          <textarea
            bind:value={noteDraft}
            use:focus
            onblur={commitNote}
            onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), commitNote())}
            rows="3"
            placeholder="Notes for this scene – idea, next steps, prompts to try…"
            class="w-full resize-y rounded-2xl border-0 bg-surface-2 px-3.5 py-2.5 text-sm leading-normal text-on-surface outline-none select-text placeholder:text-outline"
          ></textarea>
        {:else if view.note}
          <button type="button" onclick={openNote} class="border-0 bg-transparent p-0 text-left text-sm leading-normal whitespace-pre-wrap text-on-variant">{view.note}</button>
        {/if}
        <div class="flex flex-wrap gap-2 pt-1">
          <button type="button" onclick={addItems} class="flex h-9 items-center gap-1.5 rounded-[18px] border-0 bg-primary-container pr-4 pl-3 text-[13px] font-semibold text-on-primary-container">
            <Icon name="add" size={18} /><span>Add items</span>
          </button>
          {#if !noteOpen && !view.note}
            <button type="button" onclick={openNote} class="flex h-9 items-center gap-1.5 rounded-[18px] border border-outline bg-transparent pr-4 pl-3 text-[13px] font-medium text-on-variant">
              <Icon name="edit_note" size={18} /><span>Add note</span>
            </button>
          {/if}
        </div>
      {/if}
      {#if view.smart}
        <div class="flex flex-col gap-3 pt-1">
          <div class="flex flex-wrap gap-1.5">
            {#each view.kw as k (k)}
              <span class="flex h-7 items-center rounded-lg border border-outline-variant px-2.5 text-[13px] text-on-variant">{k}</span>
            {/each}
          </div>
          <button
            type="button"
            onclick={save}
            class="flex h-10 items-center gap-2 self-start rounded-[20px] border-0 bg-primary-container pr-[18px] pl-3.5 text-sm font-semibold text-on-primary-container"
          >
            <Icon name="bookmark_add" size={18} /><span>Save as collection</span>
          </button>
        </div>
      {/if}
    </div>
    {#if view.its.length}
      <TileGrid items={view.its} selectable={!view.smart} />
    {:else}
      <div class="px-6 py-12 text-center text-sm text-outline">Empty. Add items from the library or an asset's detail page.</div>
    {/if}
  </div>
</div>
