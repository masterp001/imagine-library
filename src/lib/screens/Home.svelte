<script lang="ts">
  import { app, type Lite } from '../app.svelte';
  import ChainRow from '../components/ChainRow.svelte';
  import Icon from '../components/Icon.svelte';
  import Media from '../components/Media.svelte';
  import { ago, EMPTY_STRIPE, num } from '../format';
  import { offline } from '../offline.svelte';
  import { sortByTime } from '../views';

  /**
   * Home: what you're working on. Requests waiting for review, new items, scenes that still
   * need their clip, the chains that grew last, your projects and the state of the backup.
   */
  const DAY = 86_400_000;

  // ---- new since last look ----
  const newest = $derived(app.lite.reduce((m, l) => Math.max(m, l.createdAt), 0));
  const cut = $derived(app.settings.seenAt ?? newest - 2 * DAY);
  const fresh = $derived.by(() => {
    const c = cut, lite = app.lite;
    return app.scan(() => sortByTime(lite.filter((l) => l.createdAt > c && l.ref.pick !== 'reject'), true) as Lite[], 'struct', 'pick');
  });
  const freshShown = $derived(fresh.slice(0, 24).map((l) => l.ref));
  function markSeen() {
    app.settings.seenAt = Math.max(newest, Date.now());
    app.say('Marked as seen');
  }
  function openLibrary() {
    app.settings.view = 'date';
    app.tab('library');
  }

  // ---- scenes waiting for a clip ----
  const openScenes = $derived(
    app.colls.flatMap((p) =>
      (p.scenes ?? [])
        .map((sc, n) => ({ p, sc, n }))
        .filter((x) => !x.sc.video)
        .map((x) => ({ ...x, start: x.sc.start ? app.byId.get(x.sc.start) : undefined, ready: app.sceneCandidates(x.sc).length }))
    )
  );

  // ---- chains that grew last ----
  const growing = $derived(app.recentChains.map((s) => ({ ...s, live: (s.items as Lite[]).map((l) => l.ref) })));

  // ---- projects (newest first) ----
  const projects = $derived(
    [...app.colls]
      .reverse()
      .slice(0, 10)
      .map((c) => {
        const its = app.collItems(c.id).filter((i) => i.pick !== 'reject');
        return { c, count: its.length, cover: its[0], clips: app.filmClips(c).length };
      })
  );

  // ---- backup ----
  const eligible = $derived(offline.eligible(app.items).length);
  const have = $derived(app.items.reduce((n, i) => n + (offline.files[i.id] ? 1 : 0), 0));

  function openProject(id: string, tab: 'assets' | 'story' = 'assets') {
    app.nav('collection', { coll: id, tab });
  }
</script>

