<script lang="ts">
  import { app } from '../app.svelte';
  import Icon from '../components/Icon.svelte';
  import Toggle from '../components/Toggle.svelte';
  import { ago, dateTime, num } from '../format';
  import { offline } from '../offline.svelte';
  import { sync } from '../sync.svelte';
  import { mediaErrors } from '../mediaErrors.svelte';

  sync.init();
  const missingDetails = $derived(sync.available ? sync.missingDetails().length : 0);

  let fileInput = $state<HTMLInputElement>();
  let confirmClear = $state(false);

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      const text = await f.text();
      await app.importText(text, f.name);
      if (offline.settings.auto) offline.start();
    } catch {
      app.say('Could not read that file');
    }
  }

  function clearLib() {
    if (!confirmClear) {
      confirmClear = true;
      app.say('Tap again to delete everything on this device');
      setTimeout(() => (confirmClear = false), 3000);
      return;
    }
    confirmClear = false;
    offline.removeAll().then(() => app.clearLibrary());
  }

  const steps = [
    'Request your data export from your grok.com account settings and download it.',
    'Unzip it and locate the JSON file with your Imagine generations (conversation list with asset metadata).',
    'Import the file here or paste its contents. Duplicates are merged — favorites, ratings, notes, projects and review decisions are kept.'
  ];
</script>

<input bind:this={fileInput} type="file" accept=".json,.jsonl,.txt,application/json,text/plain" class="hidden" onchange={onFile} />

