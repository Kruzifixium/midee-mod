import { describe, expect, it } from 'vitest'
import {
  type ChordScaleMastery,
  createEmptyMastery,
  rankChordScaleKeys,
  updateKeyMastery,
} from './mastery'
import { CHORD_SCALE_KEYS } from './theory'

describe('chord-scale mastery', () => {
  it('starts in canonical lesson order when there is no history', () => {
    const mastery = createEmptyMastery()
    expect(
      rankChordScaleKeys(
        CHORD_SCALE_KEYS.map((key) => key.key),
        mastery,
        '2026-12-04',
      ),
    ).toEqual(['C', 'F', 'G', 'D', 'E', 'A', 'Db', 'Eb', 'Ab', 'F#', 'B', 'Bb'])
  })

  it('moves a weak key ahead of mastered keys', () => {
    const mastery: ChordScaleMastery = {
      C: {
        attempts: 8,
        bestAccuracy: 1,
        mastery: 5,
        lastPracticed: '2026-12-04',
      },
      F: {
        attempts: 4,
        bestAccuracy: 0.8,
        mastery: 0,
        lastPracticed: '2026-12-04',
      },
    }

    expect(rankChordScaleKeys(['C', 'F'], mastery, '2026-12-04')).toEqual(['F', 'C'])
  })

  it('keeps an untouched key behind an already-proven weak key', () => {
    const mastery: ChordScaleMastery = {
      C: {
        attempts: 3,
        bestAccuracy: 0.75,
        mastery: 0,
        lastPracticed: '2026-12-04',
      },
    }

    expect(rankChordScaleKeys(['F', 'C'], mastery, '2026-12-04')).toEqual(['C', 'F'])
  })

  it('gives stale keys a maintenance boost without overriding a truly weak key', () => {
    const mastery: ChordScaleMastery = {
      C: {
        attempts: 8,
        bestAccuracy: 1,
        mastery: 5,
        lastPracticed: '2026-11-20',
      },
      F: {
        attempts: 4,
        bestAccuracy: 0.8,
        mastery: 0,
        lastPracticed: '2026-12-03',
      },
    }

    expect(rankChordScaleKeys(['C', 'F'], mastery, '2026-12-04')).toEqual(['F', 'C'])
  })

  it('promotes a perfect completed round and demotes a weak completed round', () => {
    const first = createEmptyMastery()

    const afterPerfect = updateKeyMastery(
      first,
      'C',
      {
        hits: 15,
        misses: 0,
        completed: true,
      },
      '2026-12-04',
    )

    expect(afterPerfect.C!.mastery).toBe(2)
    expect(afterPerfect.C!.bestAccuracy).toBe(1)

    const afterWeak = updateKeyMastery(
      afterPerfect,
      'C',
      {
        hits: 12,
        misses: 3,
        completed: true,
      },
      '2026-12-04',
    )

    expect(afterWeak.C!.mastery).toBe(0)
    expect(afterWeak.C!.attempts).toBe(2)
  })

  it('records partial attempts but does not punish mastery on an abandoned run', () => {
    const mastery = updateKeyMastery(
      createEmptyMastery(),
      'Db',
      {
        hits: 3,
        misses: 1,
        completed: false,
      },
      '2026-12-04',
    )

    expect(mastery.Db!.attempts).toBe(1)
    expect(mastery.Db!.bestAccuracy).toBe(0.75)
    expect(mastery.Db!.mastery).toBe(0)
  })
})