{#snippet head(title: string, sub: string, action?: { label: string; run: () => void })}
  <div class="flex items-end gap-3 px-1">
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="text-[17px] leading-tight font-medium tracking-[-0.01em]">{title}</span>
      {#if sub}<span class="text-[12px] text-outline">{sub}</span>{/if}
    </div>
    {#if action}
      <button type="button" onclick={action.run} class="h-8 flex-none rounded-full border border-outline-variant bg-transparent px-3 text-[12px] font-medium text-on-variant">{action.label}</button>
    {/if}
  </div>
{/snippet}

<div class="flex min-h-0 flex-1 flex-col">
  <div class="mx-auto flex w-full max-w-[1132px] flex-none flex-col px-4 pt-2 pb-3">
    <h1 class="m-0 text-[22px] leading-tight font-medium tracking-[-0.02em]">Home</h1>
    <div class="text-[12px] text-on-variant">
      {num(app.lite.length)} items · {num(app.colls.length)} project{app.colls.length === 1 ? '' : 's'}{app.rejectedCount ? ` · ${num(app.rejectedCount)} rejected` : ''}
    </div>
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(120px+env(safe-area-inset-bottom))] lg:pb-12">
    <div class="mx-auto flex max-w-[1100px] flex-col gap-8">
      {#if app.items.length === 0}
        <div class="flex flex-col items-center gap-3 rounded-3xl bg-surface-1 px-8 py-12 text-center">
          <span class="text-base font-medium">Your library is empty</span>
          <span class="text-sm text-outline">Import your Grok Imagine export or run live sync.</span>
          <div class="mt-2 flex gap-2">
            <button type="button" onclick={() => app.tab('sync')} class="h-10 rounded-full border-0 bg-primary px-5 text-sm font-medium text-on-primary">Import</button>
            <button type="button" onclick={() => app.loadDemo()} class="h-10 rounded-full border border-outline-variant bg-transparent px-5 text-sm font-medium text-on-surface">Load demo</button>
          </div>
        </div>
      {/if}

      <!-- review + backup -->
      <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          onclick={() => app.nav('review')}
          class="flex items-center gap-3.5 rounded-3xl border-0 p-4 text-left {app.reviewQueue.length ? 'bg-on-surface text-surface' : 'bg-surface-1 text-on-surface'}"
        >
          <span class="flex h-11 w-11 flex-none items-center justify-center rounded-full {app.reviewQueue.length ? 'bg-[rgba(0,0,0,0.08)]' : 'bg-surface-3'}"><Icon name="rate_review" size={24} /></span>
          <span class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="text-[15px] font-medium">{app.reviewQueue.length ? `${num(app.reviewQueue.length)} request${app.reviewQueue.length === 1 ? '' : 's'} to review` : 'Nothing to review'}</span>
            <span class="text-[12px] {app.reviewQueue.length ? 'opacity-70' : 'text-outline'}">Keep the best take, reject the rest</span>
          </span>
          <Icon name="chevron_right" size={22} />
        </button>
        <button type="button" onclick={() => app.tab('offline')} class="flex items-center gap-3.5 rounded-3xl border-0 bg-surface-1 p-4 text-left text-on-surface">
          <span class="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-surface-3"><Icon name={eligible && have >= eligible ? 'offline_pin' : 'inventory_2'} size={24} /></span>
          <span class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="text-[15px] font-medium">{num(have)} of {num(eligible)} backed up</span>
            <span class="truncate text-[12px] text-outline">
              {app.goneItems.length ? `${num(app.goneItems.length)} deleted on Grok, kept here` : offline.running ? 'Downloading…' : eligible > have ? `${num(eligible - have)} not on this device yet` : 'Everything is on this device'}
            </span>
          </span>
          <Icon name="chevron_right" size={22} />
        </button>
      </div>

      <!-- new -->
      {#if fresh.length}
        <section class="flex flex-col gap-3">
          {@render head(`New · ${num(fresh.length)}`, app.settings.seenAt ? `since ${ago(app.settings.seenAt)}` : 'last two days', { label: 'Mark seen', run: markSeen })}
          <div class="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {#each freshShown as it (it.id)}
              <button
                type="button"
                onclick={() => app.nav('detail', { cur: it.id, seq: fresh.map((l) => l.id) })}
                class="relative h-[120px] flex-none overflow-hidden rounded-2xl border-0 bg-surface-2 p-0"
                style:width="{Math.round(120 * Math.min(2, Math.max(0.5, it.w / it.h)))}px"
              >
                <Media item={it} radius={16} />
                {#if it.kind === 'video'}<span class="absolute top-1.5 right-1.5 text-white"><Icon name="play_circle" size={18} fill /></span>{/if}
              </button>
            {/each}
            {#if fresh.length > freshShown.length}
              <button type="button" onclick={openLibrary} class="flex h-[120px] w-[96px] flex-none flex-col items-center justify-center gap-1 rounded-2xl border border-outline-variant bg-transparent text-[12px] text-on-variant">
                <Icon name="photo_library" size={22} />+{num(fresh.length - freshShown.length)}
              </button>
            {/if}
          </div>
        </section>
      {/if}

      <!-- scenes waiting for a clip -->
      {#if openScenes.length}
        <section class="flex flex-col gap-3">
          {@render head('Scenes without a clip', `${openScenes.length} in your storyboards`)}
          <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {#each openScenes.slice(0, 8) as s (s.sc.id)}
              <button type="button" onclick={() => openProject(s.p.id, 'story')} class="flex flex-col gap-2 rounded-2xl border-0 bg-surface-1 p-1.5 pb-2.5 text-left text-on-surface">
                <div class="relative aspect-video overflow-hidden rounded-xl" style:background={EMPTY_STRIPE}>
                  {#if s.start}<Media item={s.start} radius={12} />{/if}
                  {#if s.ready}
                    <span class="absolute right-1.5 bottom-1.5 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-on-primary">{s.ready} clip{s.ready === 1 ? '' : 's'} ready</span>
                  {/if}
                </div>
                <span class="flex flex-col px-1">
                  <span class="truncate text-[13px] font-medium">Scene {s.n + 1} · {s.p.name}</span>
                  <span class="truncate text-[12px] text-outline">{s.sc.prompt || (s.start ? 'No video prompt yet' : 'No start frame yet')}</span>
                </span>
              </button>
            {/each}
          </div>
        </section>
      {/if}

      <!-- chains -->
      {#if growing.length}
        <section class="flex flex-col gap-4">
          {@render head('Chains that grew last', '', { label: 'All chains', run: () => ((app.settings.view = 'chains'), (app.settings.chainSort = 'recent'), app.tab('library')) })}
          {#each growing as g (g.key)}
            <div class="flex flex-col gap-1.5">
              <div class="flex flex-col px-1">
                <span class="line-clamp-1 text-[14px] font-medium">{g.title}</span>
                <span class="text-[12px] text-outline">{g.sub}</span>
              </div>
              <ChainRow items={g.live} size={110} seq={() => g.live.map((i) => i.id)} />
            </div>
          {/each}
        </section>
      {/if}

      <!-- projects -->
      <section class="flex flex-col gap-3">
        {@render head('Projects', app.colls.length ? `${num(app.colls.length)} total` : 'Group assets into a project, plan scenes, make a film', { label: 'All projects', run: () => app.tab('collections') })}
        {#if projects.length}
          <div class="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4">
            {#each projects as p (p.c.id)}
              <button type="button" onclick={() => openProject(p.c.id)} class="flex w-[150px] flex-none flex-col gap-2 border-0 bg-transparent p-0 text-left text-on-surface">
                <div class="relative aspect-square overflow-hidden rounded-2xl" style:background={EMPTY_STRIPE}>
                  {#if p.cover}<Media item={p.cover} radius={16} />{/if}
                  {#if p.c.scenes?.length}
                    <span class="absolute right-1.5 bottom-1.5 flex items-center gap-1 rounded-full bg-[rgba(0,0,0,0.72)] px-2 py-0.5 text-[11px] font-medium text-white">
                      <Icon name="theaters" size={13} />{p.clips}/{p.c.scenes.length}
                    </span>
                  {/if}
                </div>
                <span class="flex flex-col px-0.5">
                  <span class="truncate text-[13px] font-medium">{p.c.name}</span>
                  <span class="text-[12px] text-outline">{num(p.count)} items</span>
                </span>
              </button>
            {/each}
          </div>
        {/if}
      </section>
    </div>
  </div>
</div>
