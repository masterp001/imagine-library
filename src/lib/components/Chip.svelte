<script lang="ts">
  /** Adtron filter chip: chip fill + hairline, muted; selected inverts to a text fill with bg text. */
  let { label, on, onclick }: { label: string; on: boolean; onclick: () => void } = $props();
</script>

<button
  type="button"
  {onclick}
  aria-pressed={on}
  class="flex h-8 flex-none items-center rounded-full border px-3.5 text-[12px] font-semibold whitespace-nowrap transition-colors duration-150 hover:text-on-surface"
  style:background={on ? 'var(--color-secondary-container)' : 'var(--color-surface-2)'}
  style:color={on ? 'var(--color-on-secondary-container)' : 'var(--color-on-variant)'}
  style:border-color={on ? 'var(--color-secondary-container)' : 'var(--color-chip-border)'}
>
  {label}
</button>
