<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'
import AppPageHeader from '@/components/AppPageHeader.vue'
import PlanDaysSkeleton from '@/components/PlanDaysSkeleton.vue'
import ExercisePicker from '@/components/ExercisePicker.vue'
import PlanDayGrid from '@/components/PlanDayGrid.vue'
import PushEditsSheet from '@/components/PushEditsSheet.vue'
import RepRangeChip from '@/components/RepRangeChip.vue'
import RepRangeSheet from '@/components/RepRangeSheet.vue'
import SetStepper from '@/components/SetStepper.vue'
import SupersetToggle from '@/components/SupersetToggle.vue'
import { useDragReorder } from '@/composables/useDragReorder'
import { useExerciseSlot } from '@/composables/useExerciseSlot'
import { usePlanEditor, type EditorDay, type EditorRow } from '@/composables/usePlanEditor'
import { useExercisesStore } from '@/stores/exercises'
import { useMesocyclesStore, type MesocycleTemplate } from '@/stores/mesocycles'
import { useRepGuidelinesStore } from '@/stores/repGuidelines'
import type { PlanEdit } from '@/utils/planEdits'
import { DEFAULT_REP_RANGE, formatRepRange } from '@/utils/repGuidelines'
import {
  joinSurroundingSuperset,
  normalizeSupersets,
  toggleSupersetWithNext,
} from '@/utils/supersets'

const route = useRoute()
const router = useRouter()
const exercisesStore = useExercisesStore()
const mesocycles = useMesocyclesStore()
const repGuidelines = useRepGuidelinesStore()
const { muscleGroupOf } = useExerciseSlot()

const sourceTemplateId = route.query.template as string | undefined
const sourceMesocycleId = route.query.mesocycle as string | undefined
const kind = sourceTemplateId ? 'template' : 'mesocycle'
const planId = sourceTemplateId ?? sourceMesocycleId ?? ''
const noun = kind === 'template' ? 'template' : 'mesocycle'

const { loading, name, templateId, days, dayStates, dayNames, edits, repRanges, load } =
  usePlanEditor(kind, planId)
const {
  sheetOpen: repRangeSheetOpen,
  targetName: repRangeTargetName,
  targetRange: repRangeTargetRange,
} = repRanges

const { draggingKey, startDrag, moveBy } = useDragReorder()

const saving = ref(false)
const errorMessage = ref('')
/** The row that the user tried to give an exercise that the day has already. */
const duplicate = ref<{ key: string; name: string } | null>(null)

const pushTemplate = ref<MesocycleTemplate | null>(null)
const pushOpen = ref(false)
const pushedEdits = ref<PlanEdit[]>([])

// A template has no global range of its own: each user has a different one.
const fallbackRange = computed(() => (kind === 'template' ? null : repGuidelines.globalRange))
const completedCount = computed(
  () => dayStates.value.filter((day) => day.state === 'completed').length,
)

onMounted(() => {
  if (planId) void load()
  else loading.value = false
})

function exerciseName(exerciseId: string | null) {
  return exercisesStore.exercises.find((exercise) => exercise.id === exerciseId)?.name ?? 'Exercise'
}

function pickExercise(day: EditorDay, row: EditorRow, exerciseId: string) {
  const isPresent = day.rows.some((other) => other !== row && other.exerciseId === exerciseId)
  duplicate.value = isPresent ? { key: row.key, name: exerciseName(exerciseId) } : null
  if (!isPresent) row.exerciseId = exerciseId
}

function addRow(day: EditorDay) {
  day.rows.push({
    key: crypto.randomUUID(),
    exerciseId: null,
    sets: 2,
    from: null,
    supersetKey: null,
  })
}

function removeRow(day: EditorDay, key: string) {
  day.rows = day.rows.filter((row) => row.key !== key)
  normalizeSupersets(day.rows)
}

// The message is about the old state of the plan. Remove it when the user corrects the plan.
watch(
  days,
  () => {
    errorMessage.value = ''
  },
  { deep: true },
)

/** The exercises that the user removed from the day, with their index before the edit. */
function removedRows(day: EditorDay) {
  return day.before
    .map((row, index) => ({ ...row, index }))
    .filter(({ index }) => !day.rows.some((row) => row.from === index))
}

