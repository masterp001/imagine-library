<script lang="ts">
  import { tick } from 'svelte';
  import { app } from '../app.svelte';
  import CopyPrompt from './CopyPrompt.svelte';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';
  import Media from './Media.svelte';
  import { exportFilm, exportSupported } from '../filmExport';
  import { EMPTY_STRIPE, fmtDur, secondsOf } from '../format';
  import type { Item, Scene } from '../types';

  /**
   * Storyboard of a project. Its assets are the pool. Each scene: start frame → video prompt →
   * generated in Grok → the clip (suggested after sync from the videos made from that frame).
   * The clips in order are the project's film: play / export back to back.
   */
  const film = $derived(app.filmById(app.coll));
  const pool = $derived(film ? app.collItems(film.id).filter((i) => i.pick !== 'reject') : []);
  const scenes = $derived(film?.scenes ?? []);
  const clips = $derived(film ? app.filmClips(film) : []);
  const secs = $derived(clips.reduce((n, c) => n + secondsOf(c.dur), 0));

  // ---- scenes ----
  const item = (id?: string) => (id ? app.byId.get(id) : undefined);

  function pickStart(sc?: Scene) {
    if (!film) return;
    const f = film;
    app.openAssetPick({
      title: sc ? 'Start frame' : 'New scene – pick a start frame or a clip',
      items: pool,
      kind: sc ? 'image' : 'all',
      run: (id) => {
        if (sc) {
          const it = item(id);
          app.updateScene(f.id, sc.id, it?.kind === 'video' ? { start: id, video: id } : { start: id });
        } else app.addScene(f.id, id);
        app.back();
      }
    });
  }

  function pickClip(sc: Scene) {
    if (!film) return;
    const f = film;
    const cands = app.sceneCandidates(sc);
    const rest = pool.filter((i) => i.kind === 'video' && !cands.includes(i));
    app.openAssetPick({
      title: 'Clip for this scene',
      items: [...cands, ...rest],
      kind: 'video',
      run: (id) => {
        app.updateScene(f.id, sc.id, { video: id });
        app.back();
      }
    });
  }

  function imagePrompt(it: Item | undefined) {
    return it ? app.promptOf(it).text : '';
  }

  function watch(sc: Scene) {
    if (!film || !sc.video) return;
    app.nav('detail', { cur: sc.video, seq: clips.map((c) => c.id) });
  }

  // ---- export ----
  let exporting = $state(false);
  let progress = $state('');
  let fraction = $state(0);
  let preview = $state<HTMLDivElement>();
  let abort: AbortController | null = null;
  async function doExport() {
    if (!film || exporting) return;
    if (!clips.length) return app.say('No clips yet – generate or pick clips for the scenes');
    if (!exportSupported()) return app.say('Exporting needs the Android or desktop app (or a recent Chrome)');
    exporting = true;
    progress = 'Preparing…';
    fraction = 0;
    abort = new AbortController();
    await tick();
    try {
      const r = await exportFilm(film.name, clips, {
        onProgress: (msg, f) => ((progress = msg), f !== undefined && (fraction = f)),
        mount: preview,
        signal: abort.signal
      });
      app.say(r);
    } catch (e) {
      app.say(`Export stopped: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      exporting = false;
      abort = null;
    }
  }
</script>

{#if film}
  <div class="flex flex-col gap-3">
    <div class="panel flex items-center gap-2 py-2 pr-2 pl-4">
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="text-[15px] font-medium">Film</span>
        <span class="text-[12px] text-on-variant">
          {scenes.length} scene{scenes.length === 1 ? '' : 's'} · {clips.length} clip{clips.length === 1 ? '' : 's'} ready{secs ? ` · ${fmtDur(secs)}` : ''}
        </span>
      </span>
      <IconButton icon="play_circle" label="Play film" color={clips.length ? 'var(--color-on-surface)' : 'var(--color-outline)'} onclick={() => (clips.length ? app.playFilm(film.id) : app.say('No clips yet – generate or pick clips for the scenes'))} />
      <IconButton icon="download_2" label="Export film" color={clips.length && exportSupported() ? 'var(--color-on-surface)' : 'var(--color-outline)'} onclick={doExport} />
    </div>

        {#each scenes as sc, n (sc.id)}
          {@const start = item(sc.start)}
          {@const video = item(sc.video)}
          {@const cands = app.sceneCandidates(sc).filter((c) => c.id !== sc.video)}
          <section class="flex flex-col gap-3 panel p-3">
            <div class="flex items-center gap-2">
              <span class="flex h-7 min-w-7 items-center justify-center rounded-full bg-surface-3 px-2 text-[13px] font-medium">{n + 1}</span>
              <span class="flex-1 text-[13px] text-on-variant">
                {video ? `Clip ${video.dur ?? ''}` : start ? (start.kind === 'video' ? 'Clip' : 'Start frame set') : 'Empty scene'}
              </span>
              <IconButton icon="arrow_upward" label="Move scene up" size={36} color={n ? 'var(--color-on-variant)' : 'var(--color-surface-4)'} onclick={() => app.moveScene(film.id, sc.id, -1)} />
              <IconButton icon="arrow_downward" label="Move scene down" size={36} color={n < scenes.length - 1 ? 'var(--color-on-variant)' : 'var(--color-surface-4)'} onclick={() => app.moveScene(film.id, sc.id, 1)} />
              <IconButton icon="close" label="Remove scene" size={36} color="var(--color-on-variant)" onclick={() => app.removeScene(film.id, sc.id)} />
            </div>

            <div class="flex items-stretch gap-2">
              <!-- start frame -->
              <button type="button" onclick={() => pickStart(sc)} class="relative h-[132px] flex-1 overflow-hidden rounded-2xl border-0 p-0" style:background={EMPTY_STRIPE} aria-label="Start frame">
                {#if start}
                  <Media item={start} radius={16} />
                  <span class="absolute bottom-1.5 left-1.5 rounded-full bg-[rgba(0,0,0,0.7)] px-2 py-0.5 text-[11px] font-medium text-white">Start</span>
                {:else}
                  <span class="flex h-full flex-col items-center justify-center gap-1 text-[12px] text-on-variant"><Icon name="add" size={22} />Start frame</span>
                {/if}
              </button>
              <span class="flex items-center text-outline"><Icon name="arrow_forward" size={18} /></span>
              <!-- clip -->
              <button
                type="button"
                onclick={() => (video ? watch(sc) : pickClip(sc))}
                class="relative h-[132px] flex-1 overflow-hidden rounded-2xl border p-0"
                style:background={EMPTY_STRIPE}
                style:border-color={video ? 'transparent' : 'var(--color-outline-variant)'}
                style:border-style={video ? 'solid' : 'dashed'}
                aria-label={video ? 'Watch clip' : 'Pick clip'}
              >
                {#if video}
                  <Media item={video} radius={16} />
                  <span class="absolute inset-0 flex items-center justify-center"><span class="flex h-10 w-10 items-center justify-center rounded-full bg-[rgba(0,0,0,0.55)] text-white"><Icon name="play_arrow" size={24} fill /></span></span>
                  {#if video.dur}<span class="absolute right-1.5 bottom-1.5 rounded-full bg-[rgba(0,0,0,0.7)] px-2 py-0.5 text-[11px] font-medium text-white">{video.dur}</span>{/if}
                {:else}
                  <span class="flex h-full flex-col items-center justify-center gap-1 px-2 text-center text-[12px] text-on-variant">
                    <Icon name="movie" size={22} />{cands.length ? `${cands.length} clip${cands.length === 1 ? '' : 's'} ready` : 'No clip yet'}
                  </span>
                {/if}
              </button>
            </div>

            <div class="relative flex">
            <textarea
              value={sc.prompt}
              oninput={(e) => app.updateScene(film.id, sc.id, { prompt: (e.currentTarget as HTMLTextAreaElement).value })}
              rows="2"
              placeholder="Video prompt – motion, camera, mood…"
              class="w-full resize-y rounded-2xl border border-outline-variant bg-surface-2 py-2.5 pr-11 pl-3.5 text-sm leading-normal text-on-surface outline-none select-text placeholder:text-outline focus:border-outline"
            ></textarea>
            <CopyPrompt text={sc.prompt} class="absolute top-1 right-1" />
            </div>
            {#if start && start.kind === 'image' && imagePrompt(start)}
              <div class="-mt-1 flex items-center gap-1 pr-1">
              <button
                type="button"
                onclick={() => app.updateScene(film.id, sc.id, { prompt: sc.prompt ? sc.prompt : imagePrompt(start) })}
                class="line-clamp-2 min-w-0 flex-1 border-0 bg-transparent p-0 px-1 text-left text-[12px] leading-snug text-outline"
                title="Image prompt – tap to use it as the video prompt"
                aria-label="Use the image prompt"
              >
                Image: {imagePrompt(start)}
              </button>
              <CopyPrompt text={imagePrompt(start)} label="Copy image prompt" />
              </div>
            {/if}

            <div class="flex flex-wrap gap-2">
              {#if start && start.kind === 'image' && start.grokUrl}
                <a
                  href={start.grokUrl}
                  target="_blank"
                  rel="noopener"
                  onclick={() => sc.prompt.trim() && app.copy(sc.prompt, 'Prompt copied · make the video in Grok, then sync')}
                  class="flex h-9 items-center gap-1.5 rounded-full pr-4 pl-3 text-[13px] font-medium {video ? 'border border-outline-variant text-on-surface' : 'bg-primary text-on-primary'}"
                >
                  <Icon name="auto_awesome" size={17} />{video ? 'Regenerate in Grok' : 'Generate in Grok'}
                </a>
              {/if}
              <button type="button" onclick={() => pickClip(sc)} class="flex h-9 items-center gap-1.5 rounded-full border border-outline-variant bg-transparent pr-4 pl-3 text-[13px] font-medium text-on-surface">
                <Icon name="video_library" size={17} />{video ? 'Change clip' : 'Pick clip'}
              </button>
              {#if !start}
                <button type="button" onclick={() => pickStart(sc)} class="flex h-9 items-center gap-1.5 rounded-full border border-outline-variant bg-transparent pr-4 pl-3 text-[13px] font-medium text-on-surface">
                  <Icon name="image" size={17} />Start frame
                </button>
              {/if}
            </div>

            {#if cands.length}
              <div class="flex flex-col gap-1.5">
                <span class="text-[12px] font-medium text-on-variant">{video ? 'Other clips from this frame' : 'Made from this frame – tap to use'}</span>
                <div class="no-scrollbar flex gap-1.5 overflow-x-auto">
                  {#each cands as c (c.id)}
                    <button type="button" onclick={() => app.updateScene(film.id, sc.id, { video: c.id })} class="relative h-[72px] w-[72px] flex-none overflow-hidden rounded-xl border-0 p-0" aria-label="Use this clip">
                      <Media item={c} radius={12} />
                      {#if c.dur}<span class="absolute right-1 bottom-1 rounded-full bg-[rgba(0,0,0,0.7)] px-1.5 text-[10px] font-medium text-white">{c.dur}</span>{/if}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}
          </section>
        {/each}

        <button
          type="button"
          onclick={() => pickStart()}
          class="flex h-12 items-center justify-center gap-2 rounded-full border border-dashed border-outline bg-transparent text-[14px] font-medium text-on-surface"
        >
          <Icon name="add" size={20} />Add scene
        </button>
        {#if !exportSupported()}
          <p class="m-0 px-1 text-[12px] leading-relaxed text-outline">
            Play the film here. Exporting it as one video file works in the Android and desktop app.
          </p>
        {/if}
  </div>
{/if}

{#if exporting}
  <div class="fixed inset-0 z-[14] flex flex-col items-center justify-center gap-4 bg-[rgba(0,0,0,0.92)] px-6" role="dialog" aria-modal="true" aria-label="Exporting film">
    <div bind:this={preview} class="aspect-video w-full max-w-[560px] overflow-hidden rounded-2xl bg-black"></div>
    <div class="flex w-full max-w-[560px] flex-col gap-2">
      <div class="flex items-center text-[14px]">
        <span class="flex-1 font-medium">Exporting “{film?.name}”</span>
        <span class="text-on-variant">{Math.round(fraction * 100)}%</span>
      </div>
      <div class="h-1 overflow-hidden rounded-full bg-surface-3"><div class="h-full bg-white transition-[width] duration-300" style:width="{fraction * 100}%"></div></div>
      <span class="text-[12px] text-outline">{progress} · keep the app open and the screen on</span>
    </div>
    <button type="button" onclick={() => abort?.abort()} class="h-10 rounded-full border border-outline-variant bg-transparent px-5 text-[14px] font-medium text-on-surface">Cancel</button>
  </div>
{/if}
