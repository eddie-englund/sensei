<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useExercisesStore, type Exercise } from '@/stores/exercises'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppButton from '@/components/AppButton.vue'
import AddExerciseSheet from '@/components/AddExerciseSheet.vue'

const props = defineProps<{ modelValue: string | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const exercisesStore = useExercisesStore()
const isOpen = ref(false)
const addOpen = ref(false)
const search = ref('')

onMounted(() => {
  exercisesStore.fetchExercises()
})

const selected = computed(() =>
  exercisesStore.exercises.find((exercise) => exercise.id === props.modelValue),
)

const filtered = computed(() =>
  exercisesStore.exercises.filter((exercise) =>
    exercise.name.toLowerCase().includes(search.value.toLowerCase()),
  ),
)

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
  search.value = ''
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
      <input
        v-model="search"
        type="text"
        placeholder="Search exercises…"
        class="field w-full px-4 py-3"
      />
      <div class="flex-1 overflow-y-auto">
        <div v-for="[group, exercises] in grouped" :key="group" class="mb-4">
          <p class="eyebrow mb-1 px-1 text-volt">
            {{ group }}
          </p>
          <button
            v-for="exercise in exercises"
            :key="exercise.id"
            type="button"
            class="block min-h-11 w-full rounded-lg px-3 py-2.5 text-left text-base text-chalk transition-colors hover:bg-surface-raised"
            @click="select(exercise.id)"
          >
            {{ exercise.name }}
          </button>
        </div>
        <p v-if="filtered.length === 0" class="px-1 py-4 text-center text-sm text-mist">
          No exercises found.
        </p>
        <button
          type="button"
          class="block min-h-11 w-full rounded-lg px-3 py-2.5 text-left text-base font-semibold text-volt transition-colors hover:bg-surface-raised"
          @click="addOpen = true"
        >
          + Add custom exercise
        </button>
      </div>
      <AppButton variant="ghost" @click="isOpen = false">Close</AppButton>
    </AppBottomSheet>

    <AddExerciseSheet v-model:open="addOpen" @created="onCreated" />
  </div>
</template>
