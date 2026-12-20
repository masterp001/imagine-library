<script lang="ts">
  let { label, sub, on, onchange }: { label: string; sub: string; on: boolean; onchange: (v: boolean) => void } = $props();
</script>

<button
  type="button"
  role="switch"
  aria-checked={on}
  onclick={() => onchange(!on)}
  class="flex w-full items-center gap-4 border-0 bg-transparent px-4 py-3 text-left text-on-surface"
>
  <span class="flex flex-1 flex-col gap-0.5">
    <span class="text-[13.5px] font-semibold tracking-[-0.015em]">{label}</span>
    <span class="text-[12px] text-dim">{sub}</span>
  </span>
  <span
    class="relative h-[22px] w-[38px] flex-none rounded-full transition-colors duration-150"
    style:background={on ? 'var(--color-primary)' : 'var(--color-surface-4)'}
  >
    <span class="absolute top-[3px] h-4 w-4 rounded-full bg-white transition-[left] duration-150" style:left={on ? '19px' : '3px'}></span>
  </span>
</button>
