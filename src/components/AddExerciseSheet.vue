<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useExercisesStore, type Exercise } from '@/stores/exercises'
import { EQUIPMENT_TYPES, MUSCLE_GROUPS, optionLabel as label } from '@/utils/exerciseOptions'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import AppButton from '@/components/AppButton.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'

/** Give an exercise to edit it. Without one, the sheet adds a new exercise. */
const props = withDefaults(
  defineProps<{
    exercise?: Exercise | null
    /** The name and the muscle group that a new exercise starts with. */
    defaultName?: string
    defaultMuscleGroup?: string | null
  }>(),
  { exercise: null, defaultName: '', defaultMuscleGroup: null },
)

const emit = defineEmits<{ created: [Exercise]; updated: [Exercise]; deleted: [string] }>()

const open = defineModel<boolean>('open', { default: false })

const auth = useAuthStore()
const exercisesStore = useExercisesStore()

const isEdit = computed(() => props.exercise !== null)

const draftName = ref('')
const draftMuscleGroup = ref<string>(MUSCLE_GROUPS[0])
const draftEquipment = ref<string>(EQUIPMENT_TYPES[0])
const draftSecondary = ref<string[]>([])

const secondaryOptions = computed(() =>
  MUSCLE_GROUPS.filter((group) => group !== draftMuscleGroup.value),
)

watch(draftMuscleGroup, (primary) => {
  draftSecondary.value = draftSecondary.value.filter((group) => group !== primary)
})

function toggleSecondary(group: string) {
  draftSecondary.value = draftSecondary.value.includes(group)
    ? draftSecondary.value.filter((item) => item !== group)
    : [...draftSecondary.value, group]
}
const draftAppWide = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const confirmDeleteOpen = ref(false)

watch(open, (isOpen) => {
  if (isOpen) {
    const exercise = props.exercise
    draftName.value = exercise?.name ?? props.defaultName
    draftMuscleGroup.value = exercise?.muscle_group ?? props.defaultMuscleGroup ?? MUSCLE_GROUPS[0]
    draftEquipment.value = exercise?.equipment ?? EQUIPMENT_TYPES[0]
    draftSecondary.value = [...(exercise?.secondary_muscle_groups ?? [])]
    draftAppWide.value = false
    errorMessage.value = ''
    confirmDeleteOpen.value = false
  }
})

function close() {
  open.value = false
}

async function save() {
  const name = draftName.value.trim()
  if (!name) {
    errorMessage.value = 'Enter a name.'
    return
  }

  const input = {
    name,
    muscleGroup: draftMuscleGroup.value,
    secondaryMuscleGroups: draftSecondary.value,
    equipment: draftEquipment.value,
  }

  saving.value = true
  errorMessage.value = ''

  if (props.exercise) {
    const { data, error } = await exercisesStore.updateExercise(props.exercise.id, input)
    saving.value = false
    if (error) {
      errorMessage.value = error.message
      return
    }
    emit('updated', data)
    close()
    return
  }

  const appWide = auth.isAdmin && draftAppWide.value
  const { data, error } = await exercisesStore.createExercise({
    ...input,
    createdBy: appWide ? null : auth.user!.id,
    isCustom: !appWide,
  })

  saving.value = false

  if (error) {
    errorMessage.value = error.message
    return
  }

  emit('created', data)
  close()
}

async function confirmDelete() {
  confirmDeleteOpen.value = false
  if (!props.exercise) return

  const id = props.exercise.id
  saving.value = true
  errorMessage.value = ''
  const { error } = await exercisesStore.deleteExercise(id)
  saving.value = false

  if (error) {
    errorMessage.value = error.message
    return
  }

  emit('deleted', id)
  close()
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="isEdit ? 'Edit exercise' : 'Add custom exercise'" @close="close" />

    <div class="-mx-5 flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-1">
      <input
        v-model="draftName"
        type="text"
        placeholder="Exercise name"
        aria-label="Exercise name"
        class="field w-full px-4 py-3"
      />

      <select v-model="draftMuscleGroup" aria-label="Muscle group" class="field w-full px-4 py-3">
        <option v-for="group in MUSCLE_GROUPS" :key="group" :value="group">
          {{ label(group) }}
        </option>
      </select>

      <fieldset class="flex flex-col gap-2">
        <legend class="eyebrow mb-2 text-mist">Also trains (counts as half a set)</legend>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="group in secondaryOptions"
            :key="group"
            type="button"
            :aria-pressed="draftSecondary.includes(group)"
            class="min-h-9 rounded-full border px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
            :class="
              draftSecondary.includes(group)
                ? 'border-volt bg-volt/15 text-volt'
                : 'border-line text-mist hover:border-volt/50 hover:text-chalk'
            "
            @click="toggleSecondary(group)"
          >
            {{ label(group) }}
          </button>
        </div>
      </fieldset>

      <select v-model="draftEquipment" aria-label="Equipment" class="field w-full px-4 py-3">
        <option v-for="equipment in EQUIPMENT_TYPES" :key="equipment" :value="equipment">
          {{ label(equipment) }}
        </option>
      </select>

      <label
        v-if="auth.isAdmin && !isEdit"
        class="flex min-h-11 items-center gap-3 text-sm text-chalk"
      >
        <input v-model="draftAppWide" type="checkbox" class="h-5 w-5 accent-volt" />
        Add as app-wide exercise
      </label>
    </div>

    <p v-if="errorMessage" role="alert" class="text-sm text-ember">{{ errorMessage }}</p>

    <AppButton :disabled="saving" @click="save">
      <template v-if="isEdit">{{ saving ? 'Saving…' : 'Save changes' }}</template>
      <template v-else>{{ saving ? 'Adding…' : 'Add exercise' }}</template>
    </AppButton>

    <AppSheetAction
      v-if="isEdit"
      tone="danger"
      :disabled="saving"
      @click="confirmDeleteOpen = true"
    >
      Delete exercise
    </AppSheetAction>

    <AppConfirmDialog
      :open="confirmDeleteOpen"
      title="Delete exercise?"
      :message="`${exercise?.name ?? 'This exercise'} will be removed from the library. You cannot undo this.`"
      confirm-label="Delete"
      danger
      @confirm="confirmDelete"
      @cancel="confirmDeleteOpen = false"
    />
  </AppBottomSheet>
</template>
