export const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11, 12] as const

export interface ChordScaleKey {
  key: string
  chord: readonly [string, string, string]
  scale: readonly string[]
  rootPitch: number
}

const KEY_DATA: readonly ChordScaleKey[] = [
  {
    key: 'C',
    chord: ['C', 'E', 'G'],
    scale: ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'],
    rootPitch: 60,
  },
  {
    key: 'F',
    chord: ['F', 'A', 'C'],
    scale: ['F', 'G', 'A', 'Bb', 'C', 'D', 'E', 'F'],
    rootPitch: 65,
  },
  {
    key: 'G',
    chord: ['G', 'B', 'D'],
    scale: ['G', 'A', 'B', 'C', 'D', 'E', 'F#', 'G'],
    rootPitch: 67,
  },
  {
    key: 'D',
    chord: ['D', 'F#', 'A'],
    scale: ['D', 'E', 'F#', 'G', 'A', 'B', 'C#', 'D'],
    rootPitch: 62,
  },
  {
    key: 'E',
    chord: ['E', 'G#', 'B'],
    scale: ['E', 'F#', 'G#', 'A', 'B', 'C#', 'D#', 'E'],
    rootPitch: 64,
  },
  {
    key: 'A',
    chord: ['A', 'C#', 'E'],
    scale: ['A', 'B', 'C#', 'D', 'E', 'F#', 'G#', 'A'],
    rootPitch: 69,
  },
  {
    key: 'Db',
    chord: ['Db', 'F', 'Ab'],
    scale: ['Db', 'Eb', 'F', 'Gb', 'Ab', 'Bb', 'C', 'Db'],
    rootPitch: 61,
  },
  {
    key: 'Eb',
    chord: ['Eb', 'G', 'Bb'],
    scale: ['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D', 'Eb'],
    rootPitch: 63,
  },
  {
    key: 'Ab',
    chord: ['Ab', 'C', 'Eb'],
    scale: ['Ab', 'Bb', 'C', 'Db', 'Eb', 'F', 'G', 'Ab'],
    rootPitch: 68,
  },
  {
    key: 'F#',
    chord: ['F#', 'A#', 'C#'],
    scale: ['F#', 'G#', 'A#', 'B', 'C#', 'D#', 'E#', 'F#'],
    rootPitch: 66,
  },
  {
    key: 'B',
    chord: ['B', 'D#', 'F#'],
    scale: ['B', 'C#', 'D#', 'E', 'F#', 'G#', 'A#', 'B'],
    rootPitch: 71,
  },
  {
    key: 'Bb',
    chord: ['Bb', 'D', 'F'],
    scale: ['Bb', 'C', 'D', 'Eb', 'F', 'G', 'A', 'Bb'],
    rootPitch: 70,
  },
]

export const CHORD_SCALE_KEYS = KEY_DATA.map((item) => ({
  ...item,
  chord: [...item.chord] as [string, string, string],
  scale: [...item.scale],
})) as ChordScaleKey[]

export interface ChordScalePlan extends ChordScaleKey {
  sequence: number[]
}

export function getScaleForKey(key: string): ChordScaleKey {
  const item = CHORD_SCALE_KEYS.find((entry) => entry.key === key)
  if (!item) throw new Error('Unknown chord-scale key: ' + key)
  return item
}

export function getChordScalePlan(key: string): ChordScalePlan {
  const item = getScaleForKey(key)
  const up = MAJOR_SCALE_INTERVALS.map((interval) => item.rootPitch + interval)
  return {
    ...item,
    sequence: [...up, ...up.slice(0, -1).reverse()],
  }
}

export function getSpelledScaleNote(key: ChordScaleKey, pitch: number): string {
  const sequence = getChordScalePlan(key.key).sequence
  const sequenceIndex = sequence.indexOf(pitch)
  if (sequenceIndex < 0) {
    const chromatic = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
    return chromatic[pitch % 12] ?? '?'
  }

  const scaleIndex = sequenceIndex <= 7 ? sequenceIndex : 14 - sequenceIndex
  return key.scale[scaleIndex] ?? '?'
}
