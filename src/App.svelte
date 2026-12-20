<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from './lib/app.svelte';
  import Icon from './lib/components/Icon.svelte';
  import Media from './lib/components/Media.svelte';
  import Sheet from './lib/components/Sheet.svelte';
  import { EMPTY_STRIPE } from './lib/format';
  import type { IconName } from './lib/icons';
  import Collections from './lib/screens/Collections.svelte';
  import CollectionView from './lib/screens/CollectionView.svelte';
  import AssetPicker from './lib/components/AssetPicker.svelte';
  import FilmPlayer from './lib/components/FilmPlayer.svelte';
  import Detail from './lib/screens/Detail.svelte';
  import Home from './lib/screens/Home.svelte';
  import Review from './lib/screens/Review.svelte';
  import Library from './lib/screens/Library.svelte';
  import Offline from './lib/screens/Offline.svelte';
  import { offline } from './lib/offline.svelte';
  import { sync } from './lib/sync.svelte';
  import Search from './lib/screens/Search.svelte';
  import Sync from './lib/screens/Sync.svelte';
  import type { Screen } from './lib/types';

  onMount(async () => {
    await app.init();
    await offline.init();
    if (offline.settings.auto) offline.start();
    sync.autoStart();
  });



  const TABS: [Screen, string, IconName][] = [
    ['home', 'Home', 'home'],
    ['library', 'Library', 'photo_library'],
    ['search', 'Search', 'search'],
    ['collections', 'Projects', 'movie_edit'],
    ['offline', 'Backup', 'download_for_offline'],
    ['sync', 'Import', 'sync']
  ];

  const selectBar = $derived(app.selecting && ['library', 'collection', 'collections'].includes(app.screen));
  const showNav = $derived(!selectBar && (app.wide || ['home', 'library', 'search', 'collections', 'offline', 'sync'].includes(app.screen)));
  // Text-heavy screens stay readable on a wide window.

  /**
   * The detail view opens as a layer over the screen it came from, which stays
   * mounted underneath — so going back keeps its scroll position and state.
   */
  const base = $derived(app.baseScreen);
  const narrow = $derived(['search', 'offline', 'sync'].includes(base));

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || (e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
    if (app.screen === 'detail' || app.screen === 'collection' || app.screen === 'review' || app.sheet || app.pasteOpen || app.picker || app.playing || app.assetPick || app.selecting) app.back();
  }
  const sel = $derived(app.selected);

  function groupSelection() {
    if (!sel.length) return app.say('Select items first');
    const name = `Group ${app.colls.length + 1}`;
    const ids = [...sel];
    const id = app.newCollection(name, ids);
    app.sheet = false;
    app.selecting = false;
    app.selected = [];
    app.nav('collection', { coll: id });
    app.say(`Created “${name}” with ${ids.length} items`);
  }

  type Bulk = { icon: IconName; label: string; run: () => void; danger?: boolean };
  const need = (n = 1) => (sel.length >= n ? true : (app.say(n > 1 ? `Select at least ${n}` : 'Select items first'), false));
  const collName = (id: string) => app.colls.find((c) => c.id === id)?.name ?? 'project';

  /** Inside a collection: remove / move / add to other / save. */
  const inCollBulk: Bulk[] = [
    {
      icon: 'do_not_disturb_on',
      label: 'Remove',
      run: () => {
        if (!need()) return;
        const n = sel.length;
        app.removeFromCollection(app.coll, [...sel]);
        app.back();
        app.say(`Removed ${n} from ${collName(app.coll)}`);
      }
    },
    {
      icon: 'drive_file_move',
      label: 'Move to',
      run: () => {
        if (!need()) return;
        const ids = [...sel];
        const from = app.coll;
        app.openPicker({
          title: `Move ${ids.length} to`,
          exclude: [from],
          allowNew: true,
          run: (to) => {
            app.moveItems(from, to, ids);
            app.back(2);
            app.say(`Moved ${ids.length} to ${collName(to)}`);
          }
        });
      }
    },
    { icon: 'library_add', label: 'Add to', run: () => need() && app.openSheet() },
    { icon: 'download_2', label: 'Save', run: () => need() && offline.exportItems([...sel], collName(app.coll)) }
  ];

  /** Collections overview: merge / delete whole collections. */
  let confirmDel = $state(false);
  const collsBulk: Bulk[] = [
    {
      icon: 'merge',
      label: 'Merge',
      run: () => {
        if (!need(2)) return;
        const [target, ...rest] = sel;
        const name = collName(target);
        const n = app.mergeCollections(target, rest);
        app.back();
        app.say(`Merged ${rest.length + 1} projects into “${name}” · ${n} items`);
      }
    },
    {
      icon: 'delete',
      label: 'Delete',
      danger: true,
      run: () => {
        if (!need()) return;
        if (!confirmDel) {
          confirmDel = true;
          app.say(`Tap Delete again to remove ${sel.length} project${sel.length === 1 ? '' : 's'} (items stay in the library)`);
          setTimeout(() => (confirmDel = false), 3000);
          return;
        }
        confirmDel = false;
        const n = sel.length;
        app.deleteCollections([...sel]);
        app.back();
        app.say(`Deleted ${n} project${n === 1 ? '' : 's'}`);
      }
    }
  ];

  const libBulk: Bulk[] = [
    { icon: 'library_add', label: 'Add to', run: () => (sel.length ? app.openSheet() : app.say('Select items first')) },
    { icon: 'create_new_folder', label: 'Group', run: groupSelection },
    {
      icon: 'favorite',
      label: 'Favorite',
      run: () => {
        if (!sel.length) return app.say('Select items first');
        app.patch(sel, () => ({ fav: true }));
        app.say(`${sel.length} added to favorites`);
      }
    },
    {
      icon: 'download_2',
      label: 'Save',
      run: () => {
        if (!sel.length) return app.say('Select items first');
        offline.exportItems([...sel], 'Selection');
      }
    },
    {
      icon: 'link',
      label: 'Links',
      run: () => {
        if (!sel.length) return app.say('Select items first');
        app.copy(sel.map((id) => app.byId.get(id)?.grokUrl).filter(Boolean).join('\n'), `${sel.length} Grok links copied`);
      }
    }
  ];

  const bulk = $derived(app.screen === 'collections' ? collsBulk : app.screen === 'collection' ? inCollBulk : libBulk);

  // Collection lists in sheets: with many (auto-grouped) collections, search + show the
  // first 50 matches instead of rendering hundreds of rows with thumbnails.
  const LIST_MAX = 50;
  let collQuery = $state('');
  $effect(() => {
    if (app.sheet || app.picker) collQuery = '';
  });
  const matches = (name: string) => !collQuery.trim() || name.toLowerCase().includes(collQuery.trim().toLowerCase());
  const pickAll = $derived(app.picker ? app.colls.filter((c) => !app.picker!.exclude.includes(c.id) && matches(c.name)) : []);
  const pickColls = $derived(
    pickAll.slice(0, LIST_MAX).map((c) => {
      const its = app.collItems(c.id);
      return { ...c, count: its.length, first: its[0] };
    })
  );
  function pick(id: string) {
    app.picker?.run(id);
  }
  function pickNew() {
    pick(app.newCollection(app.picker?.newName?.trim() || `Project ${app.colls.length + 1}`));
  }

  const sheetAll = $derived(app.sheet ? app.colls.filter((c) => matches(c.name)) : []);
  const sheetColls = $derived(
    sheetAll.slice(0, LIST_MAX).map((c) => {
      const its = app.collItems(c.id);
      const all = sel.length > 0 && sel.every((id) => app.byId.get(id)?.colls.includes(c.id));
      return { ...c, count: its.length, first: its[0], all };
    })
  );

  function toggleColl(id: string, name: string, all: boolean) {
    app.patch(sel, (i) => ({ colls: all ? i.colls.filter((x) => x !== id) : [...new Set([...i.colls, id])] }));
    app.say(all ? `Removed from ${name}` : `Added ${sel.length} to ${name}`);
  }

  let pasteText = $state('');
  async function doPaste() {
    const t = pasteText;
    if (!t.trim()) return app.say('Paste the export JSON first');
    app.back();
    pasteText = '';
    await app.importText(t, 'Pasted text');
    if (offline.settings.auto) offline.start();
  }

  const toastBottom = $derived(selectBar ? 100 : app.wide || ['detail', 'collection', 'review'].includes(app.screen) ? 28 : 116);
