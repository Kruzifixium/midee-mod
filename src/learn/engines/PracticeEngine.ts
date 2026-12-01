import type { MasterClock } from '../../core/clock/MasterClock'
import { MIDI_MAX, MIDI_MIN, type MidiFile } from '../../core/midi/types'
import { createEventSignal } from '../../store/eventSignal'

// Minimum gap between two consecutive note-onsets to consider them a *new*
// step. Notes within this window collapse into a single chord step, which is
// how a human reads "play these together" off a score.
const STEP_GROUPING_SEC = 0.04

// Tiny seek-past offset used when the engine releases the clock — keeps the
// scheduler from re-triggering the chord the user just played.
const RESUME_NUDGE_SEC = 0.006

// The clock must move at least this far past the last cleared step before we
// re-arm waiting. Without it, a moment of float-precision drift on the very
// next tick would re-engage on the same step.
const REARM_BUFFER_SEC = 0.003

// Engage wait-mode slightly BEFORE the scheduled step time. Tone's scheduler
// pre-schedules note-ons into the WebAudio graph up to `lookAhead` seconds
// ahead; pausing the clock at exactly `step.time` doesn't recall already-
// queued events, so the player would hear the "answer" before pressing a key.
// The lead must stay > lookAhead.
//
// 10 ms pairs with `getContext().lookAhead = 0.005` set inside
// `PlayAlongExercise.start()` — 5 ms of safety margin. The aggressive pair
// keeps the perceived "wait engaged" gap to a single frame at 60 Hz, matching
// what Synthesia-class apps feel like. The override is scoped to the
// Play-Along session lifecycle so Play / Live keep Tone's default headroom
// (which is more forgiving on weaker machines) — see
// `PlayAlongExercise.start/stop` in `play-along/index.ts`.
const ENGAGE_LEAD_SEC = 0.01

// Human players often strike the next note just before the falling bar reaches
// the target edge. Treat a small anticipation as intentional instead of making
// the input feel dropped. Wider windows start to erase rhythm, so keep this
// below a typical sixteenth-note at moderate tempos.
const EARLY_ACCEPT_SEC = 0.12

// Elastic Wait v0.2: brake hard when a wait step is missed, then keep the
// musical timeline moving at a near-crawl instead of freezing. This is a
// temporal buffer, not a permanent adaptive-tempo mode.
const ELASTIC_WAIT_BRAKE_SEC = 0.35
const ELASTIC_WAIT_CRAWL_SPEED = 0.12
const ELASTIC_WAIT_ORIENTATION_CRAWL_SPEED = 0.05
const ELASTIC_WAIT_ORIENTATION_MISSES = 3
// Elastic also works with Wait OFF. When a target is missed, the timeline
// enters an elastic recovery phase for the note's own duration: effectively
// 0% -> 100%, with a strong exponential ease-in. The first ~7/8 stay very
// slow; the final eighth contains most of the acceleration.
const ELASTIC_APPROACH_SEC = 1.5
const ELASTIC_MIN_SPEED = 0.02
const ELASTIC_MAX_CHANGE_PER_SEC = 3
const ELASTIC_RECOVERY_EXPONENT = 6
const ELASTIC_RECOVERY_FLOOR = 0.02
// When the player catches the missed target during recovery, release from
// the current crawl speed to 100% quickly but continuously. This is deliberately
// much shorter than a note recovery window: finding the note should immediately
// restore normal musical flow without a jarring speed jump.
const ELASTIC_RELEASE_SEC = 0.16

export interface PracticeStep {
  // Start time of the chord step (seconds).
  time: number
  // Pitches (MIDI numbers) the user must press to advance.
  pitches: ReadonlySet<number>
  // Furthest end time of any note in this step — handy for the HUD's "next
  // bar" affordance even though the engine itself doesn't consume it.
  latestEnd: number
}

export interface PracticeStatus {
  enabled: boolean
  // True only while the engine is actively holding the clock for a step.
  // The HUD uses this to surface a "play these notes" cue.
  waiting: boolean
  // Pitches the user still needs to press to clear the current step. Empty
  // when not waiting.
  pending: ReadonlySet<number>
  // Pitches already pressed and accepted for the current step. Lights up the
  // keyboard so the player sees their progress through a chord.
  accepted: ReadonlySet<number>
  // 0..1 how complete the current step is. Drives a subtle progress ring.
  progress: number
  // The step currently waited on (or null when not waiting).
  step: PracticeStep | null
}

