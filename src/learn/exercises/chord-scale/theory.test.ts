import { describe, expect, it } from 'vitest'
import {
  CHORD_SCALE_KEYS,
  getChordScalePlan,
  getScaleForKey,
  getSpelledScaleNote,
  MAJOR_SCALE_INTERVALS,
} from './theory'

describe('chord-scale theory', () => {
  it('uses the lesson order from the chord-learning method', () => {
    expect(CHORD_SCALE_KEYS.map((k) => k.key)).toEqual([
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

  it('defines a major scale as root-to-octave semitone offsets', () => {
    expect(MAJOR_SCALE_INTERVALS).toEqual([0, 2, 4, 5, 7, 9, 11, 12])
  })

  it('derives correctly spelled chord and scale tones', () => {
    expect(getScaleForKey('Db')).toEqual({
      key: 'Db',
      chord: ['Db', 'F', 'Ab'],
      scale: ['Db', 'Eb', 'F', 'Gb', 'Ab', 'Bb', 'C', 'Db'],
      rootPitch: 61,
    })
  })

  it('creates an up-down practice sequence without duplicating the octave', () => {
    expect(getChordScalePlan('C').sequence).toEqual([
      60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60,
    ])
  })

  it('preserves the key-specific spelling for expected scale pitches', () => {
    const fSharp = getScaleForKey('F#')
    expect(getSpelledScaleNote(fSharp, 77)).toBe('E#')
    expect(getSpelledScaleNote(fSharp, 78)).toBe('F#')
  })

  it('supports every registered key', () => {
    for (const item of CHORD_SCALE_KEYS) {
      expect(item.scale).toHaveLength(8)
      expect(item.chord).toHaveLength(3)
      expect(item.rootPitch + 12).toBeLessThanOrEqual(84)
    }
  })
})
