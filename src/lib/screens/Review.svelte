<script lang="ts">
  import { untrack } from 'svelte';
  import { app } from '../app.svelte';
  import CopyPrompt from '../components/CopyPrompt.svelte';
  import Icon from '../components/Icon.svelte';
  import IconButton from '../components/IconButton.svelte';
  import Media from '../components/Media.svelte';
  import { dateTime, num } from '../format';
  import { sortByTime } from '../views';
  import type { Item } from '../types';

  /**
   * Review: one generation request at a time (all results of one responseId side by side).
   * Tap the takes you want to keep, then "Reject the rest". Rejected items disappear from the
   * library and projects (filter "Rejected" brings them back).
   */
  // The queue is fixed when the screen opens, so deciding doesn't reshuffle it.
  const queue = untrack(() => app.reviewQueue.map((g) => g.id));
  let at = $state(0);
  let done = $state(0);
  const group = $derived<Item[]>(at < queue.length ? sortByTime(app.byResponse.get(queue[at]) ?? [], false) : []);
  let keep = $state<string[]>([]);
  $effect(() => {
    const g = group;
    keep = untrack(() => g.filter((i) => i.pick === 'keep').map((i) => i.id));
  });
  const prompt = $derived(group[0] ? app.promptOf(group[0]).text : '');
  const cols = $derived(app.wide ? Math.min(4, group.length) : group.length <= 4 ? 2 : 3);

  function toggle(id: string) {
    keep = keep.includes(id) ? keep.filter((x) => x !== id) : [...keep, id];
  }
  function next() {
    done++;
    at++;
  }
  function rejectRest() {
    if (!keep.length) return app.say('Tap the results you want to keep first');
    app.setPick(keep, 'keep');
    app.setPick(group.filter((i) => !keep.includes(i.id)).map((i) => i.id), 'reject');
    next();
  }
  function keepAll() {
    app.setPick(group.map((i) => i.id), 'keep');
    next();
  }
  function skip() {
    at++;
  }
  function prev() {
    if (at > 0) at--;
  }
  function open(id: string) {
    app.nav('detail', { cur: id, seq: group.map((i) => i.id) });
  }

  function key(e: KeyboardEvent) {
    if (app.screen !== 'review' || (e.target as HTMLElement).closest('input, textarea')) return;
    const n = Number(e.key);
    if (n >= 1 && n <= group.length) toggle(group[n - 1].id);
    else if (e.key === 'Enter') rejectRest();
    else if (e.key === 'a') keepAll();
    else if (e.key === 's' || e.key === 'ArrowRight') skip();
    else if (e.key === 'ArrowLeft') prev();
  }
</script>

<svelte:window onkeydown={key} />

