<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppPageHeader from '@/components/AppPageHeader.vue'
import AppSkeleton from '@/components/AppSkeleton.vue'
import PlanListSkeleton from '@/components/PlanListSkeleton.vue'
import PublishTemplateSheet from '@/components/PublishTemplateSheet.vue'
import TemplatePeopleSheet from '@/components/TemplatePeopleSheet.vue'
import { useMesocyclesStore, type Mesocycle, type MesocycleTemplate } from '@/stores/mesocycles'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const mesocycles = useMesocyclesStore()
const auth = useAuthStore()

const publishSheetOpen = ref(false)
const publishTarget = ref<Mesocycle | null>(null)
/** The mesocycle that was published a moment ago. Its "Live" mark pops in. */
const justPublishedId = ref<string | null>(null)

const templateBySource = computed(() => {
  const map = new Map<string, MesocycleTemplate>()
  for (const template of mesocycles.templates) {
    if (template.source_mesocycle_id) map.set(template.source_mesocycle_id, template)
  }
  return map
})

const publishTargetTemplate = computed(() =>
  publishTarget.value ? (templateBySource.value.get(publishTarget.value.id) ?? null) : null,
)

// True while there is nothing to show. A later visit shows the rows of the store
// and gets the new rows in the background.
const loadingMesocycles = ref(mesocycles.mesocycles.length === 0)
const loadingTemplates = ref(mesocycles.templates.length === 0)

onMounted(() => {
  void mesocycles.fetchMesocycles().finally(() => (loadingMesocycles.value = false))
  void mesocycles.fetchTemplates().finally(() => (loadingTemplates.value = false))
})

function startFromScratch() {
  router.push({ name: '/mesocycles/build' })
}

function startFromTemplate(templateId: string) {
  router.push({ name: '/mesocycles/build', query: { template: templateId } })
}

function startFromClone(mesocycleId: string) {
  router.push({ name: '/mesocycles/build', query: { clone: mesocycleId } })
}

function editMesocycleRepRanges(mesocycleId: string) {
  router.push({ name: '/mesocycles/rep-ranges', query: { mesocycle: mesocycleId } })
}

function editTemplateRepRanges(templateId: string) {
  router.push({ name: '/mesocycles/rep-ranges', query: { template: templateId } })
}

const peopleSheetOpen = ref(false)
const peopleTarget = ref<MesocycleTemplate | null>(null)

const activeMesocycle = computed(() => mesocycles.mesocycles.find((item) => item.is_active) ?? null)

function openPeople(template: MesocycleTemplate) {
  peopleTarget.value = template
  peopleSheetOpen.value = true
}

function editTemplate(templateId: string) {
  router.push({ name: '/mesocycles/edit', query: { template: templateId } })
}

function editActiveMesocycle() {
  if (!activeMesocycle.value) return
  router.push({ name: '/mesocycles/edit', query: { mesocycle: activeMesocycle.value.id } })
}

/** A coach can change only the templates that they made. */
function canEditTemplate(template: MesocycleTemplate) {
  return auth.isAdmin && template.created_by !== null && template.created_by === auth.user?.id
}

