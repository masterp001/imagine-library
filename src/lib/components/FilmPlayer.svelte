<script lang="ts">
  import { app } from '../app.svelte';
  import { fmtDur, secondsOf } from '../format';
  import { offline } from '../offline.svelte';
  import type { Item } from '../types';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';

  /**
   * Plays a film's clips back to back. Two <video> elements take turns: while one plays,
   * the other already loads the next clip, so the cut is (nearly) seamless.
   */
  const film = $derived(app.playing ? app.filmById(app.playing) : undefined);
  let clips = $state.raw<Item[]>([]);
  let idx = $state(0);
  let paused = $state(false);
  let front = $state(0); // which of the two players is visible
  let t = $state(0); // current time of the visible clip
  const els: HTMLVideoElement[] = [];

  const srcOf = (it: Item | undefined) => (it ? (offline.src(it, true) ?? it.mediaUrl ?? '') : '');
  const durs = $derived(clips.map((c) => secondsOf(c.dur) || 6));
  const total = $derived(durs.reduce((a, b) => a + b, 0));
  const elapsed = $derived(durs.slice(0, idx).reduce((a, b) => a + b, 0) + t);

  $effect(() => {
    if (!film) return;
    clips = app.filmClips(film);
    idx = 0;
    front = 0;
    paused = false;
    queueMicrotask(() => load(0, 0, true));
  });

  /** Put clip `i` into player `p`; start it when `play`. */
  function load(i: number, p: number, play: boolean) {
    const v = els[p];
    if (!v || !clips[i]) return;
    const src = srcOf(clips[i]);
    if (v.dataset.src !== src) {
      v.dataset.src = src;
      v.src = src;
      v.load();
    }
    if (play) void v.play().catch(() => (paused = true));
  }

  function preloadNext() {
    if (idx + 1 < clips.length) load(idx + 1, 1 - front, false);
  }

  function go(i: number) {
    if (i < 0 || i >= clips.length) return;
    els[front]?.pause();
    if (i === idx + 1 && els[1 - front]?.dataset.src === srcOf(clips[i])) front = 1 - front;
    idx = i;
    t = 0;
    const v = els[front];
    if (v) {
      if (v.dataset.src !== srcOf(clips[i])) load(i, front, false);
      v.currentTime = 0;
      if (!paused) void v.play().catch(() => (paused = true));
    }
    preloadNext();
  }

  function ended() {
    if (idx + 1 < clips.length) go(idx + 1);
    else paused = true;
  }

  function toggle() {
    const v = els[front];
    if (!v) return;
    if (v.paused) {
      if (v.ended && idx === clips.length - 1) return void go(0);
      paused = false;
      void v.play();
    } else {
      paused = true;
      v.pause();
    }
  }

  function onKey(e: KeyboardEvent) {
    if (!film) return;
    if (e.key === ' ') (e.preventDefault(), toggle());
    else if (e.key === 'ArrowRight') go(idx + 1);
    else if (e.key === 'ArrowLeft') go(idx - 1);
  }
</script>

<svelte:window onkeydown={onKey} />

{#if film}
  <div class="fixed inset-0 z-[13] flex flex-col bg-black [animation:fade-in_140ms_ease-out]" role="dialog" aria-modal="true" aria-label="Play {film.name}">
    <div class="flex flex-none items-center gap-1 px-1 pt-safe">
      <IconButton icon="close" label="Close" color="#fff" onclick={() => app.back()} />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-[15px] font-medium text-white">{film.name}</span>
        <span class="text-[12px] text-[#a9b0b9]">Scene {idx + 1} / {clips.length} · {fmtDur(elapsed)} / {fmtDur(total)}</span>
      </div>
    </div>
    <!-- one segment per clip -->
    <div class="flex flex-none gap-1 px-4 pt-1 pb-2">
      {#each clips as c, i (c.id + i)}
        <button type="button" onclick={() => go(i)} class="h-1 min-w-0 overflow-hidden rounded-full border-0 bg-[#3a3f47] p-0" style:flex="{durs[i]} 1 0" aria-label="Scene {i + 1}">
          <span class="block h-full bg-primary" style:width="{i < idx ? 100 : i > idx ? 0 : Math.min(100, (t / durs[i]) * 100)}%"></span>
        </button>
      {/each}
    </div>
    <button type="button" onclick={toggle} class="relative min-h-0 flex-1 border-0 bg-black p-0" aria-label={paused ? 'Play' : 'Pause'}>
      {#each [0, 1] as p (p)}
        <video
          bind:this={els[p]}
          class="absolute inset-0 h-full w-full object-contain"
          style:visibility={front === p ? 'visible' : 'hidden'}
          playsinline
          preload="auto"
          onplaying={() => p === front && preloadNext()}
          ontimeupdate={(e) => p === front && (t = (e.currentTarget as HTMLVideoElement).currentTime)}
          onended={() => p === front && ended()}
        ></video>
      {/each}
      {#if paused}
        <span class="absolute inset-0 flex items-center justify-center"><span class="flex h-16 w-16 items-center justify-center rounded-full bg-[rgba(0,0,0,0.55)] text-white"><Icon name="play_arrow" size={36} fill /></span></span>
      {/if}
    </button>
    <div class="flex flex-none items-center justify-center gap-6 pt-2 pb-[max(env(safe-area-inset-bottom),16px)]">
      <IconButton icon="skip_previous" label="Previous scene" color={idx ? '#fff' : '#525252'} onclick={() => go(idx - 1)} />
      <IconButton icon={paused ? 'play_arrow' : 'pause'} label={paused ? 'Play' : 'Pause'} color="#fff" fill size={56} iconSize={32} onclick={toggle} />
      <IconButton icon="skip_next" label="Next scene" color={idx < clips.length - 1 ? '#fff' : '#525252'} onclick={() => go(idx + 1)} />
    </div>
  </div>
{/if}
