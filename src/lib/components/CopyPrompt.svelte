<script lang="ts">
  import { app } from '../app.svelte';
  import IconButton from './IconButton.svelte';

  /** Copy button that sits next to a displayed prompt. Always copies the full text, even where the
   *  prompt is shown clipped. Renders nothing without a prompt. */
  let { text, label = 'Copy prompt', size = 36, class: cls = '' }: { text: string | undefined; label?: string; size?: number; class?: string } = $props();
  const full = $derived(text?.trim() ?? '');
</script>

{#if full}
  <span class="flex flex-none {cls}">
    <IconButton icon="content_copy" {label} {size} iconSize={18} onclick={() => app.copy(full, 'Prompt copied')} />
  </span>
{/if}
