import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js'
import './styles.css'
import { t } from '../../../i18n'
import { icons } from '../../../ui/icons'
import { createMountHandle } from '../../ui/mountComponent'
import type { ChordScaleEngine, ChordScaleHintMode } from './engine'

export interface ChordScaleUiOptions {
  engine: ChordScaleEngine
  onCloseExercise: () => void
  onFinished: () => void
  onHintModeChanged: (mode: ChordScaleHintMode) => void
}

const HINTS: readonly { mode: ChordScaleHintMode; label: string }[] = [
  { mode: 'full', label: 'learn.chordScale.hintFull' },
  { mode: 'name', label: 'learn.chordScale.hintName' },
  { mode: 'root', label: 'learn.chordScale.hintRoot' },
  { mode: 'hidden', label: 'learn.chordScale.hintHidden' },
]

function ChordScaleCard(props: ChordScaleUiOptions) {
  const engine = props.engine
  const keyInfo = () => engine.currentKey
  const progressPct = () =>
    engine.state.totalRounds > 0
      ? (engine.state.completedRounds / engine.state.totalRounds) * 100
      : 0

  createEffect(() => {
    if (engine.state.phase !== 'done') return
    const timer = window.setTimeout(() => props.onFinished(), 420)
    onCleanup(() => window.clearTimeout(timer))
  })

  const [hint, setHint] = createSignal<ChordScaleHintMode>(engine.state.hintMode)
  const displayTitle = () => {
    const current = keyInfo()
    if (!current) return '—'
    switch (hint()) {
      case 'full':
      case 'name':
        return current.key + ' Major'
      case 'root':
        return current.key
      case 'hidden':
        return 'Chord recall'
    }
  }

  return (
    <div class="cs-card" data-phase={engine.state.phase} data-hint={hint()}>
      <header class="cs-card__head">
        <div class="cs-card__crumb">
          <span class="cs-card__kicker">{t('learn.chordScale.kicker')}</span>
          <h2 class="cs-card__title">{t('learn.chordScale.title')}</h2>
        </div>
        <button
          class="cs-card__close"
          type="button"
          aria-label={t('learn.chordScale.backAria')}
          data-tip={t('learn.chordScale.backTip')}
          onClick={() => props.onCloseExercise()}
          innerHTML={icons.close(14)}
        />
      </header>

      <div class="cs-card__progress">
        <div class="cs-card__progress-track">
          <div class="cs-card__progress-fill" style={{ '--pct': progressPct() + '%' }} />
        </div>
        <div class="cs-card__progress-meta">
          <span>
            {t('learn.chordScale.progress', {
              n: Math.min(engine.state.completedRounds + 1, engine.state.totalRounds),
              total: engine.state.totalRounds,
            })}
          </span>
          <span>{t('learn.chordScale.direction')}</span>
        </div>
      </div>

      <div class="cs-card__body">
        <section class="cs-target">
          <div class="cs-target__label">Current chord</div>
          <div class="cs-target__name">{displayTitle()}</div>
          <Show when={hint() === 'full' && keyInfo()}>
            {(current) => (
              <div class="cs-target__tones">
                <For each={current().chord}>{(tone) => <span>{tone}</span>}</For>
              </div>
            )}
          </Show>
          <Show when={hint() === 'hidden'}>
            <div class="cs-target__hidden">?</div>
          </Show>
        </section>

        <section class="cs-scale">
          <div class="cs-scale__header">
            <div>
              <span class="cs-scale__label">Major scale</span>
              <span class="cs-scale__hint">{t('learn.chordScale.instructions')}</span>
            </div>
            <span class="cs-scale__direction">↑ ↓</span>
          </div>
          <Show when={keyInfo()} fallback={<div class="cs-scale__notes">—</div>}>
            {(current) => (
              <div class="cs-scale__notes">
                <For each={current().scale}>
                  {(note, i) => (
                    <span
                      class="cs-scale__note"
                      classList={{
                        'cs-scale__note--root': i() === 0 || i() === 7,
                      }}
                    >
                      {note}
                    </span>
                  )}
                </For>
              </div>
            )}
          </Show>
        </section>

        <section class="cs-hints" aria-label="Chord hint level">
          <span class="cs-hints__label">{t('learn.chordScale.chordTones')}</span>
          <div class="cs-hints__buttons">
            <For each={HINTS}>
              {(item) => (
                <button
                  class="cs-hint"
                  classList={{ 'cs-hint--active': hint() === item.mode }}
                  type="button"
                  aria-pressed={hint() === item.mode}
                  onClick={() => {
                    engine.setHintMode(item.mode)
                    setHint(item.mode)
                    props.onHintModeChanged(item.mode)
                  }}
                >
                  {t(item.label as Parameters<typeof t>[0])}
                </button>
              )}
            </For>
          </div>
        </section>

        <section class="cs-feedback" aria-live="polite">
          <div
            class="cs-feedback__status"
            classList={{
              'cs-feedback__status--ok': engine.state.lastCorrect === true,
              'cs-feedback__status--miss': engine.state.lastCorrect === false,
            }}
          >
            {engine.state.lastCorrect === true
              ? t('learn.chordScale.hit')
              : engine.state.lastCorrect === false && engine.state.lastExpected !== null
                ? t('learn.chordScale.miss', {
                    note: noteName(engine.state.lastExpected),
                  })
                : t('learn.chordScale.ready')}
          </div>
          <div class="cs-feedback__meter">
            <div class="cs-feedback__meter-track">
              <div
                class="cs-feedback__meter-fill"
                style={{ '--step': (engine.state.sequenceIndex / 15) * 100 + '%' }}
              />
            </div>
            <span>{engine.state.sequenceIndex}/15</span>
          </div>
        </section>

        <Show when={engine.state.phase === 'done'}>
          <div class="cs-complete">
            <div class="cs-complete__eyebrow">{t('learn.chordScale.complete')}</div>
            <h3>{t('learn.chordScale.completeMsg')}</h3>
            <div class="cs-complete__stats">
              <span>
                <strong>{Math.round(engine.accuracy * 100)}%</strong>
                {t('learn.chordScale.accuracy')}
              </span>
              <span>
                <strong>{engine.state.hits}</strong>
                {t('learn.chordScale.hits')}
              </span>
              <span>
                <strong>{engine.state.misses}</strong>
                {t('learn.chordScale.errors')}
              </span>
            </div>
          </div>
        </Show>
      </div>

      <footer class="cs-card__foot">
        <span>{t('learn.chordScale.keyboardOnly')}</span>
        <kbd>Esc</kbd>
        <span>{t('learn.chordScale.shortcutHint')}</span>
      </footer>
    </div>
  )
}

function noteName(pitch: number): string {
  const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
  return names[pitch % 12] ?? '?'
}

export function createChordScaleUi() {
  return createMountHandle(ChordScaleCard)
}