<div class="flex min-h-0 flex-1 flex-col">
  <div class="flex-none px-5 py-3">
    <h1 class="m-0 text-[22px] font-medium tracking-[-0.02em]">Import &amp; settings</h1>
  </div>
  <div class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-[calc(120px+env(safe-area-inset-bottom))] lg:pb-12">
    {#if sync.available}
      <div class="flex flex-col gap-4 rounded-[28px] bg-surface-3 p-5">
        <div class="flex items-center gap-3.5">
          <div class="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-surface-3 text-on-surface">
            <span class={sync.running ? 'animate-spin' : ''}><Icon name="sync" size={26} /></span>
          </div>
          <div class="flex min-w-0 flex-col gap-0.5">
            <span class="text-[17px] font-medium">Live sync with Grok</span>
            <span class="truncate text-[13px] text-on-variant">
              {#if sync.running}
                {sync.note}
              {:else if !offline.grokIn}
                Sign in to Grok to fetch new creations directly
              {:else if sync.settings.lastSync}
                Last sync {ago(sync.settings.lastSync)} · {sync.settings.lastAdded} new
              {:else}
                Fetches new creations straight from grok.com
              {/if}
            </span>
          </div>
        </div>
        {#if sync.note && !sync.running}
          <div class="text-[13px] leading-normal text-fav">{sync.note}</div>
        {/if}
        {#if sync.assetsNote && !sync.running}
          <div class="text-[13px] leading-normal text-on-variant">{sync.assetsNote}</div>
        {/if}
        {#if sync.detailsRunning}
          <div class="flex items-center gap-3">
            <div class="flex min-w-0 flex-1 flex-col gap-1.5">
              <span class="text-[13px] text-on-variant">Asset details · {num(sync.detailsDone)} / {num(sync.detailsTotal)}</span>
              <div class="h-1 overflow-hidden rounded-sm bg-outline-variant">
                <div class="h-full bg-primary transition-[width] duration-200" style:width="{sync.detailsTotal ? Math.round((sync.detailsDone / sync.detailsTotal) * 100) : 0}%"></div>
              </div>
            </div>
            <button type="button" onclick={() => sync.stopDetails()} class="h-9 rounded-[18px] border border-outline bg-transparent px-3.5 text-sm font-medium text-on-variant">Stop</button>
          </div>
        {:else if missingDetails && !sync.running}
          <button
            type="button"
            onclick={() => sync.details(sync.missingDetails().map((i) => i.id))}
            class="flex h-11 items-center justify-center gap-1.5 rounded-[22px] border border-outline bg-transparent text-sm font-medium text-primary"
          >
            <Icon name="download" size={18} /><span>Fetch details for {num(missingDetails)} items</span>
          </button>
          <span class="-mt-2 text-xs leading-normal text-outline">Loads each asset's full record from Grok (prompt, type, inputs) — what grok.com/imagine/post shows. Items without a prompt come first.</span>
        {/if}
        <div class="flex gap-2">
          {#if !offline.grokIn}
            <button type="button" onclick={() => offline.grokLogin()} class="flex h-12 flex-1 items-center justify-center gap-2 rounded-3xl border-0 bg-primary text-[15px] font-medium text-on-primary">
              <Icon name="cookie" size={20} /><span>Sign in to Grok</span>
            </button>
          {:else if sync.running}
            <button type="button" onclick={() => sync.stop()} class="flex h-12 flex-1 items-center justify-center gap-2 rounded-3xl border border-outline bg-transparent text-[15px] font-medium text-on-variant">
              <Icon name="stop" size={20} /><span>Stop</span>
            </button>
          {:else}
            <button type="button" onclick={() => sync.run(false)} class="flex h-12 flex-1 items-center justify-center gap-2 rounded-3xl border-0 bg-primary text-[15px] font-medium text-on-primary">
              <Icon name="sync" size={20} /><span>Sync now</span>
            </button>
            <button type="button" onclick={() => sync.run(true)} title="Walk the whole list and refresh sizes, models and links" class="flex h-12 items-center justify-center gap-1.5 rounded-3xl border border-outline bg-transparent px-4 text-sm font-medium text-primary">
              <span>Full sync</span>
            </button>
          {/if}
        </div>
        <div class="flex flex-col">
          <div class="-mx-4">
            <Toggle label="Sync when the app opens" sub="Quietly, at most every 30 minutes" on={sync.settings.onStart} onchange={(v) => ((sync.settings.onStart = v), sync.save())} />
          </div>
          <div class="flex items-center gap-4 py-3">
            <span class="flex flex-1 flex-col gap-0.5">
              <span class="text-[15px]">What to sync</span>
              <span class="text-[13px] text-outline">Source: {sync.sourceLabel}</span>
            </span>
            <div class="flex overflow-hidden rounded-[18px] border border-outline">
              {#each [['auto', 'All'], ['liked', 'Liked']] as [v, l] (v)}
                <button
                  type="button"
                  onclick={() => ((sync.settings.mode = v as 'auto' | 'liked'), sync.resetSource())}
                  class="h-9 w-14 border-0 text-sm font-medium"
                  style:background={sync.settings.mode === v ? 'var(--color-secondary-container)' : 'transparent'}
                  style:color={sync.settings.mode === v ? 'var(--color-on-secondary-container)' : 'var(--color-on-variant)'}
                >{l}</button>
              {/each}
            </div>
          </div>
        </div>
        <span class="text-xs leading-normal text-outline">Reads your asset list (grok.com/files: uploads, conversations, inputs) and the Imagine post list, with your sign-in. It's not an official API and may change. The data export still works as a fallback.</span>
      </div>
    {/if}

    <div class="flex flex-col gap-4 rounded-[28px] bg-surface-3 p-5">
      <div class="flex items-center gap-3.5">
        <div class="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-surface-3 text-on-surface">
          <Icon name={app.demo ? 'science' : 'cloud_done'} size={26} />
        </div>
        <div class="flex flex-col gap-0.5">
          <span class="text-[17px] font-medium">{app.demo ? 'Showing demo library' : 'Library on this device'}</span>
          <span class="text-[13px] text-on-variant">
            {app.demo ? 'Import your export to replace it' : `Last import ${ago(app.lastImport)} · ${num(app.items.length)} generations`}
          </span>
        </div>
      </div>
      {#if app.importing}
        <div class="flex flex-col gap-2">
          <div class="h-1.5 overflow-hidden rounded-[3px] bg-outline-variant">
            <div class="h-full rounded-[3px] bg-primary transition-[width] duration-150 ease-linear" style:width="{app.importPct}%"></div>
          </div>
          <span class="text-[13px] text-on-variant">{app.importLine}</span>
        </div>
      {/if}
      <button
        type="button"
        disabled={app.importing}
        onclick={() => fileInput?.click()}
        class="flex h-12 items-center justify-center gap-2 rounded-3xl border-0 bg-primary text-[15px] font-medium text-on-primary disabled:opacity-70"
      >
        <Icon name="sync" size={20} />
        <span>{app.importing ? 'Importing…' : 'Import export file'}</span>
      </button>
    </div>

    <div class="flex flex-col gap-1">
      <span class="px-1 pb-1.5 text-sm font-medium text-on-variant">Organize</span>
      <div class="rounded-3xl bg-surface-1 py-1">
        <Toggle
          label="Auto-group conversations"
          sub="A project per conversation with 2+ items; new items join it after sync / import"
          on={!!app.settings.autoGroupConv}
          onchange={(v) => app.setAutoGroup(v)}
        />
      </div>
    </div>

    <div class="flex flex-col gap-1">
      <span class="px-1 pb-1.5 text-sm font-medium text-on-variant">Display</span>
      <div class="rounded-3xl bg-surface-1 py-1">
        <Toggle label="Stream media from Grok" sub="For items not downloaded yet. Off saves data" on={app.settings.loadMedia} onchange={(v) => (app.settings.loadMedia = v)} />
        <Toggle label="Hide R-rated" sub="Leave R-rated items out of the library" on={app.settings.hideRRated} onchange={(v) => (app.settings.hideRRated = v)} />
        {#if mediaErrors.total}
          <div class="flex flex-col gap-1.5 border-t border-outline-variant px-4 py-3">
            <div class="flex items-center gap-2">
              <span class="flex-1 text-[15px]">{num(mediaErrors.total)} picture sources failed</span>
              <button type="button" onclick={() => mediaErrors.reset()} class="h-8 rounded-full border border-outline-variant bg-transparent px-3 text-[12px] font-medium text-on-surface">Reset</button>
            </div>
            <span class="text-[12px] leading-relaxed text-outline">Tiles fall back to the next source automatically. Since this app started:</span>
            {#each Object.entries(mediaErrors.byKey).sort((a, b) => b[1] - a[1]) as [k, n] (k)}
              <span class="font-mono text-[12px] text-on-variant">{num(n)} × {k}</span>
            {/each}
            <span class="font-mono text-[11px] break-all text-outline">last: {mediaErrors.last}</span>
          </div>
        {/if}
      </div>
    </div>

    <div class="flex flex-col gap-1">
      <span class="px-1 pb-1.5 text-sm font-medium text-on-variant">Grok export</span>
      <div class="flex flex-col gap-4 rounded-3xl bg-surface-1 p-4">
        <div class="flex flex-col gap-3">
          {#each steps as t, n (n)}
            <div class="flex items-start gap-3">
              <span class="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-secondary-container text-xs font-medium text-on-secondary-container">{n + 1}</span>
              <span class="pt-0.5 text-sm leading-[1.45] text-pretty text-on-variant">{t}</span>
            </div>
          {/each}
        </div>
        <div class="flex gap-2">
          <button
            type="button"
            onclick={() => fileInput?.click()}
            class="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[22px] border border-outline bg-transparent text-sm font-medium text-primary"
          >
            <Icon name="upload_file" size={18} /><span>Import file</span>
          </button>
          <button
            type="button"
            onclick={() => app.openPaste()}
            class="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[22px] border border-outline bg-transparent text-sm font-medium text-primary"
          >
            <Icon name="content_paste" size={18} /><span>Paste</span>
          </button>
        </div>
        <div class="text-xs leading-normal text-pretty text-outline">
          Your library is stored only on this device. Media is downloaded from assets.grok.com into the app (see Offline); nothing is uploaded anywhere.
        </div>
        <div class="font-mono text-[11px] text-outline">Version {__BUILD__}</div>
      </div>
    </div>

    {#if app.history.length}
      <div class="flex flex-col gap-1">
        <span class="px-1 pb-1.5 text-sm font-medium text-on-variant">History</span>
        {#each app.history as h (h.at)}
          <div class="flex justify-between gap-4 px-1 py-2.5 text-sm">
            <span class="text-on-surface">{dateTime(h.at)}</span>
            <span class="truncate text-outline">{h.added} new{h.updated ? ` · ${h.updated} updated` : ''}</span>
          </div>
        {/each}
      </div>
    {/if}

    <div class="flex flex-col gap-1">
      <span class="px-1 pb-1.5 text-sm font-medium text-on-variant">Library</span>
      <div class="flex gap-2">
        <button
          type="button"
          onclick={() => app.loadDemo()}
          class="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[22px] border border-outline-variant bg-transparent text-sm font-medium text-on-variant"
        >
          <Icon name="science" size={18} /><span>Load demo</span>
        </button>
        <button
          type="button"
          onclick={clearLib}
          class="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[22px] border bg-transparent text-sm font-medium"
          style:border-color={confirmClear ? 'var(--color-fav)' : 'var(--color-outline-variant)'}
          style:color={confirmClear ? 'var(--color-fav)' : 'var(--color-on-variant)'}
        >
          <Icon name="delete" size={18} /><span>{confirmClear ? 'Tap to confirm' : 'Clear library'}</span>
        </button>
      </div>
    </div>
  </div>
</div>
