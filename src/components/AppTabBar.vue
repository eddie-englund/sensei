<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AccountSheet from '@/components/AccountSheet.vue'
import { useVisualViewport } from '@/composables/useVisualViewport'
import { activeNavSection, type NavSection } from '@/utils/navigation'

const router = useRouter()
const route = useRoute()
const accountOpen = ref(false)

const active = computed(() => activeNavSection(route.name))

// Keep the bar on the bottom edge when iOS leaves the layout viewport out of place.
const { bottomStyle } = useVisualViewport()

const tabs: {
  section: NavSection
  label: string
  to: '/' | '/workouts/list' | '/mesocycles/plan' | '/insights/'
  icon: string
}[] = [
  // dumbbell
  {
    section: 'today',
    label: 'Today',
    to: '/',
    icon: 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11',
  },
  // stacked rows
  { section: 'workouts', label: 'Workouts', to: '/workouts/list', icon: 'M4 6h16M4 12h16M4 18h10' },
  // calendar
  {
    section: 'plan',
    label: 'Plan',
    to: '/mesocycles/plan',
    icon: 'M5 5h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2zM3 10h18M8 3v4M16 3v4',
  },
  // rising bars
  {
    section: 'insights',
    label: 'Insights',
    to: '/insights/',
    icon: 'M4 20h16M7 20v-6M12 20V9M17 20V4',
  },
]

const tabClass =
  'relative flex h-16 flex-1 flex-col items-center justify-center gap-1 outline-none transition-colors focus-visible:bg-surface-raised'
</script>

<template>
  <nav
    aria-label="Main"
    class="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    :style="bottomStyle"
  >
    <button
      v-for="tab in tabs"
      :key="tab.section"
      type="button"
      :aria-current="active === tab.section ? 'page' : undefined"
      :class="[tabClass, active === tab.section ? 'text-volt' : 'text-mist hover:text-chalk']"
      @click="router.push({ name: tab.to })"
    >
      <span
        v-if="active === tab.section"
        class="absolute top-0 h-0.5 w-10 rounded-full bg-volt shadow-[0_0_12px] shadow-volt"
        aria-hidden="true"
      />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-6 w-6"
        aria-hidden="true"
      >
        <path :d="tab.icon" />
      </svg>
      <span class="eyebrow">{{ tab.label }}</span>
    </button>

    <button
      type="button"
      :aria-current="active === 'exercises' ? 'page' : undefined"
      :class="[
        tabClass,
        accountOpen || active === 'exercises' ? 'text-volt' : 'text-mist hover:text-chalk',
      ]"
      @click="accountOpen = true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-6 w-6"
        aria-hidden="true"
      >
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 20a7 7 0 0114 0" />
      </svg>
      <span class="eyebrow">Account</span>
    </button>
  </nav>

  <AccountSheet v-model:open="accountOpen" />
</template>
