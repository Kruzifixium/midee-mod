import type { BusNoteEvent } from '../../../core/input/InputBus'
import { t } from '../../../i18n'
import type { Exercise, ExerciseDescriptor } from '../../core/Exercise'
import type { ExerciseContext } from '../../core/ExerciseContext'
import { createExerciseHarness } from '../../core/exerciseHarness'
import { isKeyboardShortcutIgnored } from '../../core/keyboard'
import type { ExerciseResult } from '../../core/Result'
import { standardResult } from '../../core/resultHelpers'
import { ChordScaleEngine } from './engine'
import { createChordScaleUi } from './ui'

const DIFFICULTY_WEIGHT = 1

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
  }

  constructor(private readonly ctx: ExerciseContext) {
    this.engine = new ChordScaleEngine({
      onHit: (pitch) => this.ctx.log.hit(pitch),
      onMiss: (pitch, expected) => this.ctx.log.miss(pitch, expected),
    })
    this.ui = createChordScaleUi()
    this.uiOpts = {
      engine: this.engine,
      onCloseExercise: () => this.ctx.onClose('abandoned'),
      onFinished: () => this.ctx.onClose('completed'),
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
    return standardResult({
      exerciseId: this.descriptor.id,
      hits: this.engine.state.hits,
      misses: this.engine.state.misses,
      difficultyWeight: DIFFICULTY_WEIGHT,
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