</script>

<svelte:window onkeydown={onKey} />

<div class="relative mx-auto flex h-dvh max-w-[520px] flex-col overflow-hidden bg-surface pt-safe select-none sm:shadow-[0_0_0_1px_#2e3238] lg:max-w-none lg:pl-[236px] lg:shadow-none">
  <div class="flex min-h-0 flex-1 flex-col {narrow ? 'lg:mx-auto lg:w-full lg:max-w-[780px]' : ''}" inert={app.screen === 'detail'} aria-hidden={app.screen === 'detail'}>
  {#if !app.ready}
    <div class="flex flex-1 items-center justify-center text-outline">Loading…</div>
  {:else}
    <!-- The library stays mounted across tabs: rebuilding ~14k items' groups and the tiles on every
         tab switch was the slowest thing on phones. Hidden, it costs nothing to paint. -->
    <div class="min-h-0 flex-1 flex-col {base === 'library' ? 'flex' : 'hidden'}"><Library /></div>
  {/if}
  {#if app.ready && base === 'home'}
    <Home />
  {:else if app.ready && base === 'search'}
    <Search />
  {:else if base === 'collections'}
    <Collections />
  {:else if base === 'collection'}
    <CollectionView />
  {:else if app.ready && base === 'review'}
    <Review />
  {:else if base === 'offline'}
    <Offline />
  {:else if base === 'sync'}
    <Sync />
  {/if}
  </div>

  {#if app.ready && app.screen === 'detail'}
    <div class="absolute inset-0 z-[4] flex flex-col bg-surface pt-safe lg:left-[236px]">
      <Detail />
    </div>
  {/if}

  {#if showNav}
    <nav class="absolute right-0 bottom-0 left-0 z-5 flex border-t border-outline-variant bg-void px-2 pt-2 pb-[max(env(safe-area-inset-bottom),12px)] lg:top-0 lg:right-auto lg:w-[236px] lg:flex-col lg:gap-1 lg:border-t-0 lg:border-r lg:bg-surface-1 lg:px-[18px] lg:pt-[26px]">
      <!-- Desktop sidebar: wordmark -->
      <div class="mb-7 hidden items-center gap-2.5 px-1.5 lg:flex">
        <span class="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-primary text-[15px] font-semibold text-on-primary">i</span>
        <span class="text-[19px] font-semibold tracking-[-0.035em] text-on-surface">imagine library</span>
      </div>
      {#each TABS as [k, l, ic] (k)}
        {@const on = app.screen === k}
        <button
          type="button"
          onclick={() => app.tab(k)}
          aria-current={on ? 'page' : undefined}
          class="flex flex-1 flex-col items-center gap-1 border-0 bg-transparent transition-[background,color] duration-150 lg:flex-none lg:flex-row lg:gap-3 lg:rounded-[10px] lg:px-3 lg:py-[9px] {on ? 'lg:bg-primary lg:text-on-primary!' : 'lg:hover:bg-surface-3'}"
          style:color={on ? 'var(--color-on-surface)' : 'var(--color-outline)'}
        >
          <span
            class="relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-150 lg:h-auto lg:w-auto lg:bg-transparent! lg:text-inherit!"
            style:background={on ? 'var(--color-primary)' : 'transparent'}
            style:color={on ? 'var(--color-on-primary)' : undefined}
          >
            <Icon name={ic} size={22} fill={on} weight={on ? 400 : 300} />
            {#if k === 'offline' && offline.running && !offline.paused}
              <span class="absolute top-0.5 right-3 h-2 w-2 animate-pulse rounded-full bg-accent lg:-top-0.5 lg:-right-1"></span>
            {/if}
          </span>
          <span class="text-[11px] font-medium lg:text-[14px] {on ? 'lg:font-semibold' : 'lg:text-on-variant'}">{l}</span>
        </button>
      {/each}
      {#if offline.canLogin}
        <!-- Desktop sidebar: Grok sign-in status, always visible. -->
        <button
          type="button"
          onclick={() => (offline.grokIn ? app.tab('offline') : offline.grokLogin())}
          class="mt-auto mb-6 hidden items-center gap-3 rounded-[10px] border px-3 py-[9px] text-left lg:flex {offline.grokIn ? 'border-outline-variant bg-transparent text-on-variant' : 'border-transparent bg-primary text-on-primary'}"
          aria-label={offline.grokIn ? 'Signed in to Grok' : 'Sign in to Grok'}
          title={offline.grokIn ? 'Signed in to Grok – open account settings' : 'Sign in to Grok'}
        >
          <span class="relative flex">
            <Icon name="account_circle" size={22} />
            {#if offline.grokIn}<span class="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface-1 bg-ok"></span>{/if}
          </span>
          <span class="flex flex-col">
            <span class="text-[13.5px] font-semibold">{offline.grokIn ? 'Grok' : 'Sign in to Grok'}</span>
            {#if offline.grokIn}<span class="text-[11.5px] text-dim">Online</span>{/if}
          </span>
        </button>
      {/if}
    </nav>
  {/if}

  {#if selectBar}
    <div class="absolute right-0 bottom-0 left-0 z-5 flex border-t border-outline-variant bg-surface-1 px-2 pt-2.5 lg:left-[236px] lg:justify-center lg:gap-6 pb-[max(env(safe-area-inset-bottom),20px)] [animation:sheet-up_180ms_ease-out]">
      {#each bulk as b (b.label)}
        <button
          type="button"
          onclick={b.run}
          class="flex flex-1 flex-col items-center gap-1.5 border-0 bg-transparent pt-1 lg:max-w-[110px]"
          style:color={b.danger && confirmDel ? 'var(--color-fav)' : 'var(--color-on-surface)'}
        >
          <Icon name={b.icon} size={24} />
          <span class="text-xs font-medium">{b.label}</span>
        </button>
      {/each}
    </div>
  {/if}

  {#if app.sheet}
    <Sheet onclose={() => app.back()}>
      <div class="px-6 pb-3 text-[17px] font-semibold tracking-[-0.02em]">{sel.length === 1 ? 'Add to project' : `Add ${sel.length} to project`}</div>
      {@render collSearch(sheetAll.length)}
      {#each sheetColls as c (c.id)}
        <button
          type="button"
          onclick={() => toggleColl(c.id, c.name, c.all)}
          class="state-layer flex items-center gap-3.5 border-0 bg-transparent px-6 py-2 text-left text-on-surface"
        >
          <div class="relative h-11 w-11 flex-none overflow-hidden rounded-xl" style:background={EMPTY_STRIPE}>
            {#if c.first}<Media item={c.first} radius={12} />{/if}
          </div>
          <div class="flex flex-1 flex-col gap-0.5">
            <span class="text-[15px] font-medium">{c.name}</span>
            <span class="text-[13px] text-outline">{c.count} items</span>
          </div>
          <span style:color={c.all ? 'var(--color-primary)' : 'var(--color-outline)'}>
            <Icon name={c.all ? 'check_box' : 'check_box_outline_blank'} size={24} fill={c.all} />
          </span>
        </button>
      {/each}
      <div class="mx-6 my-2.5 h-px bg-outline-variant"></div>
      <button
        type="button"
        onclick={groupSelection}
        class="flex items-center gap-3.5 border-0 bg-transparent px-6 py-2.5 text-[15px] font-medium text-primary"
      >
        <span class="flex h-11 w-11 items-center justify-center chip-fill rounded-full text-on-surface"><Icon name="add" size={24} /></span>
        <span>New project from selection</span>
      </button>
    </Sheet>
  {/if}

  {#snippet collSearch(total: number)}
    {#if app.colls.length > 12}
      <div class="px-6 pb-2">
        <input
          type="search"
          bind:value={collQuery}
          placeholder="Search {app.colls.length} projects"
          class="h-10 w-full rounded-[20px] border-0 bg-surface-2 px-4 text-sm text-on-surface outline-none select-text placeholder:text-outline"
        />
        {#if total > LIST_MAX}<div class="px-1 pt-1.5 text-xs text-outline">Showing {LIST_MAX} of {total} – search to narrow</div>{/if}
      </div>
    {/if}
  {/snippet}

  <AssetPicker />
  <FilmPlayer />

  {#if app.picker}
    <Sheet onclose={() => app.back()}>
      <div class="px-6 pb-3 text-[17px] font-semibold tracking-[-0.02em]">{app.picker.title}</div>
      {@render collSearch(pickAll.length)}
      {#each pickColls as c (c.id)}
        <button type="button" onclick={() => pick(c.id)} class="state-layer flex items-center gap-3.5 border-0 bg-transparent px-6 py-2 text-left text-on-surface">
          <div class="relative h-11 w-11 flex-none overflow-hidden rounded-xl" style:background={EMPTY_STRIPE}>
            {#if c.first}<Media item={c.first} radius={12} />{/if}
          </div>
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="truncate text-[15px] font-medium">{c.name}</span>
            <span class="text-[13px] text-outline">{c.count} items</span>
          </div>
        </button>
      {:else}
        <div class="px-6 py-2 text-sm text-outline">No other projects yet.</div>
      {/each}
      {#if app.picker.allowNew}
        <div class="mx-6 my-2.5 h-px bg-outline-variant"></div>
        <button type="button" onclick={pickNew} class="flex items-center gap-3.5 border-0 bg-transparent px-6 py-2.5 text-[15px] font-medium text-primary">
          <span class="flex h-11 w-11 items-center justify-center chip-fill rounded-full text-on-surface"><Icon name="add" size={24} /></span>
          <span>New project</span>
        </button>
      {/if}
    </Sheet>
  {/if}

  {#if app.pasteOpen}
    <Sheet onclose={() => app.back()}>
      <div class="px-6 pb-1 text-[17px] font-semibold tracking-[-0.02em]">Paste export JSON</div>
      <div class="px-6 pb-3 text-sm text-outline">Long-press the field and choose Paste.</div>
      <div class="px-6">
        <textarea
          bind:value={pasteText}
          rows="8"
          placeholder={'{ "conversations": [ … ] }'}
          class="w-full resize-none rounded-2xl border-0 bg-surface-3 px-4 py-3 font-mono text-[13px] leading-normal text-on-surface outline-none select-text placeholder:text-outline"
        ></textarea>
      </div>
      <div class="flex gap-2 px-6 pt-3">
        <button type="button" onclick={() => app.back()} class="h-11 flex-1 rounded-[22px] chip-fill text-sm font-medium text-primary">Cancel</button>
        <button type="button" onclick={doPaste} class="h-11 flex-1 rounded-[22px] border-0 bg-primary text-sm font-medium text-on-primary">Import</button>
      </div>
    </Sheet>
  {/if}

  {#if app.toast}
    <div
      role="status"
      class="absolute right-4 left-4 z-20 rounded-[14px] border border-chip-border bg-surface-4 px-4 py-3.5 text-[13px] text-on-surface lg:left-auto lg:w-[400px] [animation:toast-in_160ms_ease-out]"
      style:bottom="calc({toastBottom}px + env(safe-area-inset-bottom))"
    >
      {app.toast}
    </div>
  {/if}
</div>