const EMPTY_STATUS: PracticeStatus = Object.freeze({
  enabled: false,
  waiting: false,
  pending: new Set<number>(),
  accepted: new Set<number>(),
  progress: 0,
  step: null,
})

export interface PracticeCallbacks {
  // Called when the engine wants playback to halt. The host should mirror its
  // own paused state (status.set('paused')) and call `clock.pause()`.
  onWaitStart(step: PracticeStep): void
  // Called when the engine has cleared the current step. The host should
  // resume playback from `resumeTime` — slightly past the chord onset so the
  // scheduler doesn't re-trigger the chord the user just played.
  onWaitEnd(resumeTime: number): void
  // Called while waiting so the host can continuously adapt transport speed.
  // `speed` is a normalized transport/synth speed (1 = musical target speed).
  onWaitTick?(speed: number): void
}

// Outcome of `notePressed`. `articulationMs` is wall-clock between the FIRST
// and LAST pending pitch on the cleared step — single-note steps are always
// 0 (perfect). `clearedStep` lets hosts drive the legato bonus without
// poking at engine private state.
//
// `'duplicate'` is split out from `'rejected'` because re-strikes of an
// already-accepted pitch (MIDI bounce, octave doubling) shouldn't bump an
// error counter — the user already played that note. Hosts treat
// `'duplicate'` as a no-op; `'rejected'` is a wrong-pitch press.
export type PressOutcome =
  | { kind: 'advanced'; articulationMs: number; clearedStep: PracticeStep }
  | { kind: 'accepted' }
  | { kind: 'duplicate' }
  | { kind: 'rejected' }

// Synthesia-style "wait mode". When enabled, playback halts at every chord
// onset and resumes only after the player presses the right pitches. The
// engine watches the clock + emits intent through `onWaitStart` / `onWaitEnd`;
// the host (App) owns the actual clock/appState orchestration so audio,
// visuals, and analytics stay coherent.
export class PracticeEngine {
  readonly status = createEventSignal<PracticeStatus>(EMPTY_STATUS)

  private midi: MidiFile | null = null
  private steps: PracticeStep[] = []
  private enabled = false
  // Wait is a gate; Elastic is a transport modifier. They are deliberately
  // independent so Elastic can bend the timeline even when Wait is OFF.
  private waitEnabled = true
  private elasticEnabled = true
  private elasticFactor = 1
  private lastElasticTickMs: number | null = null
  private elasticRecoveryStep: PracticeStep | null = null
  private elasticRecoveryStartedAt: number | null = null
  private elasticReleaseStartedAt: number | null = null
  private elasticReleaseFrom = 1
  // Index of the next step to wait on. -1 means "no pending step" (we're
  // either past the end or at the very start).
  private nextStepIdx = -1
  private accepted = new Set<number>()
  private pending = new Set<number>()
  private waiting = false
  // Time-cursor floor — the engine only re-arms waiting when the clock has
  // advanced past this. Set when releasing the wait so the very next tick
  // doesn't re-engage on the step we just satisfied.
  private earliestRearmTime = -Infinity
  // Wall-clock (ms) when the FIRST pending pitch of the current step landed.
  // Captured on the first `notePressed` of a step, read when the step clears
  // to compute articulationMs. Field is mutable so tests can swap in a
  // deterministic clock via reflection — there's no production caller that
  // needs to override.
  private chordStartMs: number | null = null
  private waitStartedMs: number | null = null
  // Consecutive wrong presses while waiting. Three misses mean the player
  // likely lost orientation, so the transport enters a deeper crawl.
  private consecutiveMisses = 0
  private nowMs: () => number = () =>
    typeof performance !== 'undefined' ? performance.now() : Date.now()

  private visibleTrackIds: Set<string> | null = null

  private unsubClock: (() => void) | null = null

  constructor(
    private clock: MasterClock,
    private callbacks: PracticeCallbacks,
  ) {
    this.unsubClock = clock.subscribe((t) => this.onClockTick(t))
  }

