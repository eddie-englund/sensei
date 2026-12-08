<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { activeNavSection, type NavSection } from '@/utils/navigation'
import AccountSheet from '@/components/AccountSheet.vue'

const emit = defineEmits<{ navigate: [] }>()

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const accountOpen = ref(false)

type NavTarget = '/' | '/workouts/list' | '/mesocycles/plan' | '/insights/' | '/exercises'

const links: {
  section: NavSection
  label: string
  to: NavTarget
}[] = [
  { section: 'today', label: 'Today', to: '/' },
  { section: 'workouts', label: 'View workouts', to: '/workouts/list' },
  { section: 'plan', label: 'Plan mesocycle', to: '/mesocycles/plan' },
  { section: 'insights', label: 'Insights', to: '/insights/' },
  { section: 'exercises', label: 'Exercises', to: '/exercises' },
]

function goTo(name: NavTarget) {
  router.push({ name })
  emit('navigate')
}

function signOut() {
  auth.signOut()
  emit('navigate')
}
</script>

<template>
  <button
    v-for="link in links"
    :key="link.section"
    type="button"
    :aria-current="activeNavSection(route.name) === link.section ? 'page' : undefined"
    class="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-left text-base outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
    :class="
      activeNavSection(route.name) === link.section
        ? 'bg-volt/10 font-semibold text-volt'
        : 'text-chalk hover:bg-surface-raised hover:text-volt'
    "
    @click="goTo(link.to)"
  >
    <span
      class="h-1.5 w-1.5 rounded-full"
      :class="activeNavSection(route.name) === link.section ? 'bg-volt' : 'bg-line'"
      aria-hidden="true"
    />
    {{ link.label }}
  </button>

  <div class="mt-auto border-t border-line pt-3">
    <button
      type="button"
      class="min-h-11 w-full rounded-xl px-3 py-2.5 text-left text-base text-mist outline-none transition-colors hover:bg-surface-raised hover:text-chalk focus-visible:ring-2 focus-visible:ring-volt/50"
      @click="accountOpen = true"
    >
      Account
    </button>
    <button
      type="button"
      class="min-h-11 w-full rounded-xl px-3 py-2.5 text-left text-base text-mist outline-none transition-colors hover:bg-surface-raised hover:text-chalk focus-visible:ring-2 focus-visible:ring-volt/50"
      @click="signOut"
    >
      Sign out
    </button>
  </div>

  <AccountSheet v-model:open="accountOpen" />
</template>
