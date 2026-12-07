<script setup lang="ts">
import AppNavLinks from '@/components/AppNavLinks.vue'
</script>

<template>
  <aside
    class="sticky top-0 hidden h-dvh shrink-0 border-r border-line bg-surface/60 px-3 py-6 lg:flex lg:w-64 lg:flex-col lg:gap-1"
  >
    <div class="mb-6 flex items-center gap-2.5 px-3">
      <span class="h-6 w-1.5 rounded-full bg-volt" aria-hidden="true" />
      <span class="display text-3xl text-chalk">Sensei</span>
    </div>
    <AppNavLinks />
  </aside>
</template>
