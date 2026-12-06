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

  let failed = $state(false);
  let loaded = $state(false);
  const bg = $derived(stripe(item.hue));

  const local = $derived(offline.files[item.id] ? { file: offline.src(item, true), thumb: offline.files[item.id].thumb ? offline.src(item, false) : null } : null);
  const net = $derived(app.settings.loadMedia && !failed);

  const thumbW = $derived.by(() => {
    const ratio = Math.min(2, Math.max(0.5, item.w / item.h || 1));
    const px = (app.settings.tileSize ?? 160) * ratio * (globalThis.devicePixelRatio || 2);
    return Math.min(1536, Math.max(256, Math.ceil(px / 256) * 256));
  });
  const small = (url: string | null) => (ANDROID && url && url.includes('assets.grok.com') ? `${url}${url.includes('?') ? '&' : '?'}il-thumb=${thumbW}` : url);

  const src = $derived.by(() => {
    if (local && !failed) {
      if (item.kind === 'image') return full ? local.file : (local.thumb ?? local.file);
      return full ? null : local.thumb;
    }
    if (!net) return null;
    if (item.kind === 'image') return full ? (item.mediaUrl ?? item.thumbUrl) : small(item.thumbUrl ?? item.mediaUrl);
    return full ? item.thumbUrl : small(item.thumbUrl);
  });
  const videoSrc = $derived.by(() => {
    if (item.kind !== 'video' || failed) return null;
    if (local) return full || !local.thumb ? local.file : null;
    return net && (full || !item.thumbUrl) ? item.mediaUrl : null;
  });

  $effect(() => {
    void item.id;
    void local?.file;
    failed = false;
    loaded = false;
  });
</script>

<div class="absolute inset-0 overflow-hidden" style:background={bg} style:border-radius="{radius}px">
  {#if videoSrc}
    {#if full}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        src={videoSrc}
        class="absolute inset-0 h-full w-full object-contain transition-opacity duration-200"
        style:opacity={loaded ? 1 : 0}
        controls
        playsinline
        loop
        preload="metadata"
        onloadeddata={() => (loaded = true)}
        onerror={() => (failed = true)}
      ></video>
    {:else}
      <video
        src="{videoSrc}#t=0.1"
        class="absolute inset-0 h-full w-full object-cover transition-opacity duration-200"
        style:opacity={loaded ? 1 : 0}
        muted
        playsinline
        preload="metadata"
        onloadeddata={() => (loaded = true)}
        onerror={() => (failed = true)}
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
      style:opacity={loaded ? 1 : 0}
      onload={() => (loaded = true)}
      onerror={() => (failed = true)}
    />
  {/if}
</div>
