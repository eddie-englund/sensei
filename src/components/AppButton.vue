<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'icon'
    type?: 'button' | 'submit'
    disabled?: boolean
  }>(),
  { variant: 'primary', type: 'button', disabled: false },
)

const variantClasses = {
  primary:
    'min-h-12 rounded-xl bg-volt px-5 py-3 text-base font-bold text-ink shadow-[0_8px_24px_-12px] shadow-volt/70 hover:bg-volt-dim active:scale-[0.98] focus-visible:ring-offset-2 focus-visible:ring-offset-ink',
  secondary:
    'min-h-12 rounded-xl border border-line bg-surface-raised px-5 py-3 text-base font-semibold text-chalk hover:border-volt/60 hover:text-volt active:scale-[0.98]',
  danger:
    'min-h-12 rounded-xl bg-ember px-5 py-3 text-base font-bold text-ink hover:bg-ember/85 active:scale-[0.98] focus-visible:ring-ember/50 focus-visible:ring-offset-2 focus-visible:ring-offset-ink',
  ghost:
    'rounded-lg px-3 py-2 text-sm font-medium text-mist hover:bg-surface-raised hover:text-chalk',
  icon: 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-mist hover:bg-surface-raised hover:text-volt',
}
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    class="outline-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt/50 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
    :class="variantClasses[variant]"
  >
    <slot />
  </button>
</template>