<div class="flex min-h-0 flex-1 flex-col">
  <div class="flex h-14 flex-none items-center gap-1 pr-2 pl-1">
    <IconButton icon="arrow_back" label="Back" color="var(--color-on-surface)" onclick={() => app.back()} />
    <div class="flex min-w-0 flex-1 flex-col">
      <span class="text-[17px] font-medium">Review</span>
      <span class="text-[12px] text-on-variant">
        {at < queue.length ? `Request ${num(at + 1)} of ${num(queue.length)}` : 'Done'}{done ? ` · ${num(done)} decided` : ''}
      </span>
    </div>
    {#if at < queue.length}
      <IconButton icon="chevron_left" label="Previous request" color={at ? 'var(--color-on-surface)' : 'var(--color-outline-variant)'} onclick={prev} />
      <IconButton icon="skip_next" label="Skip this request" color="var(--color-on-surface)" onclick={skip} />
    {/if}
  </div>

  {#if at < queue.length}
    <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
      <div class="mx-auto flex max-w-[1100px] flex-col gap-3">
        <div class="flex items-start gap-2 pl-1">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="line-clamp-3 text-[15px] leading-snug text-on-surface">{prompt || 'No prompt'}</span>
          <span class="text-[12px] text-outline">{group.length} results · {group[0] ? dateTime(group[0].createdAt) : ''} · tap to keep</span>
        </div>
        <CopyPrompt text={prompt} class="-mt-1.5" />
        </div>
        <div class="grid gap-2" style:grid-template-columns="repeat({cols}, minmax(0, 1fr))">
          {#each group as it, n (it.id)}
            {@const on = keep.includes(it.id)}
            {@const out = !on && (keep.length > 0 || it.pick === 'reject')}
            <div class="relative">
              <button
                type="button"
                onclick={() => toggle(it.id)}
                aria-pressed={on}
                aria-label="Result {n + 1}{on ? ', kept' : ''}"
                class="relative block w-full overflow-hidden rounded-2xl border-0 bg-surface-2 p-0 transition-[opacity,transform] duration-150"
                style:aspect-ratio="{it.w}/{it.h}"
                style:opacity={out ? 0.38 : 1}
                style:transform={on ? 'scale(0.97)' : 'none'}
                style:outline={on ? '3px solid var(--color-primary)' : 'none'}
                style:outline-offset="-3px"
              >
                <Media item={it} radius={16} />
                <span class="absolute top-2 left-2 flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[12px] font-medium {on ? 'bg-primary text-on-primary' : 'bg-[rgba(0,0,0,0.72)] text-white'}">
                  {#if on}<Icon name="check" size={16} weight={600} />{:else}{n + 1}{/if}
                </span>
                {#if it.kind === 'video'}
                  <span class="absolute top-2 right-2 flex h-6 items-center gap-0.5 rounded-full bg-[rgba(0,0,0,0.72)] pr-2 pl-1 text-[11px] font-medium text-white"><Icon name="play_arrow" size={15} fill />{it.dur ?? ''}</span>
                {/if}
              </button>
              <button
                type="button"
                onclick={() => open(it.id)}
                aria-label="Open result {n + 1}"
                class="absolute right-2 bottom-2 flex h-8 w-8 items-center justify-center rounded-full border-0 bg-[rgba(0,0,0,0.72)] text-white"
              ><Icon name="open_in_new" size={16} /></button>
            </div>
          {/each}
        </div>
      </div>
    </div>
    <div class="flex flex-none gap-2 border-t border-outline-variant bg-void px-4 pt-3 pb-[max(env(safe-area-inset-bottom),14px)] lg:justify-center">
      <button type="button" onclick={keepAll} class="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full border border-outline-variant bg-transparent text-[14px] font-medium text-on-surface lg:max-w-[220px]">
        <Icon name="done_all" size={18} />Keep all
      </button>
      <button
        type="button"
        onclick={rejectRest}
        class="flex h-12 flex-[1.4] items-center justify-center gap-1.5 rounded-full border-0 text-[14px] font-medium lg:max-w-[300px]"
        style:background={keep.length ? 'var(--color-primary)' : 'var(--color-surface-3)'}
        style:color={keep.length ? 'var(--color-on-primary)' : 'var(--color-outline)'}
      >
        <Icon name="thumb_down" size={18} />{keep.length ? `Keep ${keep.length} · reject ${group.length - keep.length}` : 'Tap the keepers'}
      </button>
    </div>
  {:else}
    <div class="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
      <span class="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-on-surface"><Icon name="check_circle" size={28} /></span>
      <span class="text-[17px] font-semibold tracking-[-0.02em]">{queue.length ? 'All requests reviewed' : 'Nothing to review'}</span>
      <span class="max-w-[340px] text-sm leading-relaxed text-outline">
        {queue.length
          ? `${num(done)} decided. Rejected results are hidden in the library – the “Rejected” filter brings them back.`
          : 'Requests with several results show up here after a sync, so you can keep the best take and reject the rest.'}
      </span>
      <button type="button" onclick={() => app.back()} class="mt-2 h-10 rounded-full border-0 bg-primary px-5 text-sm font-medium text-on-primary">Done</button>
    </div>
  {/if}
</div>
