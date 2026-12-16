<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useWorkoutsStore } from '@/stores/workouts'
import AppButton from '@/components/AppButton.vue'
import AppPageHeader from '@/components/AppPageHeader.vue'
import PlateMark from '@/components/PlateMark.vue'
import WorkoutSkeleton from '@/components/WorkoutSkeleton.vue'

const auth = useAuthStore()
const workouts = useWorkoutsStore()
const router = useRouter()

const loading = ref(true)

onMounted(async () => {
  await workouts.fetchActiveMesocycle()

  if (workouts.activeMesocycle) {
    await workouts.fetchActiveMesocycleStructure()

    if (!workouts.currentWorkout.mesocycleComplete && workouts.currentWorkout.workoutId) {
      router.replace({
        name: '/workouts/[id]',
        params: { id: workouts.currentWorkout.workoutId },
      })
      return
    }
  }

  loading.value = false
})

function goToPlanMesocycle() {
  router.push({ name: '/mesocycles/plan' })
}

function restartMesocycle() {
  router.push({ name: '/mesocycles/build', query: { clone: workouts.activeMesocycle!.id } })
}

function goToWorkoutList() {
  router.push({ name: '/workouts/list' })
}
</script>

<template>
  <div class="flex flex-1 flex-col">
    <!-- The same shape as the workout page, which usually opens next. -->
    <main v-if="loading" class="flex flex-1 animate-fade-in flex-col">
      <AppPageHeader title="" loading>
        <div
          v-for="n in 2"
          :key="n"
          class="flex h-11 w-11 items-center justify-center"
          aria-hidden="true"
        >
          <div class="bone h-5 w-5 rounded-md" />
        </div>
      </AppPageHeader>
      <WorkoutSkeleton />
    </main>

    <main
      v-else-if="!workouts.activeMesocycle"
      class="flex flex-1 animate-rise flex-col items-center justify-center gap-6 px-6 text-center"
    >
      <PlateMark />
      <div class="flex flex-col items-center gap-3">
        <p class="display text-5xl text-chalk">No mesocycles yet</p>
        <p class="max-w-xs text-sm leading-relaxed text-mist">
          Signed in as {{ auth.user?.email }}. Your training weeks will show up here once a
          mesocycle is set up.
        </p>
      </div>
      <AppButton class="w-full max-w-xs" @click="goToPlanMesocycle">Plan mesocycle</AppButton>
    </main>

    <main
      v-else
      class="flex flex-1 animate-rise flex-col items-center justify-center gap-6 px-6 text-center"
    >
      <PlateMark />
      <div class="flex flex-col items-center gap-3">
        <p class="eyebrow text-volt">{{ workouts.activeMesocycle.name }}</p>
        <p class="display text-5xl text-chalk">Mesocycle complete</p>
        <p class="max-w-xs text-sm leading-relaxed text-mist">
          You've logged every workout in {{ workouts.activeMesocycle.name }}. Restart it to keep
          going, or review what you did.
        </p>
      </div>
      <div class="flex w-full max-w-xs flex-col gap-2">
        <AppButton @click="restartMesocycle">Restart mesocycle</AppButton>
        <AppButton variant="secondary" @click="goToWorkoutList">View workouts</AppButton>
        <AppButton variant="secondary" @click="router.push({ name: '/insights/mesocycle' })">
          View insights
        </AppButton>
      </div>
    </main>
  </div>
</template>
