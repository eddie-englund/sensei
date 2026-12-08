export type NavSection = 'today' | 'workouts' | 'plan' | 'insights' | 'exercises'

/** Maps a route name to the navigation entry that must show as active. */
export function activeNavSection(routeName: unknown): NavSection | null {
  const name = String(routeName ?? '')
  if (name === '/' || name === '/workouts/[id]') return 'today'
  if (name === '/workouts/list') return 'workouts'
  if (name.startsWith('/mesocycles/')) return 'plan'
  if (name.startsWith('/insights')) return 'insights'
  if (name === '/exercises') return 'exercises'
  return null
}
