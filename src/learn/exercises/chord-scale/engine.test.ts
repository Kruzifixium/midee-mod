import { describe, expect, it } from 'vitest'
import { ChordScaleEngine, type ChordScaleEngineOptions } from './engine'
import { CHORD_SCALE_KEYS, getChordScalePlan } from './theory'

function createEngine(overrides: Partial<ChordScaleEngineOptions> = {}) {
  const events: Array<{ kind: 'hit' | 'miss'; pitch: number; expected?: number }> = []
  const engine = new ChordScaleEngine({
    keys: CHORD_SCALE_KEYS.map((item) => item.key),
    onHit: (pitch) => events.push({ kind: 'hit', pitch }),
    onMiss: (pitch, expected) => events.push({ kind: 'miss', pitch, expected }),
    ...overrides,
  })
  return { engine, events }
}

describe('ChordScaleEngine', () => {
  it('starts on the first key and exposes its chord and scale', () => {
    const { engine } = createEngine()

    engine.start()

    expect(engine.state.phase).toBe('playing')
    expect(engine.currentKey?.key).toBe('C')
    expect(engine.state.round).toBe(0)
    expect(engine.state.totalRounds).toBe(12)
    expect(engine.currentSequence).toEqual(getChordScalePlan('C').sequence)
  })

  it('advances one expected pitch and reports a hit', () => {
    const { engine, events } = createEngine()

    engine.start()
    const first = engine.currentSequence[0]!

    expect(engine.noteOn(first)).toBe('hit')
    expect(engine.state.sequenceIndex).toBe(1)
    expect(events).toEqual([{ kind: 'hit', pitch: first }])
  })

  it('rejects a wrong pitch without advancing the sequence', () => {
    const { engine, events } = createEngine()

    engine.start()

    expect(engine.noteOn(61)).toBe('miss')
    expect(engine.state.sequenceIndex).toBe(0)
    expect(events[0]).toEqual({ kind: 'miss', pitch: 61, expected: 60 })
  })

  it('changes the hint mode', () => {
    const { engine } = createEngine()

    expect(engine.state.hintMode).toBe('full')
    engine.setHintMode('root')
    expect(engine.state.hintMode).toBe('root')
    engine.setHintMode('hidden')
    expect(engine.state.hintMode).toBe('hidden')
  })

  it('completes a round and moves to the next key', () => {
    const { engine, events } = createEngine()

    engine.start()

    for (const pitch of engine.currentSequence) engine.noteOn(pitch)

    expect(engine.currentKey?.key).toBe('F')
    expect(engine.state.round).toBe(1)
    expect(engine.state.sequenceIndex).toBe(0)
    expect(engine.state.completedRounds).toBe(1)
    expect(events.filter((e) => e.kind === 'hit')).toHaveLength(15)
  })

  it('records per-key run results and weak spots', () => {
    const { engine } = createEngine()

    engine.start()
    const first = engine.currentSequence[0]!

    engine.noteOn(first + 1)
    engine.noteOn(first)

    const snapshot = engine.keyRunsSnapshot
    expect(snapshot.C).toEqual({ hits: 1, misses: 1, completed: false })
    expect(engine.weakSpots).toEqual([{ pitch: first + 1, expected: first, count: 1 }])
  })

  it('finishes after the final key and exposes final accuracy', () => {
    const { engine } = createEngine()

    engine.start()

    for (let round = 0; round < 12; round++) {
      for (const pitch of engine.currentSequence) engine.noteOn(pitch)
    }

    expect(engine.state.phase).toBe('done')
    expect(engine.state.completedRounds).toBe(12)
    expect(engine.accuracy).toBe(1)
    expect(Object.values(engine.keyRunsSnapshot).every((run) => run.completed)).toBe(true)
  })
})
