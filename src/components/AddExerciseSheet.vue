<script setup lang="ts">
import { ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useExercisesStore, type Exercise } from '@/stores/exercises'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppButton from '@/components/AppButton.vue'

const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'abs',
  'forearms',
] as const

const EQUIPMENT_TYPES = [
  'free-weight',
  'cable',
  'machine',
  'bodyweight',
  'bodyweight-loadable',
  'other',
] as const

function label(value: string) {
  return value
    .split('-')
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(' ')
}

const emit = defineEmits<{ created: [Exercise] }>()

const open = defineModel<boolean>('open', { default: false })

const auth = useAuthStore()
const exercisesStore = useExercisesStore()

const draftName = ref('')
const draftMuscleGroup = ref<string>(MUSCLE_GROUPS[0])
const draftEquipment = ref<string>(EQUIPMENT_TYPES[0])
const draftAppWide = ref(false)
const saving = ref(false)
const errorMessage = ref('')

watch(open, (isOpen) => {
  if (isOpen) {
    draftName.value = ''
    draftMuscleGroup.value = MUSCLE_GROUPS[0]
    draftEquipment.value = EQUIPMENT_TYPES[0]
    draftAppWide.value = false
    errorMessage.value = ''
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

  const appWide = auth.isAdmin && draftAppWide.value

  saving.value = true
  errorMessage.value = ''

  const { data, error } = await exercisesStore.createExercise({
    name,
    muscleGroup: draftMuscleGroup.value,
    equipment: draftEquipment.value,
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
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader title="Add custom exercise" @close="close" />

    <input
      v-model="draftName"
      type="text"
      placeholder="Exercise name"
      class="field w-full px-4 py-3"
    />

    <select v-model="draftMuscleGroup" class="field w-full px-4 py-3">
      <option v-for="group in MUSCLE_GROUPS" :key="group" :value="group">
        {{ label(group) }}
      </option>
    </select>

    <select v-model="draftEquipment" class="field w-full px-4 py-3">
      <option v-for="equipment in EQUIPMENT_TYPES" :key="equipment" :value="equipment">
        {{ label(equipment) }}
      </option>
    </select>

    <label v-if="auth.isAdmin" class="flex min-h-11 items-center gap-3 text-sm text-chalk">
      <input v-model="draftAppWide" type="checkbox" class="h-5 w-5 accent-volt" />
      Add as app-wide exercise
    </label>

    <p v-if="errorMessage" class="text-sm text-ember">{{ errorMessage }}</p>

    <AppButton :disabled="saving" @click="save">
      {{ saving ? 'Adding…' : 'Add exercise' }}
    </AppButton>
  </AppBottomSheet>
</template>
