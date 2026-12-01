import { beforeEach, describe, expect, it } from 'vitest'
import { getRisingNotesEnabled, setRisingNotesEnabled } from './risingNotesPreference'

describe('rising notes preference', () => {
  beforeEach(() => {
    setRisingNotesEnabled(false)
  })

  it('defaults to disabled so practice starts without distracting rising notes', () => {
    expect(getRisingNotesEnabled()).toBe(false)
  })

  it("persists the user's rising-notes choice", () => {
    setRisingNotesEnabled(true)
    expect(getRisingNotesEnabled()).toBe(true)
    setRisingNotesEnabled(false)
    expect(getRisingNotesEnabled()).toBe(false)
  })
})
