<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useExercisesStore, type Exercise } from '@/stores/exercises'
import { optionLabel } from '@/utils/exerciseOptions'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppButton from '@/components/AppButton.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSegmentedControl from '@/components/AppSegmentedControl.vue'
import AddExerciseSheet from '@/components/AddExerciseSheet.vue'

const props = withDefaults(
  defineProps<{
    modelValue: string | null
    /** Show only the exercises of this muscle group. */
    muscleGroup?: string | null
    /** Lets the user change from the muscle group to all exercises. */
    allowAllMuscles?: boolean
  }>(),
  { muscleGroup: null, allowAllMuscles: false },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const exercisesStore = useExercisesStore()
const isOpen = ref(false)
const addOpen = ref(false)
const search = ref('')
const scope = ref<'muscle' | 'all'>('muscle')

onMounted(() => {
  exercisesStore.fetchExercises()
})

watch(isOpen, (open) => {
  if (!open) return
  search.value = ''
  scope.value = 'muscle'
})

const selected = computed(() =>
  exercisesStore.exercises.find((exercise) => exercise.id === props.modelValue),
)

/** The muscle group that the list shows. null shows all muscle groups. */
const activeMuscleGroup = computed(() => (scope.value === 'muscle' ? props.muscleGroup : null))

const scopeOptions = computed(() => [
  { value: 'muscle' as const, label: optionLabel(props.muscleGroup ?? '') },
  { value: 'all' as const, label: 'All muscles' },
])

const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return exercisesStore.exercises.filter(
    (exercise) =>
      (activeMuscleGroup.value === null || exercise.muscle_group === activeMuscleGroup.value) &&
      exercise.name.toLowerCase().includes(query),
  )
})

const grouped = computed(() => {
  const groups = new Map<string, Exercise[]>()
  for (const exercise of filtered.value) {
    const list = groups.get(exercise.muscle_group) ?? []
    list.push(exercise)
    groups.set(exercise.muscle_group, list)
  }
  return groups
})

function select(exerciseId: string) {
  emit('update:modelValue', exerciseId)
  isOpen.value = false
}

function onCreated(exercise: Exercise) {
  select(exercise.id)
}
</script>

<template>
  <div>
    <button
      type="button"
      class="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised px-3 py-2.5 text-left text-sm transition-colors hover:border-volt/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt/50"
      :class="selected ? 'font-medium text-chalk' : 'text-mist'"
      @click="isOpen = true"
    >
      <span class="truncate">{{ selected?.name ?? 'Select exercise' }}</span>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-4 w-4 shrink-0 text-mist"
        aria-hidden="true"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>

    <AppBottomSheet v-model:open="isOpen">
      <!-- A fixed height: the sheet does not change size when the list changes. -->
      <div class="flex h-[70vh] min-h-0 flex-col gap-3" data-exercise-sheet>
        <AppSheetHeader
          :title="activeMuscleGroup ? optionLabel(activeMuscleGroup) : 'All muscles'"
          eyebrow="Select exercise"
          @close="isOpen = false"
        />

        <div class="flex items-center gap-2">
          <input
            v-model="search"
            type="search"
            placeholder="Search exercises…"
            aria-label="Search exercises"
            class="field min-w-0 flex-1 px-4 py-3"
          />
          <AppButton
            variant="secondary"
            class="shrink-0 !px-4 !text-sm text-volt"
            aria-label="Add custom exercise"
            @click="addOpen = true"
          >
            + Custom
          </AppButton>
        </div>

        <AppSegmentedControl
          v-if="muscleGroup && allowAllMuscles"
          v-model="scope"
          label="Exercises to show"
          :options="scopeOptions"
          size="sm"
        />

        <div class="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2">
          <div v-for="[group, exercises] in grouped" :key="group" class="mb-3 last:mb-0">
            <p
              v-if="activeMuscleGroup === null"
              class="eyebrow sticky top-0 bg-surface px-1 py-1.5 text-volt"
            >
              {{ group }}
            </p>
            <button
              v-for="exercise in exercises"
              :key="exercise.id"
              type="button"
              :aria-current="exercise.id === modelValue ? 'true' : undefined"
              class="block min-h-11 w-full rounded-lg px-3 py-2.5 text-left text-base transition-colors hover:bg-surface-raised"
              :class="
                exercise.id === modelValue ? 'bg-volt/10 font-semibold text-volt' : 'text-chalk'
              "
              @click="select(exercise.id)"
            >
              {{ exercise.name }}
            </button>
          </div>
          <p v-if="filtered.length === 0" class="px-1 py-6 text-center text-sm text-mist">
            No exercises found. Use <span class="text-volt">+ Custom</span> to add one.
          </p>
        </div>
      </div>
    </AppBottomSheet>

    <AddExerciseSheet
      v-model:open="addOpen"
      :default-name="search.trim()"
      :default-muscle-group="muscleGroup"
      @created="onCreated"
    />
  </div>
</template>
