import { getContext } from 'tone'
import type { BusNoteEvent } from '../../../core/input/InputBus'
import { t } from '../../../i18n'
import type { Exercise, ExerciseDescriptor } from '../../core/Exercise'
import type { ExerciseContext } from '../../core/ExerciseContext'
import { createExerciseHarness } from '../../core/exerciseHarness'
import type { ExerciseResult } from '../../core/Result'
import { standardResult } from '../../core/resultHelpers'
import { PlayAlongEngine } from '../play-along/engine'
import { createChordDrillMidi } from './theory'
import { createChordDrillUi } from './ui'

const CHORD_DRILL_LOOK_AHEAD_SEC = 0.005

export const chordDrillDescriptor: ExerciseDescriptor = {
  id: 'chord-drill',
  get title() {
    return t('learn.exercise.chordDrill.title')
  },
  category: 'technique',
  difficulty: 'beginner',
  get blurb() {
    return t('learn.exercise.chordDrill.blurb')
  },
  factory: (ctx) => new ChordDrillExercise(ctx),
}

class ChordDrillExercise implements Exercise {
  readonly descriptor = chordDrillDescriptor

  private readonly midi = createChordDrillMidi()
  private readonly engine: PlayAlongEngine
  private readonly ui: ReturnType<typeof createChordDrillUi>
  private readonly harness: ReturnType<typeof createExerciseHarness>
  private readonly uiOpts: {
    engine: PlayAlongEngine
    onCloseExercise: () => void
    onFinished: () => void
  }
  private prevLookAhead: number | null = null
  private previousPitchRange: { min: number; max: number } | null = null
  private practiceUnsub: (() => void) | null = null

  constructor(private readonly ctx: ExerciseContext) {
    this.engine = new PlayAlongEngine({
      services: ctx.services,
      learnState: ctx.learnState,
    })
    this.ui = createChordDrillUi()
    this.uiOpts = {
      engine: this.engine,
      onCloseExercise: () => this.ctx.onClose('abandoned'),
      onFinished: () => this.ctx.onClose('completed'),
    }
    this.harness = createExerciseHarness({
      hud: this.ui,
      hudOpts: this.uiOpts,
      onKeyDown: (event) => {
        if (event.code !== 'Escape') return
        event.preventDefault()
        this.ctx.onClose('abandoned')
      },
    })
  }

  mount(host: HTMLElement): void {
    this.ctx.services.renderer.clearMidi()
    this.ctx.services.renderer.loadMidi(this.midi)
    this.previousPitchRange = this.ctx.services.renderer.pitchRange
    this.ctx.services.renderer.setPitchRange(48, 84)
    this.ctx.services.renderer.setPracticeTrackFocus(null)
    this.ctx.services.renderer.setPracticeHints(null, null)
    this.ctx.services.synth.load(this.midi).catch((err) => {
      console.error('[ChordDrill] SynthEngine.load failed:', err)
    })
    this.harness.mountHud(host)
  }

  start(): void {
    try {
      const tone = getContext()
      this.prevLookAhead = tone.lookAhead
      tone.lookAhead = CHORD_DRILL_LOOK_AHEAD_SEC
    } catch {
      this.prevLookAhead = null
    }

    this.engine.attach(this.midi)
    this.engine.setWaitEnabled(true)
    this.engine.setElasticWaitEnabled(false)

    const practiceUnsub = this.engine.practice.status.subscribe((status) => {
      if (!status.waiting) {
        this.ctx.services.renderer.setPracticeHints(null, null)
        return
      }
      this.ctx.services.renderer.setPracticeHints(status.pending, status.accepted)
    })

    this.harness.attachKeys()
    this.engine.play()

    this.practiceUnsub = practiceUnsub
  }

  stop(): void {
    this.harness.detachKeys()
    this.practiceUnsub?.()
    this.practiceUnsub = null
    this.ctx.services.renderer.setPracticeHints(null, null)
    this.ctx.services.renderer.setPracticeTrackFocus(null)
    if (this.previousPitchRange) {
      this.ctx.services.renderer.setPitchRange(
        this.previousPitchRange.min,
        this.previousPitchRange.max,
      )
      this.previousPitchRange = null
    }
    this.engine.detach()

    if (this.prevLookAhead !== null) {
      try {
        getContext().lookAhead = this.prevLookAhead
      } catch {
        // Best effort.
      }
      this.prevLookAhead = null
    }
  }

  unmount(): void {
    this.harness.unmountHud()
    this.ctx.services.renderer.setPracticeHints(null, null)
  }

  onNoteOn(evt: BusNoteEvent): void {
    const outcome = this.engine.onNoteOn(evt)
    if (outcome === 'advanced') this.ctx.log.hit(evt.pitch)
    else if (outcome === 'rejected') this.ctx.log.error()
  }

  onNoteOff(evt: BusNoteEvent): void {
    this.engine.onNoteOff(evt)
  }

  onTick(time: number): void {
    if (
      this.engine.state.duration > 0 &&
      time >= this.engine.state.duration - 0.001 &&
      !this.engine.state.userWantsToPlay
    ) {
      this.ctx.onClose('completed')
    }
  }

  result(): ExerciseResult | null {
    return standardResult({
      exerciseId: this.descriptor.id,
      hits: this.engine.state.perfect + this.engine.state.good,
      misses: this.engine.state.errors,
      difficultyWeight: 1,
      completed: true,
    })
  }
}
