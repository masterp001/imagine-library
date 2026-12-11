<script lang="ts">
  import { app } from '../app.svelte';
  import { stripe } from '../format';
  import { offline } from '../offline.svelte';
  import type { Item } from '../types';
  import { Capacitor } from '@capacitor/core';

  // On Android, grid tiles ask the native side for a scaled-down copy (cached on the device)
  // instead of decoding the full Grok image. Width in device pixels, in 256 px steps.
  const ANDROID = Capacitor.getPlatform() === 'android';

  /**
   * Shows the real asset when possible, over the striped placeholder from the design
   * (no blurred thumbhash preview: it looked like a blur filter and cost a decode per tile).
   * Offline copies on the device win over network URLs.
   * `full` = detail view (video gets controls, image loads full size).
   */
  let { item, full = false, radius = 0 }: { item: Item; full?: boolean; radius?: number } = $props();

  const bg = $derived(stripe(item.hue));

  // Offline copy: only when its URL can be built (null otherwise, so the network is used).
  const local = $derived.by(() => {
    if (!offline.files[item.id]) return null;
    const file = offline.src(item, true);
    if (!file) return null;
    return { file, thumb: offline.files[item.id].thumb ? offline.src(item, false) : null };
  });
  const net = $derived(app.settings.loadMedia);

  const thumbW = $derived.by(() => {
    const ratio = Math.min(2, Math.max(0.5, item.w / item.h || 1));
    const px = (app.settings.tileSize ?? 160) * ratio * (globalThis.devicePixelRatio || 2);
    return Math.min(1536, Math.max(256, Math.ceil(px / 256) * 256));
  });
  const small = (url: string | null) => (ANDROID && url && url.includes('assets.grok.com') ? `${url}${url.includes('?') ? '&' : '?'}il-thumb=${thumbW}` : url);

  /**
   * Picture sources in order of preference. If one fails (e.g. a preview URL Grok's API
   * names but doesn't serve, or a stale offline file) the next is tried – one failure no
   * longer blanks the tile, which is what made thumbnails show and then vanish after a sync.
   */
  const candidates = $derived.by(() => {
    const out: string[] = [];
    const add = (u: string | null | undefined) => u && !out.includes(u) && out.push(u);
    if (local) {
      if (item.kind === 'image') add(full ? local.file : (local.thumb ?? local.file));
      else if (!full) add(local.thumb);
    }
    if (net) {
      if (item.kind === 'image') {
        if (full) (add(item.mediaUrl), add(item.thumbUrl));
        else (add(small(item.thumbUrl)), add(small(item.mediaUrl)), add(item.thumbUrl), add(item.mediaUrl));
      } else if (full) add(item.thumbUrl);
      else (add(small(item.thumbUrl)), add(item.thumbUrl));
    }
    return out;
  });
  const videoCandidates = $derived.by(() => {
    const out: string[] = [];
    if (item.kind !== 'video') return out;
    if (local && local.file && (full || !local.thumb)) out.push(local.file);
    if (net && item.mediaUrl && (full || (!item.thumbUrl && !local?.thumb))) out.push(item.mediaUrl);
    return out;
  });

  // Sources that failed for this item (kept per tile; a new item starts fresh).
  let bad = $state<string[]>([]);
  let forId = '';
  $effect.pre(() => {
    if (item.id !== forId) {
      forId = item.id;
      bad = [];
    }
  });
  const src = $derived(candidates.find((u) => !bad.includes(u)) ?? null);
  const videoSrc = $derived(videoCandidates.find((u) => !bad.includes(u)) ?? null);

  // Visible once *this* source has loaded – a later change of source can't leave a loaded
  // picture stuck at opacity 0.
  let loadedSrc = $state('');
  function onLoad(u: string) {
    loadedSrc = u;
  }
  function onError(u: string) {
    if (!bad.includes(u)) bad = [...bad, u];
    reportMediaError(u);
  }
</script>

<script module lang="ts">
  import { mediaErrors } from '../mediaErrors.svelte';
  /** Counted per host so the settings screen can show what fails (helps on devices we can't inspect). */
  function reportMediaError(u: string) {
    mediaErrors.add(u);
  }
</script>

<div class="absolute inset-0 overflow-hidden" style:background={bg} style:border-radius="{radius}px">
  {#if videoSrc}
    {#if full}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        src={videoSrc}
        class="absolute inset-0 h-full w-full object-contain transition-opacity duration-200"
        style:opacity={loadedSrc === videoSrc ? 1 : 0}
        controls
        playsinline
        loop
        preload="metadata"
        onloadeddata={() => onLoad(videoSrc!)}
        onerror={() => onError(videoSrc!)}
      ></video>
    {:else}
      <video
        src="{videoSrc}#t=0.1"
        class="absolute inset-0 h-full w-full object-cover transition-opacity duration-200"
        style:opacity={loadedSrc === videoSrc ? 1 : 0}
        muted
        playsinline
        preload="metadata"
        onloadeddata={() => onLoad(videoSrc!)}
        onerror={() => onError(videoSrc!)}
      ></video>
    {/if}
  {:else if src}
    <img
      {src}
      alt={item.prompt}
      loading="lazy"
      decoding="async"
      draggable="false"
      referrerpolicy="no-referrer"
      class="absolute inset-0 h-full w-full transition-opacity duration-200 {full ? 'object-contain' : 'object-cover'}"
      style:opacity={loadedSrc === src ? 1 : 0}
      onload={() => onLoad(src!)}
      onerror={() => onError(src!)}
    />
  {/if}
</div>