  loadMidi(midi: MidiFile | null): void {
    this.midi = midi
    this.rebuildSteps()
    this.recomputeNextStep(this.clock.currentTime)
    this.releaseInternalState()
    this.publish()
  }

  setVisibleTracks(ids: Iterable<string> | null): void {
    const previousWaitStep = this.waiting ? (this.steps[this.nextStepIdx] ?? null) : null
    this.visibleTrackIds = ids ? new Set(ids) : null
    this.rebuildSteps()
    this.releaseInternalState()
    if (!this.enabled) {
      this.publish()
      return
    }
    if (previousWaitStep && this.reengageFilteredWait(previousWaitStep)) return
    this.recomputeNextStep(this.clock.currentTime)
    if (this.engageWaitIfDue(this.clock.currentTime)) return
    this.publish()
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return
    this.enabled = enabled
    if (!enabled) {
      // Drop wait state silently — disabling practice is the CALLER'S
      // transport decision (pause, detach, mode switch). Firing `onWaitEnd`
      // here would ask the caller to resume playback while they're actively
      // trying to stop; the caller already handles resume/seek explicitly
      // when they re-enable or resume elsewhere.
      this.releaseInternalState()
    } else {
      this.recomputeNextStep(this.clock.currentTime)
    }
    this.publish()
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled)
    return this.enabled
  }

  get isEnabled(): boolean {
    return this.enabled
  }

  get isElasticEnabled(): boolean {
    return this.elasticEnabled
  }

  setWaitEnabled(enabled: boolean): void {
    if (this.waitEnabled === enabled) return
    this.waitEnabled = enabled
    if (!enabled) this.releaseInternalState()
    this.lastElasticTickMs = null
  }

  get isWaitEnabled(): boolean {
    return this.waitEnabled
  }

  setElasticEnabled(enabled: boolean): void {
    if (this.elasticEnabled === enabled) return
    this.elasticEnabled = enabled
    this.elasticFactor = 1
    this.lastElasticTickMs = null
    if (this.waiting) this.emitElasticWaitSpeed()
    else this.callbacks.onWaitTick?.(1)
  }

  get isWaiting(): boolean {
    return this.waiting
  }

  // See `PressOutcome` for the four kinds and what they signal.
  notePressed(pitch: number): PressOutcome {
    if (!this.enabled) return { kind: 'rejected' }

    // Elastic recovery is intentionally playable with Wait OFF: the missed
    // target remains the active obligation until its recovery window ends or
    // the player finally hits it.
    if (!this.waiting && !this.waitEnabled && this.elasticRecoveryStep) {
      if (!this.elasticRecoveryStep.pitches.has(pitch)) {
        this.consecutiveMisses += 1
        return { kind: 'rejected' }
      }
      const clearedStep = this.elasticRecoveryStep
      const nextIdx = this.nextStepIdx + 1
      this.nextStepIdx = nextIdx < this.steps.length ? nextIdx : -1
      this.startElasticRelease()
      this.publish()
      return { kind: 'advanced', articulationMs: 0, clearedStep }
    }

    if (!this.waitEnabled) return { kind: 'rejected' }
    if (!this.waiting && !this.tryEngageEarly(pitch)) return { kind: 'rejected' }
    if (this.accepted.has(pitch)) return { kind: 'duplicate' }
    if (!this.pending.has(pitch)) {
      this.consecutiveMisses += 1
      this.callbacks.onWaitTick?.(this.currentElasticSpeed())
      return { kind: 'rejected' }
    }
    // Articulation timer starts on the FIRST accepted pitch of the step;
    // span from first to last is what we grade.
    if (this.accepted.size === 0) {
      this.chordStartMs = this.nowMs()
    }
    this.pending.delete(pitch)
    this.accepted.add(pitch)
    if (this.pending.size === 0) {
      const startedMs = this.chordStartMs ?? this.nowMs()
      const articulationMs = Math.max(0, this.nowMs() - startedMs)
      // Snapshot the step BEFORE `advancePastCurrentStep` moves the cursor.
      const clearedStep = this.steps[this.nextStepIdx] ?? null
      this.advancePastCurrentStep()
      this.publish()
      if (clearedStep) {
        return { kind: 'advanced', articulationMs, clearedStep }
      }
      // Should be unreachable (we were waiting, so a step existed) but the
      // type system can't see that — fall back to "rejected" so callers
      // never need to defend a nullish step on the advanced branch.
      return { kind: 'rejected' }
    }
    this.publish()
    return { kind: 'accepted' }
  }

  // App calls this whenever the user seeks (scrubber, skip-back/-fwd, etc.)
  // so we re-find the next step relative to the new position.
  notifySeek(time: number): void {
    this.recomputeNextStep(time)
    this.releaseInternalState()
    this.earliestRearmTime = -Infinity
    this.publish()
  }

  peekNextStep(): PracticeStep | null {
    if (this.nextStepIdx < 0) return null
    return this.steps[this.nextStepIdx] ?? null
  }

  private onClockTick(time: number): void {
    if (!this.enabled || !this.midi) return
    if (this.waiting) {
      // Wait engages slightly before the target so an early correct hit is
      // accepted, but Elastic must NOT brake during that lead-in. The slowdown
      // starts at the actual note time: that is the moment the player has
      // missed the target and needs the recovery window.
      if (this.elasticEnabled && this.nextStepIdx >= 0) {
        const step = this.steps[this.nextStepIdx]
        if (step && time >= step.time) {
          if (!this.elasticRecoveryStep) {
            this.elasticRecoveryStep = step
            this.elasticRecoveryStartedAt = step.time
          }
          this.emitElasticRecoverySpeed(time)
          return
        }
      }
      this.callbacks.onWaitTick?.(1)
      return
    }
    if (this.nextStepIdx < 0) return

    // With Wait OFF the cursor still advances through elapsed targets. Elastic
    // then works against the *next* future target instead of getting stuck on
    // the first note forever.
    if (!this.waitEnabled) {
      if (this.elasticReleaseStartedAt !== null) {
        this.emitElasticReleaseSpeed()
        if (this.elasticReleaseStartedAt !== null) return
      }
      if (this.elasticEnabled) this.emitElasticApproachSpeed(time)
      if (this.elasticRecoveryStep) {
        const startedAt = this.elasticRecoveryStartedAt ?? time
        const duration = Math.max(
          0.08,
          this.elasticRecoveryStep.latestEnd - this.elasticRecoveryStep.time,
        )
        if (time >= startedAt + duration) {
          this.nextStepIdx += 1
          this.clearElasticRecovery()
        }
        return
      }
      this.advanceElapsedSteps(time)
      return
    }

    if (time < this.earliestRearmTime) return
    if (this.elasticEnabled) this.emitElasticApproachSpeed(time)
    this.engageWaitIfDue(time)
  }

  private engageWaitIfDue(time: number): boolean {
    if (!this.waitEnabled) return false
    const step = this.steps[this.nextStepIdx]
    if (!step) return false

    if (time >= step.time - ENGAGE_LEAD_SEC) {
      this.engageWait(step)
      return true
    }
    return false
  }

  private advanceElapsedSteps(time: number): void {
    while (this.nextStepIdx >= 0) {
      const step = this.steps[this.nextStepIdx]
      if (!step || step.time > time) return
      this.nextStepIdx += 1
      if (this.nextStepIdx >= this.steps.length) {
        this.nextStepIdx = -1
        return
      }
    }
  }

  private emitElasticApproachSpeed(time: number): void {
    if (!this.elasticEnabled) return

    // Once a target is actually missed, stop using distance-to-next-note.
    // From that moment the target owns the tempo curve for its own duration.
    if (this.elasticRecoveryStep) {
      this.emitElasticRecoverySpeed(time)
      return
    }

    const step = this.steps[this.nextStepIdx]
    if (!step) return

    const distance = Math.max(0, step.time - time)
    const progress = Math.min(1, Math.max(0, 1 - distance / ELASTIC_APPROACH_SEC))
    const desired = 1 - progress * (1 - ELASTIC_MIN_SPEED)
    this.setElasticFactor(desired)
    this.callbacks.onWaitTick?.(this.elasticFactor)

    if (time >= step.time) {
      this.elasticRecoveryStep = step
      this.elasticRecoveryStartedAt = step.time
      this.emitElasticRecoverySpeed(time)
    }
  }

  private emitElasticRecoverySpeed(time: number): void {
    const step = this.elasticRecoveryStep
    const startedAt = this.elasticRecoveryStartedAt
    if (!step || startedAt === null) return

    const duration = Math.max(0.08, step.latestEnd - step.time)
    const elapsed = Math.max(0, time - startedAt)
    const progress = Math.min(1, elapsed / duration)
    // Strong ease-in: almost no acceleration at first, then most of the
    // speed arrives near the end of the note.
    const curve =
      (Math.exp(ELASTIC_RECOVERY_EXPONENT * progress) - 1) /
      (Math.exp(ELASTIC_RECOVERY_EXPONENT) - 1)
    const desired = ELASTIC_RECOVERY_FLOOR + curve * (1 - ELASTIC_RECOVERY_FLOOR)
    // The recovery curve itself is the rate limiter. Do not apply a second
    // linear slew limiter here; that would flatten the exponential shape.
    this.elasticFactor = desired
    this.callbacks.onWaitTick?.(this.elasticFactor)
  }

  private setElasticFactor(desired: number): void {
    const now = this.nowMs()
    const dtSec =
      this.lastElasticTickMs === null ? 0 : Math.max(0, (now - this.lastElasticTickMs) / 1000)
    this.lastElasticTickMs = now
    const maxDelta = ELASTIC_MAX_CHANGE_PER_SEC * dtSec
    if (dtSec <= 0) this.elasticFactor = desired
    else this.elasticFactor += Math.max(-maxDelta, Math.min(maxDelta, desired - this.elasticFactor))
    this.elasticFactor = Math.max(ELASTIC_RECOVERY_FLOOR, Math.min(1, this.elasticFactor))
  }

  private startElasticRelease(): void {
    this.elasticReleaseFrom = this.elasticFactor
    this.elasticReleaseStartedAt = this.nowMs()
    this.elasticRecoveryStep = null
    this.elasticRecoveryStartedAt = null
  }

  private emitElasticReleaseSpeed(): void {
    const startedAt = this.elasticReleaseStartedAt
    if (startedAt === null) return

    const elapsedSec = Math.max(0, (this.nowMs() - startedAt) / 1000)
    const progress = Math.min(1, elapsedSec / ELASTIC_RELEASE_SEC)
    // Ease-out exponential: leave the current recovery speed immediately,
    // then cover almost all remaining distance to 100% in the first part of
    // the short release window, finishing exactly at 1.0 without a jump.
    const curve = progress >= 1 ? 1 : 1 - 2 ** (-10 * progress)
    this.elasticFactor = this.elasticReleaseFrom + (1 - this.elasticReleaseFrom) * curve
    this.callbacks.onWaitTick?.(this.elasticFactor)

    if (progress >= 1) {
      this.elasticReleaseStartedAt = null
      this.elasticReleaseFrom = 1
      this.elasticFactor = 1
      this.lastElasticTickMs = null
    }
  }

  private clearElasticRecovery(): void {
    this.elasticRecoveryStep = null
    this.elasticRecoveryStartedAt = null
    this.elasticReleaseStartedAt = null
    this.elasticReleaseFrom = 1
    this.elasticFactor = 1
    this.lastElasticTickMs = null
  }

  private engageWait(step: PracticeStep): void {
    this.waiting = true
    this.waitStartedMs = this.nowMs()
    this.consecutiveMisses = 0
    this.pending = new Set(step.pitches)
    this.accepted = new Set()
    this.publish()
    this.callbacks.onWaitStart(step)
    this.callbacks.onWaitTick?.(1)
  }

  private emitElasticWaitSpeed(): void {
    this.callbacks.onWaitTick?.(this.currentElasticSpeed())
  }

  private currentElasticSpeed(): number {
    if (!this.elasticEnabled) return 1
    if (this.consecutiveMisses >= ELASTIC_WAIT_ORIENTATION_MISSES) {
      return ELASTIC_WAIT_ORIENTATION_CRAWL_SPEED
    }
    const started = this.waitStartedMs
    if (started === null) return 1
    const elapsedSec = Math.max(0, (this.nowMs() - started) / 1000)
    const brakeProgress = Math.min(1, elapsedSec / ELASTIC_WAIT_BRAKE_SEC)
    return 1 - brakeProgress * (1 - ELASTIC_WAIT_CRAWL_SPEED)
  }

  private tryEngageEarly(pitch: number): boolean {
    if (this.nextStepIdx < 0) return false
    const step = this.steps[this.nextStepIdx]
    if (!step) return false
    const time = this.clock.currentTime
    if (time < step.time - EARLY_ACCEPT_SEC || time >= step.time) return false
    if (!step.pitches.has(pitch)) return false
    this.engageWait(step)
    return true
  }

  private reengageFilteredWait(previousStep: PracticeStep): boolean {
    if (!this.enabled) return false
    const idx = this.steps.findIndex(
      (step) =>
        Math.abs(step.time - previousStep.time) <= STEP_GROUPING_SEC &&
        setsIntersect(step.pitches, previousStep.pitches),
    )
    if (idx < 0) return false
    this.nextStepIdx = idx
    this.engageWait(this.steps[idx]!)
    return true
  }

  private advancePastCurrentStep(): void {
    const step = this.steps[this.nextStepIdx]
    const resumeAt = step ? step.time + RESUME_NUDGE_SEC : this.clock.currentTime
    this.earliestRearmTime = resumeAt + REARM_BUFFER_SEC
    const nextIdx = this.nextStepIdx + 1
    this.nextStepIdx = nextIdx < this.steps.length ? nextIdx : -1
    this.waiting = false
    this.pending = new Set()
    this.accepted = new Set()
    this.chordStartMs = null
    this.waitStartedMs = null
    this.consecutiveMisses = 0
    this.callbacks.onWaitTick?.(1)
    this.callbacks.onWaitEnd(resumeAt)
  }

  private releaseInternalState(): void {
    this.waiting = false
    this.pending = new Set()
    this.accepted = new Set()
    this.chordStartMs = null
    this.waitStartedMs = null
    this.consecutiveMisses = 0
  }

  private recomputeNextStep(time: number): void {
    if (this.steps.length === 0) {
      this.nextStepIdx = -1
      return
    }
    for (let i = 0; i < this.steps.length; i++) {
      if (this.steps[i]!.time >= time) {
        this.nextStepIdx = i
        return
      }
    }
    this.nextStepIdx = -1
  }

  private rebuildSteps(): void {
    if (!this.midi) {
      this.steps = []
      return
    }

    interface Onset {
      time: number
      pitch: number
      end: number
    }
    const onsets: Onset[] = []
    for (const track of this.midi.tracks) {
      if (track.isDrum) continue
      if (this.visibleTrackIds && !this.visibleTrackIds.has(track.id)) continue
      for (const note of track.notes) {
        // No key for it on an 88-key piano — the player can't press it, and
        // the roll doesn't draw it, so waiting on it would stall forever.
        if (note.pitch < MIDI_MIN || note.pitch > MIDI_MAX) continue
        onsets.push({
          time: note.time,
          pitch: note.pitch,
          end: note.time + note.duration,
        })
      }
    }
    onsets.sort((a, b) => a.time - b.time)

    const steps: PracticeStep[] = []
    let i = 0
    while (i < onsets.length) {
      const head = onsets[i]!
      const groupEnd = head.time + STEP_GROUPING_SEC
      const pitches = new Set<number>([head.pitch])
      let latestEnd = head.end
      let j = i + 1
      while (j < onsets.length && onsets[j]!.time <= groupEnd) {
        pitches.add(onsets[j]!.pitch)
        if (onsets[j]!.end > latestEnd) latestEnd = onsets[j]!.end
        j++
      }
      steps.push({ time: head.time, pitches, latestEnd })
      i = j
    }

    this.steps = steps
  }

  private publish(): void {
    if (!this.enabled) {
      this.status.set(EMPTY_STATUS)
      return
    }

    const total = this.waiting ? this.pending.size + this.accepted.size : 0
    const progress = total > 0 ? this.accepted.size / total : 0
    const step =
      this.waiting && this.nextStepIdx >= 0 ? (this.steps[this.nextStepIdx] ?? null) : null
    this.status.set({
      enabled: true,
      waiting: this.waiting,
      pending: new Set(this.pending),
      accepted: new Set(this.accepted),
      progress,
      step,
    })
  }

  dispose(): void {
    this.unsubClock?.()
    this.unsubClock = null
  }
}

function setsIntersect(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  for (const value of a) {
    if (b.has(value)) return true
  }
  return false
}
