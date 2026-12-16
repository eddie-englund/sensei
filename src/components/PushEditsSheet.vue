<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMesocyclesStore, type PushResult, type TemplateHolder } from '@/stores/mesocycles'
import { useExercisesStore } from '@/stores/exercises'
import { nameEdit, summarizeDays, type PlanEdit } from '@/utils/planEdits'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSkeleton from '@/components/AppSkeleton.vue'
import AppButton from '@/components/AppButton.vue'
import PlanChangeList from '@/components/PlanChangeList.vue'
import PlanDayGrid from '@/components/PlanDayGrid.vue'

/**
 * Coach only. After an edit is saved, sends the same edit to the template and
 * to the people who use it. Shows the effect for each person before it sends.
 */
const props = withDefaults(
  defineProps<{
    templateId: string
    templateName: string
    edits: PlanEdit[]
    /** The mesocycle that has the edits already. */
    savedMesocycleId?: string | null
    /** False: the template has the edits already. */
    offerTemplate?: boolean
    dayNames?: Record<number, string>
  }>(),
  { savedMesocycleId: null, offerTemplate: true, dayNames: () => ({}) },
)

const emit = defineEmits<{ closed: [] }>()
const open = defineModel<boolean>('open', { default: false })

const mesocycles = useMesocyclesStore()
const exercisesStore = useExercisesStore()

const people = ref<TemplateHolder[]>([])
const preview = ref<PushResult | null>(null)
const selected = ref<string[]>([])
const includeTemplate = ref(true)
const loading = ref(false)
const sending = ref(false)
const errorMessage = ref('')
/** The result of the push. Not null: the sheet shows the confirmation. */
const sent = ref<{ template: boolean; people: number } | null>(null)

const changes = computed(() =>
  props.edits.map((edit) =>
    nameEdit(
      edit,
      (id) => exercisesStore.exercises.find((exercise) => exercise.id === id)?.name ?? 'Exercise',
      (day) => props.dayNames[day],
    ),
  ),
)

const rows = computed(() =>
  people.value.map((person) => {
    const result = preview.value?.people.find((item) => item.mesocycle_id === person.mesocycle_id)
    return {
      ...person,
      days: result?.days ?? [],
      // A rep range changes no day, but it changes the mesocycle.
      hasEffect: (result?.applied.length ?? 0) > 0,
      summary:
        result && result.applied.length > 0 && !result.days.some((day) => day.state === 'changed')
          ? 'Only the rep range changes'
          : summarizeDays(result?.days ?? []),
    }
  }),
)

const selectable = computed(() => rows.value.filter((row) => row.hasEffect))
const allSelected = computed(
  () => selectable.value.length > 0 && selected.value.length === selectable.value.length,
)

const sendLabel = computed(() => {
  const count = selected.value.length
  const targets = [
    ...(props.offerTemplate && includeTemplate.value ? ['template'] : []),
    ...(count > 0 ? [`${count} ${count === 1 ? 'person' : 'people'}`] : []),
  ]
  return targets.length > 0 ? `Send to ${targets.join(' and ')}` : 'Select who gets the changes'
})
const canSend = computed(
  () =>
    preview.value !== null &&
    !sending.value &&
    (selected.value.length > 0 || (props.offerTemplate && includeTemplate.value)),
)

async function load() {
  loading.value = true
  errorMessage.value = ''
  preview.value = null
  sent.value = null
  people.value = []
  selected.value = []
  includeTemplate.value = props.offerTemplate

  const { holders, error } = await mesocycles.fetchTemplateHolders(props.templateId)
  if (error) {
    errorMessage.value = error.message
    loading.value = false
    return
  }
  people.value = holders.filter(
    (holder) => holder.is_active && holder.mesocycle_id !== props.savedMesocycleId,
  )

  const { result, error: previewError } = await mesocycles.pushEdits({
    templateId: props.templateId,
    edits: props.edits,
    includeTemplate: props.offerTemplate,
    mesocycleIds: people.value.map((person) => person.mesocycle_id),
    preview: true,
  })
  if (previewError) errorMessage.value = previewError.message
  preview.value = result
  selected.value = selectable.value.map((row) => row.mesocycle_id)
  loading.value = false
}

watch(
  open,
  (isOpen, wasOpen) => {
    if (isOpen) void load()
    else if (wasOpen) emit('closed')
  },
  { immediate: true },
)

function toggleAll() {
  selected.value = allSelected.value ? [] : selectable.value.map((row) => row.mesocycle_id)
}

async function send() {
  if (!canSend.value) return
  sending.value = true
  errorMessage.value = ''
  const template = props.offerTemplate && includeTemplate.value
  const { error } = await mesocycles.pushEdits({
    templateId: props.templateId,
    edits: props.edits,
    includeTemplate: template,
    mesocycleIds: selected.value,
    preview: false,
  })
  sending.value = false

  if (error) {
    errorMessage.value = error.message || 'Could not send the changes. Try again.'
    return
  }
  sent.value = { template, people: selected.value.length }
}
</script>

