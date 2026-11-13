import { MIDI_MAX, MIDI_MIN } from '../core/midi/types'

export const KEYBOARD_SIZE_OPTIONS = ['49', '61', '88'] as const
export type KeyboardSize = (typeof KEYBOARD_SIZE_OPTIONS)[number]

export const DEFAULT_KEYBOARD_SIZE: KeyboardSize = '61'

// Compact sizes use common controller ranges: 49 keys = C2–C6,
// 61 keys = C2–C7. The full 88-key piano is A0–C8.
const KEYBOARD_PITCH_RANGES: Record<KeyboardSize, { min: number; max: number }> = {
  '49': { min: 36, max: 84 },
  '61': { min: 36, max: 96 },
  '88': { min: MIDI_MIN, max: MIDI_MAX },
}

export function keyboardPitchRange(size: KeyboardSize): { min: number; max: number } {
  return KEYBOARD_PITCH_RANGES[size]
}