function openPublishSheet(mesocycle: Mesocycle) {
  publishTarget.value = mesocycle
  publishSheetOpen.value = true
}
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader title="Plan mesocycle" eyebrow="Start a new block" />

    <main class="flex flex-1 flex-col gap-8 px-5 py-4">
      <section v-if="loadingMesocycles || activeMesocycle" class="flex flex-col gap-3">
        <h2 class="eyebrow text-mist">In progress</h2>
        <AppSkeleton
          v-if="loadingMesocycles"
          label="Loading the mesocycle in progress"
          class="card flex animate-fade-in items-center justify-between gap-3 px-4 py-4"
        >
          <div class="flex min-w-0 flex-col gap-0.5">
            <div class="flex h-6 items-center">
              <div class="bone h-4 w-40 rounded-sm" />
            </div>
            <p class="text-sm text-mist">Add, swap, or remove exercises</p>
          </div>
          <div class="bone h-3 w-7 shrink-0 rounded-sm" />
        </AppSkeleton>
        <button
          v-else-if="activeMesocycle"
          type="button"
          class="card flex items-center justify-between gap-3 px-4 py-4 text-left outline-none transition-colors hover:border-volt/60 focus-visible:ring-2 focus-visible:ring-volt/50"
          @click="editActiveMesocycle"
        >
          <span class="flex min-w-0 flex-col gap-0.5">
            <span class="truncate font-semibold text-chalk">{{ activeMesocycle.name }}</span>
            <span class="text-sm text-mist">Add, swap, or remove exercises</span>
          </span>
          <span class="shrink-0 text-sm font-semibold text-volt">Edit</span>
        </button>
      </section>

      <section class="flex flex-col gap-3">
        <h2 class="eyebrow text-mist">Start from scratch</h2>
        <button
          type="button"
          class="rounded-2xl border border-dashed border-volt/40 bg-volt/5 px-4 py-5 text-left text-sm outline-none transition-colors hover:border-volt hover:bg-volt/10 focus-visible:ring-2 focus-visible:ring-volt/50"
          @click="startFromScratch"
        >
          <p class="display text-2xl text-volt">Blank mesocycle</p>
          <p class="mt-1 text-mist">Build every week, workout, and exercise yourself.</p>
        </button>
      </section>

      <section class="flex flex-col gap-3">
        <h2 class="eyebrow text-mist">Predefined templates</h2>
        <PlanListSkeleton
          v-if="loadingTemplates"
          label="Loading the templates"
          data-testid="templates-skeleton"
        />
        <div v-else class="flex flex-col gap-2">
          <div
            v-for="template in mesocycles.templates"
            :key="template.id"
            class="card flex items-stretch transition-colors hover:border-volt/60"
          >
            <button
              type="button"
              class="min-w-0 flex-1 rounded-2xl px-4 py-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-volt/50"
              @click="startFromTemplate(template.id)"
            >
              <p class="font-semibold text-chalk">{{ template.name }}</p>
              <p class="text-sm text-mist">{{ template.description }}</p>
            </button>

            <!-- Coach only: who uses the template, and the editor. -->
            <button
              v-if="canEditTemplate(template)"
              type="button"
              class="eyebrow flex w-18 shrink-0 flex-col items-center justify-center gap-1.5 border-l border-dashed border-line text-mist outline-none transition-colors hover:bg-surface-raised hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50"
              :aria-label="`Manage the template ${template.name}`"
              @click="openPeople(template)"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="h-5 w-5"
                aria-hidden="true"
              >
                <circle cx="9" cy="8" r="3.2" />
                <path
                  d="M3 19c.6-3.4 3-5 6-5s5.400 1.600 6 5M16 5.200a3.200 3.200 0 0 1 0 5.600M18 14.400c1.700.8 2.700 2.300 3 4.600"
                />
              </svg>
              Manage
            </button>

            <!-- Coach only: change the rep ranges of a template that the coach made. -->
            <button
              v-if="canEditTemplate(template)"
              type="button"
              class="eyebrow flex w-16 shrink-0 flex-col items-center justify-center gap-1.5 rounded-r-2xl border-l border-dashed border-line text-mist outline-none transition-colors hover:bg-surface-raised hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50"
              :aria-label="`Edit the rep ranges of the template ${template.name}`"
              @click="editTemplateRepRanges(template.id)"
            >
              <span class="flex h-5 items-center" aria-hidden="true">
                <span class="relative h-1 w-5 rounded-full bg-current/25">
                  <span class="absolute inset-y-0 right-1 left-1.5 rounded-full bg-current" />
                </span>
              </span>
              Reps
            </button>
          </div>
          <p v-if="mesocycles.templates.length === 0" class="text-sm text-mist">
            No templates available yet.
          </p>
        </div>
      </section>

      <section v-if="auth.isAdmin" class="flex flex-col gap-3">
        <h2 class="eyebrow text-mist">Coach tools</h2>
        <button
          type="button"
          class="rounded-2xl border border-dashed border-volt/40 bg-volt/5 px-4 py-5 text-left text-sm outline-none transition-colors hover:border-volt hover:bg-volt/10 focus-visible:ring-2 focus-visible:ring-volt/50"
          @click="router.push({ name: '/mesocycles/templates/build' })"
        >
          <p class="display text-2xl text-volt">Create template</p>
          <p class="mt-1 text-mist">
            Author a reusable mesocycle template for everyone to start from.
          </p>
        </button>
      </section>

      <section
        v-if="loadingMesocycles || mesocycles.mesocycles.length > 0"
        class="flex flex-col gap-3"
      >
        <h2 class="eyebrow text-mist">Your mesocycles</h2>
        <PlanListSkeleton
          v-if="loadingMesocycles"
          label="Loading your mesocycles"
          detail="Duplicate this mesocycle as a starting point"
          :stubs="auth.isAdmin ? 2 : 1"
          data-testid="mesocycles-skeleton"
        />
        <div v-else class="flex flex-col gap-2">
          <div
            v-for="mesocycle in mesocycles.mesocycles"
            :key="mesocycle.id"
            class="card flex items-stretch transition-colors hover:border-volt/60"
          >
            <button
              type="button"
              class="min-w-0 flex-1 rounded-2xl px-4 py-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-volt/50"
              @click="startFromClone(mesocycle.id)"
            >
              <p class="truncate font-semibold text-chalk">{{ mesocycle.name }}</p>
              <p class="text-sm text-mist">Duplicate this mesocycle as a starting point</p>
            </button>

            <button
              type="button"
              class="eyebrow flex w-16 shrink-0 flex-col items-center justify-center gap-1.5 border-l border-dashed border-line text-mist outline-none transition-colors hover:bg-surface-raised hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50"
              :class="{ 'rounded-r-2xl': !auth.isAdmin }"
              :aria-label="`Edit the rep ranges of ${mesocycle.name}`"
              @click="editMesocycleRepRanges(mesocycle.id)"
            >
              <span class="flex h-5 items-center" aria-hidden="true">
                <span class="relative h-1 w-5 rounded-full bg-current/25">
                  <span class="absolute inset-y-0 right-1 left-1.5 rounded-full bg-current" />
                </span>
              </span>
              Reps
            </button>

            <!-- Coach only: the stub at the end of the row publishes the mesocycle as a template. -->
            <button
              v-if="auth.isAdmin"
              type="button"
              class="eyebrow flex w-20 shrink-0 flex-col items-center justify-center gap-1.5 rounded-r-2xl border-l border-dashed outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
              :class="
                templateBySource.has(mesocycle.id)
                  ? 'border-volt/40 bg-volt/5 text-volt hover:bg-volt/10'
                  : 'border-line text-mist hover:bg-surface-raised hover:text-volt'
              "
              :aria-label="
                templateBySource.has(mesocycle.id)
                  ? `${mesocycle.name} is published as a template. Manage it`
                  : `Publish ${mesocycle.name} as a template`
              "
              @click="openPublishSheet(mesocycle)"
            >
              <template v-if="templateBySource.has(mesocycle.id)">
                <span
                  class="h-2 w-2 rounded-full bg-volt shadow-[0_0_10px] shadow-volt/80"
                  :class="{ 'animate-pop': justPublishedId === mesocycle.id }"
                  aria-hidden="true"
                />
                Live
              </template>
              <template v-else>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="h-5 w-5"
                  aria-hidden="true"
                >
                  <path
                    d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"
                  />
                </svg>
                Publish
              </template>
            </button>
          </div>
        </div>
      </section>
    </main>

    <TemplatePeopleSheet
      v-model:open="peopleSheetOpen"
      :template="peopleTarget"
      @edit="editTemplate"
    />
    <PublishTemplateSheet
      v-model:open="publishSheetOpen"
      :mesocycle="publishTarget"
      :template="publishTargetTemplate"
      @published="justPublishedId = $event"
      @unpublished="justPublishedId = null"
    />
  </div>
</template>
