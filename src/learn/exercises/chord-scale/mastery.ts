import type { ChordScaleKey } from './theory'

export interface ChordScaleMasteryEntry {
  attempts: number
  bestAccuracy: number
  mastery: number
  lastPracticed: string
}

export type ChordScaleMastery = Record<string, ChordScaleMasteryEntry>

export interface ChordScaleRunResult {
  hits: number
  misses: number
  completed: boolean
}

const MAX_MASTERY = 5
const WEAKNESS_THRESHOLD = 14 / 15

export function createEmptyMastery(): ChordScaleMastery {
  return {}
}

function daysBetween(older: string, newer: string): number {
  if (!older || !newer) return 0
  const olderMs = Date.parse(older + 'T12:00:00')
  const newerMs = Date.parse(newer + 'T12:00:00')
  if (!Number.isFinite(olderMs) || !Number.isFinite(newerMs)) return 0
  return Math.max(0, Math.round((newerMs - olderMs) / 86_400_000))
}

function priority(key: string, mastery: ChordScaleMastery, today: string, index: number): number {
  const entry = mastery[key]
  if (!entry) {
    // New keys stay in the canonical lesson order, while still sitting behind
    // genuinely weak keys once there is history.
    return 150 - index / 1000
  }

  const staleness = Math.min(daysBetween(entry.lastPracticed, today), 30)
  return (MAX_MASTERY - entry.mastery) * 100 + staleness * 2 - index / 1000
}

export function rankChordScaleKeys(
  keys: readonly string[] | readonly ChordScaleKey[],
  mastery: ChordScaleMastery,
  today: string,
): string[] {
  const names = keys.map((key) => (typeof key === 'string' ? key : key.key))
  return names
    .map((key, index) => ({ key, priority: priority(key, mastery, today, index) }))
    .sort((a, b) => b.priority - a.priority)
    .map((item) => item.key)
}

export function updateKeyMastery(
  prev: ChordScaleMastery,
  key: string,
  run: ChordScaleRunResult,
  today: string,
): ChordScaleMastery {
  const attempts = run.hits + run.misses
  if (attempts === 0) return prev

  const accuracy = run.hits / attempts
  const current = prev[key] ?? {
    attempts: 0,
    bestAccuracy: 0,
    mastery: 0,
    lastPracticed: '',
  }

  let mastery = current.mastery
  if (run.completed) {
    if (accuracy === 1) mastery += 2
    else if (accuracy >= WEAKNESS_THRESHOLD) mastery += 1
    else mastery -= 2
  }

  mastery = Math.max(0, Math.min(MAX_MASTERY, mastery))

  return {
    ...prev,
    [key]: {
      attempts: current.attempts + 1,
      bestAccuracy: Math.max(current.bestAccuracy, accuracy),
      mastery,
      lastPracticed: today,
    },
  }
}
