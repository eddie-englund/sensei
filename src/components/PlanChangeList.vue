<script setup lang="ts">
import { computed } from 'vue'
import { describeChange, type NamedChange } from '@/utils/planEdits'

const props = defineProps<{ changes: NamedChange[] }>()

const lines = computed(() => props.changes.map(describeChange))
</script>

<template>
  <ul class="flex flex-col divide-y divide-line rounded-xl border border-line">
    <li
      v-for="(line, index) in lines"
      :key="index"
      class="flex items-center gap-3 px-3 py-2.5"
      data-plan-change
    >
      <span
        class="display flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-lg leading-none"
        :class="line.sign === '−' ? 'bg-surface-raised text-mist' : 'bg-volt text-ink'"
        aria-hidden="true"
      >
        {{ line.sign }}
      </span>
      <span class="flex min-w-0 flex-col">
        <span class="truncate text-sm font-semibold text-chalk">{{ line.title }}</span>
        <span class="text-sm text-mist">{{ line.detail }}</span>
      </span>
    </li>
  </ul>
</template>