<template>
  <AppBottomSheet v-model:open="open" max-width-class="sm:max-w-md">
    <template v-if="sent">
      <AppSheetHeader eyebrow="Done" title="Changes sent" @close="open = false" />
      <div class="flex items-center gap-4 rounded-xl bg-volt px-4 py-4 text-ink" role="status">
        <span class="display animate-pop text-5xl tabular-nums">
          {{ sent.people || '✓' }}
        </span>
        <p class="text-sm leading-snug font-medium">
          <template v-if="sent.people > 0">
            {{ sent.people === 1 ? 'Person has' : 'People have' }} the changes now. Each one sees a
            note the next time they open the app.
          </template>
          <template v-if="sent.template">
            {{
              sent.people > 0 ? 'The template changed too.' : 'The template has the changes now.'
            }}
          </template>
        </p>
      </div>
      <AppButton @click="open = false">Close</AppButton>
    </template>

    <template v-else>
      <AppSheetHeader
        :eyebrow="offerTemplate ? 'Your mesocycle is saved' : 'The template is saved'"
        title="Send to others?"
        @close="open = false"
      />

      <div class="-mx-5 flex min-h-0 flex-col gap-4 overflow-y-auto px-5 py-0.5">
        <PlanChangeList :changes="changes" />

        <template v-if="loading">
          <p class="text-sm text-mist" aria-hidden="true">
            Calculating what changes for each person…
          </p>
          <AppSkeleton label="Calculating what changes for each person" class="flex flex-col gap-2">
            <div
              v-for="person in 2"
              :key="person"
              class="flex items-center gap-3 rounded-xl border border-line px-3 py-3"
              :style="{ '--bone-delay': `${(person - 1) * 80}ms` }"
            >
              <div class="bone h-5 w-5 shrink-0 rounded-sm" />
              <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                <div class="bone my-1 h-3 w-32 rounded-sm" />
                <div class="bone my-1 h-3 w-40 max-w-full rounded-sm" />
              </div>
              <div class="bone h-7 w-14 shrink-0 rounded-sm" />
            </div>
          </AppSkeleton>
        </template>

        <template v-else-if="preview">
          <label
            v-if="offerTemplate"
            class="flex items-center gap-3 rounded-xl border px-3 py-3 transition-colors"
            :class="includeTemplate ? 'border-volt/50 bg-volt/5' : 'border-line'"
          >
            <input v-model="includeTemplate" type="checkbox" class="h-5 w-5 shrink-0 accent-volt" />
            <span class="flex min-w-0 flex-col">
              <span class="truncate text-sm font-semibold text-chalk">
                Template: {{ templateName }}
              </span>
              <span class="text-sm text-mist">For people who start it from now on</span>
            </span>
          </label>

          <section class="flex flex-col gap-2" aria-label="People">
            <div class="flex min-h-9 items-center justify-between gap-3">
              <h3 class="eyebrow text-mist">In progress now · {{ people.length }}</h3>
              <AppButton v-if="selectable.length > 1" variant="ghost" @click="toggleAll">
                {{ allSelected ? 'Clear all' : 'Select all' }}
              </AppButton>
            </div>

            <p v-if="people.length === 0" class="text-sm text-mist">
              No other person has an active mesocycle from this template.
            </p>

            <label
              v-for="row in rows"
              :key="row.mesocycle_id"
              class="flex items-center gap-3 rounded-xl border px-3 py-3 transition-colors"
              :class="[
                selected.includes(row.mesocycle_id) ? 'border-volt/50 bg-volt/5' : 'border-line',
                row.hasEffect ? '' : 'opacity-60',
              ]"
            >
              <input
                v-model="selected"
                type="checkbox"
                :value="row.mesocycle_id"
                :disabled="!row.hasEffect"
                class="h-5 w-5 shrink-0 accent-volt"
              />
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="truncate text-sm font-semibold text-chalk">
                  {{ row.is_me ? 'You' : row.email }}
                </span>
                <span class="text-sm leading-snug text-mist">{{ row.summary }}</span>
              </span>
              <PlanDayGrid :days="row.days" class="shrink-0" />
            </label>

            <div v-if="people.length > 0" class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mist">
              <span class="flex items-center gap-1.5">
                <span class="h-2 w-2.5 rounded-xs bg-volt" aria-hidden="true" /> Changes
              </span>
              <span class="flex items-center gap-1.5">
                <span class="h-2 w-2.5 rounded-xs bg-mist/50" aria-hidden="true" /> Completed
              </span>
              <span class="flex items-center gap-1.5">
                <span
                  class="h-2 w-2.5 rounded-xs border border-dashed border-chalk/70"
                  aria-hidden="true"
                />
                Has logged sets
              </span>
            </div>
          </section>
        </template>
      </div>

      <p v-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>

      <div class="flex flex-col gap-1">
        <AppButton :disabled="!canSend" @click="send">
          {{ sending ? 'Sending…' : sendLabel }}
        </AppButton>
        <AppButton variant="ghost" class="min-h-11" @click="open = false">Not now</AppButton>
      </div>
    </template>
  </AppBottomSheet>
</template>