function restoreRow(day: EditorDay, index: number) {
  const original = day.before[index]!
  day.rows.splice(Math.min(index, day.rows.length), 0, {
    key: crypto.randomUUID(),
    exerciseId: original.exerciseId,
    sets: original.sets,
    from: index,
    supersetKey: null,
  })
}

/** What changed in a row, for its badge. Null: nothing. */
function rowChange(day: EditorDay, row: EditorRow): string | null {
  if (row.from === null) return row.exerciseId ? 'New' : null
  const original = day.before[row.from]!
  if (original.exerciseId !== row.exerciseId) return 'Swapped'
  const delta = row.sets - original.sets
  if (delta === 0) return null
  return `${delta > 0 ? '+' : '−'}${Math.abs(delta)} ${Math.abs(delta) === 1 ? 'set' : 'sets'}`
}

function isLinkedToNext(day: EditorDay, index: number) {
  const key = day.rows[index]?.supersetKey ?? null
  return key !== null && key === day.rows[index + 1]?.supersetKey
}

function isLinkedToPrevious(day: EditorDay, index: number) {
  return index > 0 && isLinkedToNext(day, index - 1)
}

function settleSupersets(day: EditorDay, rowKey: string) {
  joinSurroundingSuperset(
    day.rows,
    day.rows.findIndex((row) => row.key === rowKey),
  )
  normalizeSupersets(day.rows)
}

// A drag changes the list many times before it ends. Repair the supersets once, at the end.
watch(draggingKey, (key, draggedKey) => {
  if (key !== null || draggedKey === null) return
  const day = days.value.find((candidate) => candidate.rows.some((row) => row.key === draggedKey))
  if (day) settleSupersets(day, draggedKey)
})

async function moveWithKey(event: KeyboardEvent, day: EditorDay, rowKey: string, offset: number) {
  const handle = event.currentTarget as HTMLElement
  moveBy(day.rows, rowKey, offset)
  settleSupersets(day, rowKey)
  // The row moves in the DOM. Give the focus back to its handle.
  await nextTick()
  handle.focus()
}

const homeRoute: RouteLocationRaw =
  kind === 'template' ? { name: '/mesocycles/plan' } : { name: '/workouts/list' }

async function save() {
  errorMessage.value = ''
  if (days.value.some((day) => day.rows.some((row) => row.exerciseId === null))) {
    errorMessage.value = 'Pick an exercise for each new row, or remove the row.'
    return
  }
  if (days.value.some((day) => day.rows.length === 0 && day.before.length > 0)) {
    errorMessage.value = 'Each day must have at least one exercise.'
    return
  }

  saving.value = true
  const saved = edits.value
  const { error } =
    kind === 'template'
      ? await mesocycles.pushEdits({
          templateId: planId,
          edits: saved,
          includeTemplate: true,
          mesocycleIds: [],
          preview: false,
        })
      : await mesocycles.editMesocycle({ mesocycleId: planId, edits: saved })

  if (error) {
    saving.value = false
    errorMessage.value = error.message || 'Could not save the changes. Try again.'
    return
  }

  pushedEdits.value = saved
  pushTemplate.value = await mesocycles.findOwnTemplate(templateId.value)
  saving.value = false
  if (pushTemplate.value) pushOpen.value = true
  else leave()
}

const leaveTarget = ref<RouteLocationRaw | null>(null)
let canLeave = false

function leave(to: RouteLocationRaw = homeRoute) {
  canLeave = true
  leaveTarget.value = null
  void router.push(to)
}

