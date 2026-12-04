import type { BusNoteEvent } from '../../../core/input/InputBus'
import { t } from '../../../i18n'
import type { Exercise, ExerciseDescriptor } from '../../core/Exercise'
import type { ExerciseContext } from '../../core/ExerciseContext'
import { createExerciseHarness } from '../../core/exerciseHarness'
import { isKeyboardShortcutIgnored } from '../../core/keyboard'
import type { ExerciseResult } from '../../core/Result'
import { standardResult } from '../../core/resultHelpers'
import { ChordScaleEngine, type ChordScaleHintMode } from './engine'
import {
  type ChordScaleMastery,
  createEmptyMastery,
  rankChordScaleKeys,
  updateKeyMastery,
} from './mastery'
import { CHORD_SCALE_KEYS } from './theory'
import { createChordScaleUi } from './ui'

const DIFFICULTY_WEIGHT = 1

function localIsoDay(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return String(now.getFullYear()) + '-' + month + '-' + day
}

export const chordScaleDescriptor: ExerciseDescriptor = {
  id: 'chord-scale',
  get title() {
    return t('learn.exercise.chordScale.title')
  },
  category: 'technique',
  difficulty: 'beginner',
  get blurb() {
    return t('learn.exercise.chordScale.blurb')
  },
  factory: (ctx) => new ChordScaleExercise(ctx),
}

class ChordScaleExercise implements Exercise {
  readonly descriptor = chordScaleDescriptor
  private readonly engine: ChordScaleEngine
  private readonly ui: ReturnType<typeof createChordScaleUi>
  private readonly harness: ReturnType<typeof createExerciseHarness>
  private readonly uiOpts: {
    engine: ChordScaleEngine
    onCloseExercise: () => void
    onFinished: () => void
    onHintModeChanged: (mode: ChordScaleHintMode) => void
  }

  constructor(private readonly ctx: ExerciseContext) {
    const today = localIsoDay()
    const mastery = ctx.storage.get<ChordScaleMastery>('mastery.v1', createEmptyMastery())
    const keys = rankChordScaleKeys(CHORD_SCALE_KEYS, mastery, today)
    const hintMode = ctx.storage.get<ChordScaleHintMode>('hint-mode.v1', 'full')
    this.engine = new ChordScaleEngine({
      keys,
      hintMode,
      onHit: (pitch) => this.ctx.log.hit(pitch),
      onMiss: (pitch, expected) => this.ctx.log.miss(pitch, expected),
    })
    this.ui = createChordScaleUi()
    this.uiOpts = {
      engine: this.engine,
      onCloseExercise: () => this.ctx.onClose('abandoned'),
      onFinished: () => this.ctx.onClose('completed'),
      onHintModeChanged: (mode) => this.ctx.storage.set('hint-mode.v1', mode),
    }
    this.harness = createExerciseHarness({
      hud: this.ui,
      hudOpts: this.uiOpts,
      onKeyDown: (event) => this.handleKeyDown(event),
    })
  }

  mount(host: HTMLElement): void {
    this.ctx.services.renderer.clearMidi()
    this.ctx.services.synth.primeLiveInput()
    this.ctx.services.renderer.setPracticeHints(null, null)
    this.harness.mountHud(host)
  }

  start(): void {
    this.engine.start()
    this.harness.attachKeys()
  }

  stop(): void {
    this.harness.detachKeys()
    this.ctx.services.renderer.setPracticeHints(null, null)
  }

  unmount(): void {
    this.harness.unmountHud()
  }

  onNoteOn(evt: BusNoteEvent): void {
    this.engine.noteOn(evt.pitch)
  }

  result(): ExerciseResult | null {
    const attempts = this.engine.state.hits + this.engine.state.misses
    if (attempts === 0) return null

    const today = localIsoDay()
    let mastery = this.ctx.storage.get<ChordScaleMastery>('mastery.v1', createEmptyMastery())
    for (const [key, run] of Object.entries(this.engine.keyRunsSnapshot)) {
      mastery = updateKeyMastery(mastery, key, run, today)
    }
    this.ctx.storage.set('mastery.v1', mastery)

    return standardResult({
      exerciseId: this.descriptor.id,
      hits: this.engine.state.hits,
      misses: this.engine.state.misses,
      difficultyWeight: DIFFICULTY_WEIGHT,
      weakSpots: this.engine.weakSpots,
      completed: this.engine.state.phase === 'done',
    })
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (isKeyboardShortcutIgnored(event)) return
    if (event.code === 'Escape') {
      event.preventDefault()
      this.ctx.onClose('abandoned')
    }
  }
}
