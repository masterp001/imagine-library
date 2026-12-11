<script lang="ts">
  import { app } from '../app.svelte';
  import Icon from '../components/Icon.svelte';
  import IconButton from '../components/IconButton.svelte';
  import TileGrid from '../components/TileGrid.svelte';
  import Storyboard from '../components/Storyboard.svelte';
  import { num } from '../format';
  import { offline } from '../offline.svelte';
  import { findGroup } from '../views';

  const view = $derived.by(() => {
    // Conversation / chain opened from the detail view (read-only).
    if (/^(c|ch):/.test(app.coll)) {
      const g = findGroup(app.visible, app.coll);
      const kind = app.coll.startsWith('ch:') ? 'Chain' : 'Conversation';
      return { smart: true, name: g?.title ?? kind, kw: [] as string[], its: g?.items ?? [], sub: `${kind} · ${g?.sub ?? 'no items'}`, note: '', scenes: 0 };
    }
    const c = app.colls.find((x) => x.id === app.coll);
    const its = c ? app.collItems(c.id) : [];
    const vids = its.filter((i) => i.kind === 'video').length;
    const kept = its.filter((i) => i.pick !== 'reject');
    const rej = its.length - kept.length;
    return {
      smart: false,
      name: c?.name ?? 'Project',
      kw: [] as string[],
      its: kept,
      all: its,
      sub: `${kept.length} items · ${vids} video${vids === 1 ? '' : 's'}${rej ? ` · ${rej} rejected hidden` : ''}`,
      note: c?.note ?? '',
      scenes: c?.scenes?.length ?? 0
    };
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
    app.say(`Saved “${view.name}” as a project`);
  }
  function del() {
    if (!confirmDelete) {
      confirmDelete = true;
      app.say('Tap delete again to remove this project (its assets stay in the library)');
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
      <IconButton icon="merge" label="Merge into another project" color="var(--color-on-surface)" onclick={mergeInto} />
      <IconButton icon="delete" label="Delete project" color={confirmDelete ? 'var(--color-fav)' : 'var(--color-on-surface)'} onclick={del} />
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
          class="w-full rounded-xl border-0 bg-surface-2 px-2 py-1 text-[24px] leading-[1.2] font-medium tracking-[-0.02em] text-on-surface outline-none"
        />
      {:else}
        <button
          type="button"
          onclick={startRename}
          class="flex items-center gap-2 border-0 bg-transparent p-0 text-left text-[24px] leading-[1.2] font-medium tracking-[-0.02em] text-on-surface"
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
            placeholder="Notes for this project – idea, next steps, prompts to try…"
            class="w-full resize-y rounded-2xl border-0 bg-surface-2 px-3.5 py-2.5 text-sm leading-normal text-on-surface outline-none select-text placeholder:text-outline"
          ></textarea>
        {:else if view.note}
          <button type="button" onclick={openNote} class="border-0 bg-transparent p-0 text-left text-sm leading-normal whitespace-pre-wrap text-on-variant">{view.note}</button>
        {/if}
        <div class="flex flex-wrap gap-2 pt-1">
          <button type="button" onclick={addItems} class="flex h-9 items-center gap-1.5 rounded-full border-0 bg-primary-container pr-4 pl-3 text-[13px] font-medium text-on-primary-container">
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
            class="flex h-10 items-center gap-2 self-start rounded-full border-0 bg-primary-container pr-[18px] pl-3.5 text-sm font-medium text-on-primary-container"
          >
            <Icon name="bookmark_add" size={18} /><span>Save as project</span>
          </button>
        </div>
      {/if}
    </div>
    {#if !view.smart && !selecting}
      <div class="px-2 pb-4">
        <div class="flex w-max gap-0.5 rounded-full bg-surface-2 p-[3px]" role="tablist" aria-label="Project">
          {#each [['assets', `Assets · ${num(view.its.length)}`], ['story', `Storyboard · ${view.scenes}`]] as [k, l] (k)}
            <button
              type="button"
              role="tab"
              aria-selected={app.projectTab === k}
              onclick={() => (app.projectTab = k as 'assets' | 'story')}
              class="flex h-8 items-center rounded-full border-0 px-3.5 text-[13px] font-medium whitespace-nowrap"
              style:background={app.projectTab === k ? 'var(--color-surface-4)' : 'transparent'}
              style:color={app.projectTab === k ? 'var(--color-on-surface)' : 'var(--color-outline)'}
            >{l}</button>
          {/each}
        </div>
      </div>
    {/if}
    {#if !view.smart && app.projectTab === 'story' && !selecting}
      <div class="mx-auto max-w-[860px] px-1"><Storyboard /></div>
    {:else if view.its.length}
      <TileGrid items={view.its} selectable={!view.smart} />
    {:else}
      <div class="px-6 py-12 text-center text-sm text-outline">Empty. Add items from the library or an asset's detail page.</div>
    {/if}
  </div>
</div>
