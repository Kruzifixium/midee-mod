import { createStore, type SetStoreFunction } from 'solid-js/store'
import { CHORD_SCALE_KEYS, type ChordScaleKey, getChordScalePlan, getScaleForKey } from './theory'

export type ChordScalePhase = 'idle' | 'playing' | 'done'

export interface ChordScaleEngineOptions {
  keys?: readonly string[]
  hintMode?: ChordScaleHintMode
  onHit?: (pitch: number) => void
  onMiss?: (pitch: number, expected: number) => void
}

export type ChordScaleHintMode = 'full' | 'name' | 'root' | 'hidden'

export interface ChordScaleState {
  phase: ChordScalePhase
  round: number
  completedRounds: number
  totalRounds: number
  sequenceIndex: number
  hits: number
  misses: number
  lastPitch: number | null
  lastExpected: number | null
  lastCorrect: boolean | null
  hintMode: ChordScaleHintMode
}

const DEFAULT_KEYS = CHORD_SCALE_KEYS.map((item) => item.key)

export class ChordScaleEngine {
  readonly state: ChordScaleState
  private readonly write: SetStoreFunction<ChordScaleState>
  private readonly keys: readonly string[]
  private readonly onHit: ((pitch: number) => void) | undefined
  private readonly onMiss: ((pitch: number, expected: number) => void) | undefined

  constructor(opts: ChordScaleEngineOptions = {}) {
    const keys = opts.keys ?? DEFAULT_KEYS
    const [state, setState] = createStore<ChordScaleState>({
      phase: 'idle',
      round: 0,
      completedRounds: 0,
      totalRounds: keys.length,
      sequenceIndex: 0,
      hits: 0,
      misses: 0,
      lastPitch: null,
      lastExpected: null,
      lastCorrect: null,
      hintMode: opts.hintMode ?? 'full',
    })
    this.state = state
    this.write = setState
    this.keys = [...keys]
    this.onHit = opts.onHit
    this.onMiss = opts.onMiss
  }

  start(): void {
    this.write({
      phase: this.keys.length === 0 ? 'done' : 'playing',
      round: 0,
      completedRounds: 0,
      sequenceIndex: 0,
      hits: 0,
      misses: 0,
      lastPitch: null,
      lastExpected: null,
      lastCorrect: null,
    })
  }

  noteOn(pitch: number): 'hit' | 'miss' | 'ignored' {
    if (this.state.phase !== 'playing') return 'ignored'

    const expected = this.currentSequence[this.state.sequenceIndex]
    if (expected === undefined) return 'ignored'

    if (pitch !== expected) {
      this.write({
        misses: this.state.misses + 1,
        lastPitch: pitch,
        lastExpected: expected,
        lastCorrect: false,
      })
      this.onMiss?.(pitch, expected)
      return 'miss'
    }

    this.write({
      hits: this.state.hits + 1,
      sequenceIndex: this.state.sequenceIndex + 1,
      lastPitch: pitch,
      lastExpected: expected,
      lastCorrect: true,
    })
    this.onHit?.(pitch)

    if (this.state.sequenceIndex >= this.currentSequence.length) {
      const completedRounds = this.state.completedRounds + 1
      if (completedRounds >= this.state.totalRounds) {
        this.write({
          phase: 'done',
          completedRounds,
        })
      } else {
        this.write({
          round: this.state.round + 1,
          completedRounds,
          sequenceIndex: 0,
          lastPitch: null,
          lastExpected: null,
          lastCorrect: null,
        })
      }
    }

    return 'hit'
  }

  setHintMode(hintMode: ChordScaleHintMode): void {
    this.write('hintMode', hintMode)
  }

  get currentKey(): ChordScaleKey | null {
    if (this.state.round >= this.keys.length) return null
    return getScaleForKey(this.keys[this.state.round]!)
  }

  get currentSequence(): number[] {
    const key = this.currentKey
    return key ? getChordScalePlan(key.key).sequence : []
  }

  get currentStep(): number {
    return this.state.sequenceIndex
  }

  get totalHits(): number {
    return this.state.hits
  }

  get accuracy(): number {
    const attempts = this.state.hits + this.state.misses
    return attempts > 0 ? this.state.hits / attempts : 1
  }
}
