import type { MidiFile } from '../../../core/midi/types'
import { nominalTempoMap } from '../../../core/midi/types'
import { CHORD_SCALE_KEYS, type ChordScaleKey } from '../chord-scale/theory'

export const CHORD_DRILL_KEYS: readonly ChordScaleKey[] = CHORD_SCALE_KEYS

export const CHORD_DRILL_LEAD_IN_SEC = 1.2
export const CHORD_DRILL_SPACING_SEC = 1.5
export const CHORD_DRILL_NOTE_DURATION_SEC = 0.8
export const CHORD_DRILL_BPM = 80

export interface ChordDrillStep {
  key: ChordScaleKey
  chord: readonly [string, string, string]
  pitches: readonly [number, number, number]
  time: number
  duration: number
}

function triadPitches(key: ChordScaleKey): [number, number, number] {
  return [key.rootPitch, key.rootPitch + 4, key.rootPitch + 7]
}

export function getChordDrillPlan(): ChordDrillStep[] {
  return CHORD_DRILL_KEYS.map((key, index) => ({
    key,
    chord: key.chord,
    pitches: triadPitches(key),
    time: CHORD_DRILL_LEAD_IN_SEC + index * CHORD_DRILL_SPACING_SEC,
    duration: CHORD_DRILL_NOTE_DURATION_SEC,
  }))
}

export function createChordDrillMidi(): MidiFile {
  const plan = getChordDrillPlan()
  const notes = plan.flatMap((step) =>
    step.pitches.map((pitch) => ({
      pitch,
      time: step.time,
      duration: step.duration,
      velocity: 0.82,
    })),
  )
  const last = plan.at(-1)
  const duration = last ? last.time + last.duration : 0

  return {
    name: 'Midee Major Chord Drill',
    duration,
    bpm: CHORD_DRILL_BPM,
    timeSignature: [4, 4],
    ...nominalTempoMap(CHORD_DRILL_BPM, [4, 4]),
    tracks: [
      {
        id: 'midee-chord-drill',
        name: 'Major Chords',
        channel: 0,
        instrument: 0,
        isDrum: false,
        notes,
        colorIndex: 0,
      },
    ],
  }
}

export function currentChordIndex(time: number): number {
  const index = Math.floor(
    (time - CHORD_DRILL_LEAD_IN_SEC + CHORD_DRILL_SPACING_SEC * 0.5) / CHORD_DRILL_SPACING_SEC,
  )
  return Math.max(0, Math.min(CHORD_DRILL_KEYS.length - 1, index))
}
