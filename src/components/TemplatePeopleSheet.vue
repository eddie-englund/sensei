<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  useMesocyclesStore,
  type MesocycleTemplate,
  type TemplateHolder,
} from '@/stores/mesocycles'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSkeleton from '@/components/AppSkeleton.vue'
import AppButton from '@/components/AppButton.vue'
import AppProgressBar from '@/components/AppProgressBar.vue'

/** Coach only: who uses the template, and the way to change it. */
const props = defineProps<{ template: MesocycleTemplate | null }>()
defineEmits<{ edit: [templateId: string] }>()
const open = defineModel<boolean>('open', { default: false })

const mesocycles = useMesocyclesStore()

const holders = ref<TemplateHolder[]>([])
const loading = ref(false)
const errorMessage = ref('')

const groups = computed(() =>
  [
    { label: 'In progress', holders: holders.value.filter((holder) => holder.is_active) },
    { label: 'Ended', holders: holders.value.filter((holder) => !holder.is_active) },
  ].filter((group) => group.holders.length > 0),
)

watch(open, async (isOpen) => {
  if (!isOpen || !props.template) return
  loading.value = true
  errorMessage.value = ''
  holders.value = []
  const result = await mesocycles.fetchTemplateHolders(props.template.id)
  holders.value = result.holders
  errorMessage.value = result.error?.message ?? ''
  loading.value = false
})
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader
      eyebrow="Template"
      :title="template?.name ?? 'Template'"
      @close="open = false"
    />

    <div class="-mx-5 flex min-h-0 flex-col gap-5 overflow-y-auto px-5">
      <AppSkeleton v-if="loading" label="Loading the people" class="flex flex-col gap-1">
        <p class="eyebrow text-mist">In progress</p>
        <div class="flex flex-col divide-y divide-line">
          <div
            v-for="person in 3"
            :key="person"
            class="flex flex-col gap-2 py-3"
            :style="{ '--bone-delay': `${(person - 1) * 80}ms` }"
          >
            <div class="flex h-5 items-center justify-between gap-3">
              <div class="bone h-3 w-40 rounded-sm" />
              <div class="bone h-3 w-20 shrink-0 rounded-sm" />
            </div>
            <div class="bone h-1.5 rounded-full" />
          </div>
        </div>
      </AppSkeleton>
      <p v-else-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>
      <p v-else-if="holders.length === 0" class="text-sm leading-relaxed text-mist">
        No person uses this template now. When a person starts a mesocycle from it, you see their
        progress here.
      </p>

      <section v-for="group in groups" :key="group.label" class="flex flex-col gap-1">
        <h3 class="eyebrow text-mist">{{ group.label }} · {{ group.holders.length }}</h3>
        <ul class="flex flex-col divide-y divide-line">
          <li
            v-for="holder in group.holders"
            :key="holder.mesocycle_id"
            class="flex flex-col gap-2 py-3"
            data-template-holder
          >
            <div class="flex items-baseline justify-between gap-3">
              <p
                class="min-w-0 truncate text-sm font-semibold"
                :class="holder.is_active ? 'text-chalk' : 'text-mist'"
              >
                {{ holder.is_me ? 'You' : holder.email }}
              </p>
              <p class="shrink-0 text-sm tabular-nums text-mist">
                {{ holder.days_completed }} of {{ holder.days_total }} days
              </p>
            </div>
            <AppProgressBar
              v-if="holder.is_active"
              :value="holder.days_completed"
              :max="holder.days_total"
              :label="`Progress of ${holder.is_me ? 'you' : holder.email}`"
            />
          </li>
        </ul>
      </section>
    </div>

    <AppButton v-if="template" @click="$emit('edit', template.id)">Edit exercises</AppButton>
  </AppBottomSheet>
</template>
