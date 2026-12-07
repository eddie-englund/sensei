<script setup lang="ts">
import { ref, watch } from 'vue'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppButton from '@/components/AppButton.vue'

const props = defineProps<{
  exerciseName: string
  initialContent: string
  initialPinned: boolean
}>()

const emit = defineEmits<{
  save: [{ content: string; pinned: boolean }]
}>()

const open = defineModel<boolean>('open', { default: false })

const draftContent = ref('')
const draftPinned = ref(false)

function close() {
  open.value = false
}

watch(
  open,
  (isOpen) => {
    if (isOpen) {
      draftContent.value = props.initialContent
      draftPinned.value = props.initialPinned
    }
  },
  { immediate: true },
)

function save() {
  emit('save', { content: draftContent.value, pinned: draftPinned.value })
  close()
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="exerciseName" @close="close" />

    <textarea
      v-model="draftContent"
      maxlength="500"
      rows="4"
      placeholder="Note for this exercise…"
      class="field resize-none px-3 py-2"
    />

    <label class="flex min-h-11 items-center gap-3 text-sm text-chalk">
      <input v-model="draftPinned" type="checkbox" class="h-5 w-5 accent-volt" />
      Pin to exercise — show every week
    </label>

    <AppButton @click="save">Save</AppButton>
  </AppBottomSheet>
</template>
