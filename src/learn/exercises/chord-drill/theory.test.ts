import { describe, expect, it } from 'vitest'
import {
  CHORD_DRILL_KEYS,
  CHORD_DRILL_SPACING_SEC,
  createChordDrillMidi,
  getChordDrillPlan,
} from './theory'

describe('chord drill theory', () => {
  it('covers the same 12 major-key chord roots as the scale drill', () => {
    expect(CHORD_DRILL_KEYS.map((key) => key.key)).toEqual([
      'C',
      'F',
      'G',
      'D',
      'E',
      'A',
      'Db',
      'Eb',
      'Ab',
      'F#',
      'B',
      'Bb',
    ])
  })

  it('builds one root-position triad step per key', () => {
    const plan = getChordDrillPlan()

    expect(plan).toHaveLength(12)
    expect(plan[0]?.key.key).toBe('C')
    expect(plan[0]?.chord).toEqual(['C', 'E', 'G'])
    expect(plan[0]?.pitches).toEqual([60, 64, 67])
    expect(plan[9]?.key.key).toBe('F#')
    expect(plan[9]?.chord).toEqual(['F#', 'A#', 'C#'])
    expect(plan[9]?.pitches).toEqual([66, 70, 73])
  })

  it('spaces chord onsets so a falling chord is visible before Wait engages', () => {
    const plan = getChordDrillPlan()

    expect(plan[0]?.time).toBeGreaterThan(0)
    expect(plan[1]!.time - plan[0]!.time).toBeCloseTo(CHORD_DRILL_SPACING_SEC)
    expect(plan.at(-1)?.time).toBeCloseTo(plan[0]!.time + 11 * CHORD_DRILL_SPACING_SEC)
  })

  it('builds a renderable MIDI file with three simultaneous notes per chord', () => {
    const midi = createChordDrillMidi()

    expect(midi.name).toBe('Midee Major Chord Drill')
    expect(midi.tracks).toHaveLength(1)
    expect(midi.tracks[0]?.notes).toHaveLength(36)

    const first = midi.tracks[0]!.notes.slice(0, 3)
    expect(first.map((note) => note.pitch)).toEqual([60, 64, 67])
    expect(first.map((note) => note.time)).toEqual([1.2, 1.2, 1.2])
    expect(first.map((note) => note.duration)).toEqual([0.8, 0.8, 0.8])
    expect(midi.duration).toBeCloseTo(18.5)
  })
})
