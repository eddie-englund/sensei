<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { refDebounced } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'
import { useExercisesStore, type Exercise } from '@/stores/exercises'
import { MUSCLE_GROUPS, optionLabel } from '@/utils/exerciseOptions'
import AddExerciseSheet from '@/components/AddExerciseSheet.vue'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppPageHeader from '@/components/AppPageHeader.vue'

type Scope = 'all' | 'app-wide' | 'mine'

const auth = useAuthStore()
const exercisesStore = useExercisesStore()

const loading = ref(true)
const search = ref('')
const debouncedSearch = refDebounced(search, 120)
const scope = ref<Scope>('all')

const sheetOpen = ref(false)
const editing = ref<Exercise | null>(null)

onMounted(async () => {
  await exercisesStore.fetchExercises({ force: true })
  loading.value = false
})

function isMine(exercise: Exercise) {
  return exercise.created_by != null
}

function canEdit(exercise: Exercise) {
  if (exercise.created_by == null) return auth.isAdmin
  return exercise.created_by === auth.user?.id
}

const counts = computed(() => {
  const mine = exercisesStore.exercises.filter(isMine).length
  return {
    all: exercisesStore.exercises.length,
    'app-wide': exercisesStore.exercises.length - mine,
    mine,
  }
})

const scopes: { value: Scope; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'app-wide', label: 'App-wide' },
  { value: 'mine', label: 'Mine' },
]

const visible = computed(() => {
  const query = debouncedSearch.value.trim().toLowerCase()
  return exercisesStore.exercises.filter((exercise) => {
    if (scope.value === 'mine' && !isMine(exercise)) return false
    if (scope.value === 'app-wide' && isMine(exercise)) return false
    return !query || exercise.name.toLowerCase().includes(query)
  })
})

/** Sections in the anatomical order of MUSCLE_GROUPS; empty groups are left out. */
const sections = computed(() =>
  MUSCLE_GROUPS.map((group) => ({
    group,
    exercises: visible.value.filter((exercise) => exercise.muscle_group === group),
  })).filter((section) => section.exercises.length > 0),
)

function details(exercise: Exercise) {
  const parts = [optionLabel(exercise.equipment)]
  const secondary = exercise.secondary_muscle_groups ?? []
  if (secondary.length > 0) parts.push(`+ ${secondary.map(optionLabel).join(', ')}`)
  return parts.join(' · ')
}

function openAdd() {
  editing.value = null
  sheetOpen.value = true
}

