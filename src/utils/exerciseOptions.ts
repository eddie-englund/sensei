export { MUSCLE_GROUPS } from '@/utils/progression/types'

/** Values of the `equipment_type` Postgres enum, in display order. */
export const EQUIPMENT_TYPES = [
  'free-weight',
  'cable',
  'machine',
  'bodyweight',
  'bodyweight-loadable',
  'other',
] as const

/** Turns an enum value such as `free-weight` into `Free Weight`. */
export function optionLabel(value: string) {
  return value
    .split('-')
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(' ')
}