onBeforeRouteLeave((to) => {
  if (canLeave || edits.value.length === 0 || pushedEdits.value.length > 0) return true
  leaveTarget.value = to.fullPath
  return false
})
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader
      :title="name || (loading ? '' : `Edit ${noun}`)"
      :eyebrow="`Edit ${noun}`"
      :loading="loading"
    />

    <main class="flex flex-1 flex-col gap-5 px-5 py-4">
      <p
        v-if="kind === 'template' && (loading || days.length > 0)"
        class="text-sm leading-relaxed text-mist"
      >
        Your changes go into all weeks of the template. After you save, you can also send them to
        the people who use it now.
      </p>

      <template v-if="loading">
        <div
          v-if="kind === 'mesocycle'"
          class="card flex animate-fade-in flex-col gap-3 p-4"
          aria-hidden="true"
        >
          <!-- The map of the mesocycle: one column for each week. -->
          <div class="flex gap-1.5">
            <div v-for="week in 5" :key="week" class="flex max-w-9 flex-1 flex-col gap-1.5">
              <div
                v-for="day in 4"
                :key="day"
                class="bone h-3 rounded border border-line"
                :style="{ '--bone-delay': `${week * 70}ms` }"
              />
            </div>
          </div>
          <div class="flex h-[46px] flex-col justify-around">
            <div class="bone h-3 w-full max-w-72 rounded-sm" />
            <div class="bone h-3 w-40 rounded-sm" />
          </div>
        </div>
        <PlanDaysSkeleton :label="`Loading the ${noun}`" variant="edit" />
      </template>

      <template v-else-if="days.length === 0">
        <p class="text-sm text-mist">This {{ noun }} has no workouts.</p>
        <AppButton variant="secondary" @click="leave()">Go back</AppButton>
      </template>

      <template v-else>
        <div v-if="kind === 'mesocycle'" class="card flex flex-col gap-3 p-4">
          <PlanDayGrid :days="dayStates" size="md" />
          <p class="text-sm leading-relaxed text-mist">
            <template v-if="completedCount > 0">
              <span class="font-semibold text-chalk">
                {{ completedCount }} of {{ dayStates.length }} days completed.
              </span>
              They stay as they are. Your changes go into the open days.
            </template>
            <template v-else>Your changes go into all {{ dayStates.length }} days.</template>
          </p>
        </div>

        <section
          v-for="day in days"
          :key="day.dayNumber"
          class="card flex flex-col gap-3 p-4"
          :aria-label="day.name"
        >
          <div class="flex items-baseline justify-between gap-3">
            <h2 class="display truncate text-2xl text-chalk">{{ day.name }}</h2>
            <p class="eyebrow shrink-0 text-mist">Day {{ day.dayNumber }}</p>
          </div>

          <p v-if="day.openWeeks === 0" class="text-sm text-mist">
            This day is completed in all weeks.
          </p>

          <template v-else>
            <TransitionGroup
              tag="div"
              move-class="transition-transform duration-200"
              class="flex flex-col divide-y divide-line"
              data-reorder-list
            >
              <div
                v-for="(row, rowIndex) in day.rows"
                :key="row.key"
                :data-reorder-key="row.key"
                :data-superset="row.supersetKey !== null ? '' : undefined"
                class="relative flex flex-col gap-2 py-3 first:pt-0"
                :class="draggingKey === row.key ? 'z-10 bg-surface-raised' : ''"
              >
                <!-- The rail joins the rows of one superset. -->
                <span
                  class="absolute -left-2 w-0.5 transition-colors"
                  :class="[
                    row.supersetKey !== null ? 'bg-volt' : 'bg-transparent',
                    isLinkedToPrevious(day, rowIndex) ? '-top-px' : 'top-1.5 rounded-t-full',
                    isLinkedToNext(day, rowIndex) ? 'bottom-0' : 'bottom-1.5 rounded-b-full',
                  ]"
                  aria-hidden="true"
                />
                <div class="flex items-center gap-1">
                  <AppButton
                    variant="icon"
                    class="-ml-3 cursor-grab touch-none"
                    :aria-label="`Reorder ${exerciseName(row.exerciseId)}. Use the arrow keys.`"
                    @pointerdown="startDrag($event, day.rows, row.key)"
                    @keydown.up.prevent="moveWithKey($event, day, row.key, -1)"
                    @keydown.down.prevent="moveWithKey($event, day, row.key, 1)"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" class="h-5 w-5" aria-hidden="true">
                      <circle cx="9" cy="6" r="1.6" />
                      <circle cx="15" cy="6" r="1.6" />
                      <circle cx="9" cy="12" r="1.6" />
                      <circle cx="15" cy="12" r="1.6" />
                      <circle cx="9" cy="18" r="1.6" />
                      <circle cx="15" cy="18" r="1.6" />
                    </svg>
                  </AppButton>
                  <ExercisePicker
                    :model-value="row.exerciseId"
                    :muscle-group="muscleGroupOf(row.exerciseId) ?? null"
                    allow-all-muscles
                    class="min-w-0 flex-1"
                    @update:model-value="pickExercise(day, row, $event)"
                  />
                  <AppButton
                    variant="icon"
                    class="-mr-2"
                    :aria-label="`Remove ${exerciseName(row.exerciseId)}`"
                    @click="removeRow(day, row.key)"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      class="h-5 w-5"
                      aria-hidden="true"
                    >
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </AppButton>
                </div>

                <div class="flex flex-wrap items-center gap-2 pl-9">
                  <SetStepper v-model="row.sets" :subject="exerciseName(row.exerciseId)" />
                  <RepRangeChip
                    :range="repRanges.rangeOf(row.exerciseId)"
                    :fallback="fallbackRange"
                    :subject="exerciseName(row.exerciseId)"
                    :disabled="!row.exerciseId"
                    @click="repRanges.openFor(row.exerciseId)"
                  />
                  <AppBadge v-if="rowChange(day, row)" tone="volt" class="animate-pop">
                    {{ rowChange(day, row) }}
                  </AppBadge>
                  <SupersetToggle
                    v-if="rowIndex < day.rows.length - 1"
                    class="ml-auto"
                    :linked="isLinkedToNext(day, rowIndex)"
                    @toggle="toggleSupersetWithNext(day.rows, rowIndex)"
                  />
                </div>

                <p v-if="duplicate?.key === row.key" class="pl-9 text-sm text-ember" role="alert">
                  {{ duplicate.name }} is already on this day.
                </p>
              </div>
            </TransitionGroup>

            <div
              v-for="removed in removedRows(day)"
              :key="`removed-${removed.index}`"
              class="flex items-center justify-between gap-3 rounded-xl border border-dashed border-line py-1 pr-1 pl-3"
              data-removed-row
            >
              <p class="min-w-0 truncate text-sm text-mist line-through">
                {{ exerciseName(removed.exerciseId) }}
              </p>
              <AppButton variant="ghost" @click="restoreRow(day, removed.index)">Undo</AppButton>
            </div>

            <AppButton variant="secondary" @click="addRow(day)">Add exercise</AppButton>
          </template>
        </section>

        <div
          v-if="edits.length > 0 || errorMessage"
          class="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 flex animate-rise flex-col gap-2 rounded-2xl border border-line bg-surface/95 p-3 shadow-[0_-12px_40px_-12px] shadow-ink backdrop-blur-md lg:bottom-5"
        >
          <p v-if="errorMessage" class="px-1 text-sm text-ember" role="alert">
            {{ errorMessage }}
          </p>
          <div class="flex items-center gap-4">
            <p class="flex items-baseline gap-1.5 pl-1" role="status">
              <span class="display text-3xl tabular-nums text-volt">{{ edits.length }}</span>
              <span class="text-sm text-mist">{{ edits.length === 1 ? 'change' : 'changes' }}</span>
            </p>
            <AppButton class="flex-1" :disabled="saving || edits.length === 0" @click="save">
              {{ saving ? 'Saving…' : 'Save changes' }}
            </AppButton>
          </div>
        </div>
      </template>
    </main>

    <RepRangeSheet
      v-model:open="repRangeSheetOpen"
      :title="repRangeTargetName"
      :eyebrow="`Rep range · this ${noun}`"
      :description="`This range applies to the exercise in all weeks of the ${noun}. It is saved with your other changes.`"
      :initial-range="repRangeTargetRange ?? fallbackRange ?? DEFAULT_REP_RANGE"
      :reset-label="
        repRangeTargetRange
          ? fallbackRange
            ? `Use the global range (${formatRepRange(fallbackRange)})`
            : 'Remove the range'
          : ''
      "
      @save="repRanges.saveTarget"
      @reset="repRanges.clearTarget"
    />

    <PushEditsSheet
      v-if="pushTemplate"
      v-model:open="pushOpen"
      :template-id="pushTemplate.id"
      :template-name="pushTemplate.name"
      :edits="pushedEdits"
      :saved-mesocycle-id="kind === 'mesocycle' ? planId : null"
      :offer-template="kind === 'mesocycle'"
      :day-names="dayNames"
      @closed="leave()"
    />

    <AppConfirmDialog
      :open="leaveTarget !== null"
      title="Discard your changes?"
      message="You did not save your changes. If you leave this page, they are lost."
      confirm-label="Discard"
      cancel-label="Keep editing"
      danger
      @confirm="leave(leaveTarget!)"
      @cancel="leaveTarget = null"
    />
  </div>
</template>
