<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppPageHeader from '@/components/AppPageHeader.vue'
import { supabase } from '@/utils/supabase'
import { useMesocyclesStore } from '@/stores/mesocycles'
import { useAuthStore } from '@/stores/auth'

interface Template {
  id: string
  name: string
  description: string | null
}

const router = useRouter()
const mesocycles = useMesocyclesStore()
const auth = useAuthStore()
const templates = ref<Template[]>([])

onMounted(async () => {
  mesocycles.fetchMesocycles()

  const { data } = await supabase
    .from('mesocycle_templates')
    .select('id,name,description')
    .order('name')

  templates.value = data ?? []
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
</script>

<template>
  <div class="flex flex-1 flex-col">
    <AppPageHeader title="Plan mesocycle" eyebrow="Start a new block" />

    <main class="flex flex-1 flex-col gap-8 px-5 py-4">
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
        <div class="flex flex-col gap-2">
          <button
            v-for="template in templates"
            :key="template.id"
            type="button"
            class="card px-4 py-3.5 text-left outline-none transition-colors hover:border-volt/60 focus-visible:ring-2 focus-visible:ring-volt/50"
            @click="startFromTemplate(template.id)"
          >
            <p class="font-semibold text-chalk">{{ template.name }}</p>
            <p class="text-sm text-mist">{{ template.description }}</p>
          </button>
          <p v-if="templates.length === 0" class="text-sm text-mist">No templates available yet.</p>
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

      <section v-if="mesocycles.mesocycles.length > 0" class="flex flex-col gap-3">
        <h2 class="eyebrow text-mist">Your mesocycles</h2>
        <div class="flex flex-col gap-2">
          <button
            v-for="mesocycle in mesocycles.mesocycles"
            :key="mesocycle.id"
            type="button"
            class="card px-4 py-3.5 text-left outline-none transition-colors hover:border-volt/60 focus-visible:ring-2 focus-visible:ring-volt/50"
            @click="startFromClone(mesocycle.id)"
          >
            <p class="font-semibold text-chalk">{{ mesocycle.name }}</p>
            <p class="text-sm text-mist">Duplicate this mesocycle as a starting point</p>
          </button>
        </div>
      </section>
    </main>
  </div>
</template>
