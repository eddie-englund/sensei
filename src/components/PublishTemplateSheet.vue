<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMesocyclesStore, type Mesocycle, type MesocycleTemplate } from '@/stores/mesocycles'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import AppButton from '@/components/AppButton.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'

const NAME_LIMIT = 128
const DESCRIPTION_LIMIT = 256

const props = withDefaults(
  defineProps<{
    mesocycle: Mesocycle | null
    /** The template that this mesocycle is published as. Null: not published. */
    template?: MesocycleTemplate | null
  }>(),
  { template: null },
)

const emit = defineEmits<{ published: [mesocycleId: string]; unpublished: [mesocycleId: string] }>()

const open = defineModel<boolean>('open', { default: false })

const mesocycles = useMesocyclesStore()

const draftName = ref('')
const draftDescription = ref('')
const busy = ref(false)
const errorMessage = ref('')
const confirmRemoveOpen = ref(false)

const isPublished = computed(() => props.template !== null)

/** What a template holds, and what stays with the coach. */
const LEDGER = [
  {
    copied: true,
    title: 'Goes into the template',
    detail: 'Weeks, the deload, workouts, exercises, target sets, supersets, and rep ranges.',
  },
  {
    copied: false,
    title: 'Stays with you',
    detail: 'Your logged sets, notes, and set types.',
  },
]

watch(open, (isOpen) => {
  if (!isOpen) return
  draftName.value = props.mesocycle?.name ?? ''
  draftDescription.value = ''
  errorMessage.value = ''
  confirmRemoveOpen.value = false
})

function close() {
  open.value = false
}

async function publish() {
  if (!props.mesocycle || busy.value) return
  errorMessage.value = ''

  if (!draftName.value.trim()) {
    errorMessage.value = 'Name the template before you publish it.'
    return
  }

  busy.value = true
  const { error } = await mesocycles.publishAsTemplate(
    props.mesocycle.id,
    draftName.value,
    draftDescription.value,
  )
  busy.value = false

  if (error) {
    errorMessage.value = error.message || 'Could not publish the template. Try again.'
    return
  }

  emit('published', props.mesocycle.id)
  close()
}

async function confirmRemove() {
  confirmRemoveOpen.value = false
  if (!props.mesocycle || !props.template || busy.value) return
  errorMessage.value = ''

  busy.value = true
  const { error } = await mesocycles.unpublishTemplate(props.template.id)
  busy.value = false

  if (error) {
    errorMessage.value = error.message || 'Could not remove the template. Try again.'
    return
  }

  emit('unpublished', props.mesocycle.id)
  close()
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader
      :eyebrow="isPublished ? 'Live for all users' : 'Coach tools'"
      :title="isPublished ? 'Published template' : 'Publish as template'"
      @close="close"
    />

    <template v-if="isPublished">
      <div class="flex flex-col gap-1 rounded-xl border border-volt/40 bg-volt/5 px-4 py-3.5">
        <span class="eyebrow text-mist">From {{ mesocycle?.name }}</span>
        <p class="font-semibold text-chalk">{{ template?.name }}</p>
        <p v-if="template?.description" class="text-sm text-mist">{{ template.description }}</p>
      </div>

      <p class="text-sm leading-relaxed text-mist">
        All users can start a mesocycle from this template. When you edit your mesocycle, you can
        send the changes to the template and to the people who use it.
      </p>

      <p v-if="errorMessage" role="alert" class="text-sm text-ember">{{ errorMessage }}</p>

      <AppSheetAction tone="danger" :disabled="busy" @click="confirmRemoveOpen = true">
        {{ busy ? 'Removing…' : 'Remove template' }}
      </AppSheetAction>

      <AppConfirmDialog
        :open="confirmRemoveOpen"
        title="Remove template?"
        :message="`${template?.name ?? 'This template'} will go away for all users. Mesocycles that were started from it stay, but you cannot send changes to them after this.`"
        confirm-label="Remove"
        danger
        @confirm="confirmRemove"
        @cancel="confirmRemoveOpen = false"
      />
    </template>

    <form v-else class="contents" novalidate @submit.prevent="publish">
      <div class="-mx-5 flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-1">
        <div class="flex flex-col gap-2">
          <label for="publish-template-name" class="eyebrow text-mist">Template name</label>
          <input
            id="publish-template-name"
            v-model="draftName"
            type="text"
            :maxlength="NAME_LIMIT"
            autocomplete="off"
            class="field w-full px-4 py-3"
          />
        </div>

        <div class="flex flex-col gap-2">
          <div class="flex items-baseline justify-between gap-3">
            <label for="publish-template-description" class="eyebrow text-mist">Description</label>
            <span class="eyebrow tabular-nums text-mist/70" aria-hidden="true">
              {{ draftDescription.length }}/{{ DESCRIPTION_LIMIT }}
            </span>
          </div>
          <textarea
            id="publish-template-description"
            v-model="draftDescription"
            rows="2"
            :maxlength="DESCRIPTION_LIMIT"
            placeholder="Who is this block for?"
            class="field w-full resize-none px-4 py-3"
          />
        </div>

        <ul class="flex flex-col gap-3 rounded-xl border border-line px-4 py-3.5">
          <li
            v-for="(entry, entryIndex) in LEDGER"
            :key="entry.title"
            class="flex animate-rise gap-3"
            :style="{ animationDelay: `${80 + entryIndex * 70}ms` }"
          >
            <span
              class="display flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-lg"
              :class="entry.copied ? 'bg-volt text-ink' : 'border border-line text-mist'"
              aria-hidden="true"
            >
              {{ entry.copied ? '+' : '−' }}
            </span>
            <span class="flex min-w-0 flex-col">
              <span class="text-sm font-semibold text-chalk">{{ entry.title }}</span>
              <span class="text-sm text-mist">{{ entry.detail }}</span>
            </span>
          </li>
        </ul>
      </div>

      <p v-if="errorMessage" role="alert" class="text-sm text-ember">{{ errorMessage }}</p>

      <AppButton type="submit" :disabled="busy">
        {{ busy ? 'Publishing…' : 'Publish for all users' }}
      </AppButton>
    </form>
  </AppBottomSheet>
</template>
