const STORAGE_KEY = 'midee.risingNotesEnabled'
let fallbackValue = false

export function getRisingNotesEnabled(): boolean {
  try {
    if (typeof window === 'undefined') return fallbackValue
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'false') === true
  } catch {
    return fallbackValue
  }
}

export function setRisingNotesEnabled(enabled: boolean): void {
  fallbackValue = enabled
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(enabled))
    }
  } catch {
    // Best effort; the renderer still receives the current value immediately.
  }
}