function openEdit(exercise: Exercise) {
  if (!canEdit(exercise)) return
  editing.value = exercise
  sheetOpen.value = true
}
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader title="Exercises" :eyebrow="`Library · ${counts.all}`">
      <AppButton variant="icon" aria-label="Add exercise" @click="openAdd">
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
          <path d="M12 5v14M5 12h14" />
        </svg>
      </AppButton>
    </AppPageHeader>

    <div
      class="sticky top-0 z-20 flex flex-col gap-3 border-b border-line/60 bg-ink/85 px-5 pt-1 pb-3 backdrop-blur-md"
    >
      <div class="relative">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-mist"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4 4" />
        </svg>
        <input
          v-model="search"
          type="search"
          placeholder="Search exercises…"
          aria-label="Search exercises"
          class="field w-full py-3 pr-4 pl-10"
        />
      </div>

      <div
        role="group"
        aria-label="Show"
        class="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface p-1"
      >
        <button
          v-for="item in scopes"
          :key="item.value"
          type="button"
          :aria-pressed="scope === item.value"
          class="flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
          :class="
            scope === item.value
              ? 'bg-volt text-ink'
              : 'text-mist hover:bg-surface-raised hover:text-chalk'
          "
          @click="scope = item.value"
        >
          {{ item.label }}
          <span
            class="font-mono text-xs tabular-nums"
            :class="scope === item.value ? 'text-ink/60' : 'text-mist/70'"
          >
            {{ counts[item.value] }}
          </span>
        </button>
      </div>
    </div>

    <main class="flex flex-1 flex-col gap-7 px-5 pt-5 pb-8">
      <p class="eyebrow flex items-center gap-2 text-mist">
        <span class="h-1.5 w-1.5 rounded-full bg-volt" aria-hidden="true" />
        <template v-if="auth.isAdmin">Admin · you can change every exercise</template>
        <template v-else>App-wide exercises are read-only · yours are editable</template>
      </p>

      <p v-if="loading" class="text-sm text-mist">Loading…</p>

      <div
        v-else-if="sections.length === 0"
        class="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-line px-5 py-8"
      >
        <template v-if="debouncedSearch.trim()">
          <p class="display text-2xl text-chalk">No match</p>
          <p class="text-sm text-mist">No exercise matches “{{ debouncedSearch.trim() }}”.</p>
        </template>
        <template v-else>
          <p class="display text-2xl text-chalk">Nothing here yet</p>
          <p class="text-sm text-mist">Add an exercise and it shows here.</p>
        </template>
        <AppButton variant="secondary" @click="openAdd">Add exercise</AppButton>
      </div>

      <template v-else>
        <section
          v-for="(section, sectionIndex) in sections"
          :key="section.group"
          :aria-labelledby="`group-${section.group}`"
          class="flex animate-rise flex-col gap-2.5"
          :style="{ animationDelay: `${Math.min(sectionIndex, 8) * 40}ms` }"
        >
          <div class="flex items-baseline gap-3">
            <h2 :id="`group-${section.group}`" class="display text-2xl text-chalk">
              {{ optionLabel(section.group) }}
            </h2>
            <span class="h-px flex-1 translate-y-[-0.3rem] bg-line" aria-hidden="true" />
            <span class="eyebrow tabular-nums text-mist">
              {{ String(section.exercises.length).padStart(2, '0') }}
            </span>
          </div>

          <ul class="card divide-y divide-line overflow-hidden">
            <li v-for="exercise in section.exercises" :key="exercise.id">
              <component
                :is="canEdit(exercise) ? 'button' : 'div'"
                :type="canEdit(exercise) ? 'button' : undefined"
                :aria-label="canEdit(exercise) ? `Edit ${exercise.name}` : undefined"
                class="group relative flex min-h-16 w-full items-center gap-3 py-3 pr-3 pl-4 text-left outline-none"
                :class="
                  canEdit(exercise)
                    ? 'transition-colors hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-volt/50'
                    : ''
                "
                @click="openEdit(exercise)"
              >
                <span
                  class="absolute inset-y-3 left-0 w-0.5 rounded-r-full"
                  :class="isMine(exercise) ? 'bg-volt' : 'bg-transparent'"
                  aria-hidden="true"
                />
                <span class="flex min-w-0 flex-1 flex-col gap-1">
                  <span class="truncate font-semibold text-chalk">{{ exercise.name }}</span>
                  <span class="truncate font-mono text-xs text-mist">{{ details(exercise) }}</span>
                </span>

                <AppBadge v-if="isMine(exercise)" tone="done">Mine</AppBadge>

                <svg
                  v-if="canEdit(exercise)"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="h-5 w-5 shrink-0 text-mist transition-colors group-hover:text-volt"
                  aria-hidden="true"
                >
                  <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
                </svg>
                <template v-else>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    class="h-4 w-4 shrink-0 text-mist/50"
                    aria-hidden="true"
                  >
                    <rect x="5" y="11" width="14" height="9" rx="2" />
                    <path d="M8 11V8a4 4 0 018 0v3" />
                  </svg>
                  <span class="sr-only">Read-only</span>
                </template>
              </component>
            </li>
          </ul>
        </section>
      </template>
    </main>

    <AddExerciseSheet v-model:open="sheetOpen" :exercise="editing" />
  </div>
</template>
