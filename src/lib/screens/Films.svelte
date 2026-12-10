<script lang="ts">
  import { app } from '../app.svelte';
  import Icon from '../components/Icon.svelte';
  import Media from '../components/Media.svelte';
  import { EMPTY_STRIPE, fmtDur, secondsOf } from '../format';

  /** Films: plan scenes from your collections, play / export the clips back to back. */
  const cards = $derived(
    app.films.map((f) => {
      const clips = app.filmClips(f);
      const firstScene = f.scenes.find((s) => s.video || s.start);
      const cover = firstScene ? app.byId.get(firstScene.video ?? firstScene.start!) : undefined;
      const secs = clips.reduce((n, c) => n + secondsOf(c.dur), 0);
      return { f, clips: clips.length, cover, secs };
    })
  );
</script>

<div class="relative flex min-h-0 flex-1 flex-col">
  <div class="flex flex-none items-center py-2 pr-1 pl-4">
    <div class="flex min-w-0 flex-1 flex-col">
      <h1 class="m-0 text-[22px] leading-tight font-medium tracking-[-0.02em]">Films</h1>
      <div class="text-[12px] text-on-variant">Collections → scenes → one film</div>
    </div>
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(190px+env(safe-area-inset-bottom))] lg:pb-12">
    {#if cards.length}
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
        {#each cards as c (c.f.id)}
          <button
            type="button"
            onclick={() => app.nav('film', { film: c.f.id })}
            class="flex flex-col gap-2.5 rounded-3xl border-0 bg-surface-1 p-2 pb-3 text-left text-on-surface"
          >
            <div class="relative aspect-video overflow-hidden rounded-2xl" style:background={EMPTY_STRIPE}>
              {#if c.cover}<Media item={c.cover} radius={16} />{/if}
              {#if c.clips}
                <span class="absolute right-2 bottom-2 flex h-6 items-center gap-1 rounded-full bg-[rgba(0,0,0,0.7)] px-2 text-[12px] font-medium text-white">
                  <Icon name="play_arrow" size={14} weight={500} />{fmtDur(c.secs)}
                </span>
              {/if}
            </div>
            <div class="flex flex-col gap-0.5 px-1.5">
              <span class="truncate text-[15px] font-medium">{c.f.name}</span>
              <span class="text-[13px] text-outline">
                {c.f.scenes.length} scene{c.f.scenes.length === 1 ? '' : 's'} · {c.clips} clip{c.clips === 1 ? '' : 's'} ready · {c.f.pool.length} collection{c.f.pool.length === 1 ? '' : 's'}
              </span>
            </div>
          </button>
        {/each}
      </div>
    {:else}
      <div class="flex flex-col items-center gap-3 px-6 py-16 text-center">
        <span class="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-on-variant"><Icon name="theaters" size={28} /></span>
        <span class="text-base font-medium">No films yet</span>
        <span class="max-w-[340px] text-sm leading-relaxed text-outline">
          Pick collections as the pool, plan scenes from their images, generate each scene as a short video in Grok, then play or export
          all clips as one film.
        </span>
      </div>
    {/if}
  </div>

  <button
    type="button"
    onclick={() => app.openPoolSheet('new')}
    class="absolute right-4 bottom-[calc(100px+env(safe-area-inset-bottom))] flex h-12 items-center gap-2 rounded-full border-0 bg-primary-container pr-5 pl-4 text-[15px] font-medium text-on-primary-container lg:right-8 lg:bottom-8"
  >
    <Icon name="add" size={22} />
    <span>New film</span>
  </button>
</div>
