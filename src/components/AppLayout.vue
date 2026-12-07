<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import AppSidebar from '@/components/AppSidebar.vue'
import AppTabBar from '@/components/AppTabBar.vue'

const auth = useAuthStore()
</script>

<template>
  <div class="flex min-h-dvh flex-col lg:flex-row">
    <AppSidebar v-if="auth.isAuthenticated" />

    <div
      class="flex min-h-0 flex-1 flex-col"
      :class="auth.isAuthenticated ? 'pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0' : ''"
    >
      <div class="flex min-h-0 flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-3xl">
        <slot />
      </div>
    </div>

    <AppTabBar v-if="auth.isAuthenticated" />
  </div>
</template>
