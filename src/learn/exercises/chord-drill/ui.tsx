import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js'
import { t } from '../../../i18n'
import { icons } from '../../../ui/icons'
import type { PracticeStatus } from '../../engines/PracticeEngine'
import { createMountHandle } from '../../ui/mountComponent'
import type { PlayAlongEngine } from '../play-along/engine'
import { currentChordIndex, getChordDrillPlan } from './theory'
import './styles.css'

export interface ChordDrillUiOptions {
  engine: PlayAlongEngine
  onCloseExercise: () => void
  onFinished: () => void
}

function ChordDrillCard(props: ChordDrillUiOptions) {
  const engine = props.engine
  const plan = getChordDrillPlan()
  const [clockTime, setClockTime] = createSignal(engine.services.clock.currentTime)
  const [practiceStatus, setPracticeStatus] = createSignal<PracticeStatus>(
    engine.practice.status.value,
  )

  const unsubscribeClock = engine.services.clock.subscribe((time) => setClockTime(time))
  const unsubscribePractice = engine.practice.status.subscribe((status) =>
    setPracticeStatus(status),
  )
  onCleanup(() => {
    unsubscribeClock()
    unsubscribePractice()
  })

  createEffect(() => {
    const done =
      engine.state.duration > 0 &&
      clockTime() >= engine.state.duration - 0.001 &&
      !engine.state.userWantsToPlay

    if (!done) return
    const timer = window.setTimeout(() => props.onFinished(), 420)
    onCleanup(() => window.clearTimeout(timer))
  })

  const stepIndex = () => {
    const waitingStep = practiceStatus().step
    if (waitingStep) {
      const index = plan.findIndex((candidate) => candidate.time === waitingStep.time)
      if (index >= 0) return index
    }
    return currentChordIndex(clockTime())
  }
  const step = () => plan[stepIndex()] ?? plan[0]!
  const progressPct = () => ((stepIndex() + 1) / plan.length) * 100
  const acceptedCount = () => practiceStatus().accepted.size
  const preparing = () => clockTime() < step().time - 0.18

  return (
    <div class="cd-card">
      <header class="cd-card__head">
        <div class="cd-card__crumb">
          <span class="cd-card__kicker">{t('learn.chordDrill.kicker')}</span>
          <h2 class="cd-card__title">{t('learn.chordDrill.title')}</h2>
        </div>
        <button
          class="cd-card__close"
          type="button"
          aria-label={t('learn.chordScale.backAria')}
          data-tip={t('learn.chordScale.backTip')}
          onClick={() => props.onCloseExercise()}
          innerHTML={icons.close(14)}
        />
      </header>

      <div class="cd-card__progress">
        <div class="cd-card__progress-track">
          <div class="cd-card__progress-fill" style={{ '--pct': progressPct() + '%' }} />
        </div>
        <div class="cd-card__progress-meta">
          <span>
            {t('learn.chordScale.progress', {
              n: Math.min(stepIndex() + 1, plan.length),
              total: plan.length,
            })}
          </span>
          <span>{t('learn.chordDrill.waitOn')}</span>
        </div>
      </div>

      <div class="cd-card__body">
        <section class="cd-target" data-waiting={practiceStatus().waiting}>
          <div class="cd-target__label">{t('learn.chordDrill.currentChord')}</div>
          <div class="cd-target__name">{step().key.key} Major</div>
          <div class="cd-target__tones">
            <For each={step().chord}>{(tone) => <span>{tone}</span>}</For>
          </div>
          <div class="cd-target__instruction">
            {practiceStatus().waiting
              ? t('learn.chordDrill.playChord')
              : preparing()
                ? t('learn.chordDrill.getReady')
                : t('learn.chordDrill.nextChord')}
          </div>
        </section>

        <section class="cd-guide">
          <div class="cd-guide__header">
            <div>
              <span class="cd-guide__label">{t('learn.chordDrill.fallingChords')}</span>
              <span class="cd-guide__hint">{t('learn.chordDrill.fallingHint')}</span>
            </div>
            <span class="cd-guide__badge">
              <span class="cd-guide__dot" />
              {t('learn.chordDrill.waitOn')}
            </span>
          </div>
        </section>

        <section class="cd-feedback" aria-live="polite">
          <div
            class="cd-feedback__status"
            classList={{
              'cd-feedback__status--ok':
                !practiceStatus().waiting && !preparing() && engine.state.streak > 0,
              'cd-feedback__status--miss': practiceStatus().waiting && engine.state.errors > 0,
            }}
          >
            {practiceStatus().waiting
              ? t('learn.chordDrill.waiting', {
                  done: acceptedCount(),
                  total: step().pitches.length,
                })
              : preparing()
                ? t('learn.chordDrill.ready')
                : t('learn.chordDrill.nextChord')}
          </div>
          <div class="cd-feedback__stats">
            <span>
              {practiceStatus().waiting ? (
                <>
                  <strong>{acceptedCount()}</strong>/{step().pitches.length}
                </>
              ) : (
                <>
                  <strong>{step().pitches.length}</strong> {t('learn.chordDrill.notes')}
                </>
              )}
            </span>
            <span>
              <strong>{engine.state.errors}</strong> {t('learn.chordScale.errors')}
            </span>
          </div>
        </section>

        <Show
          when={
            engine.state.duration > 0 &&
            !engine.state.userWantsToPlay &&
            clockTime() >= engine.state.duration - 0.001
          }
        >
          <div class="cd-complete">
            <div class="cd-complete__eyebrow">{t('learn.chordDrill.complete')}</div>
            <h3>{t('learn.chordDrill.completeMsg')}</h3>
            <div class="cd-complete__stats">
              <span>
                <strong>{engine.state.perfect + engine.state.good}</strong>
                {t('learn.chordScale.hits')}
              </span>
              <span>
                <strong>{engine.state.errors}</strong>
                {t('learn.chordScale.errors')}
              </span>
            </div>
          </div>
        </Show>
      </div>

      <footer class="cd-card__foot">
        <span>{t('learn.chordDrill.keyboardOnly')}</span>
        <kbd>Esc</kbd>
        <span>{t('learn.chordScale.shortcutHint')}</span>
      </footer>
    </div>
  )
}

export function createChordDrillUi() {
  return createMountHandle(ChordDrillCard)
}
