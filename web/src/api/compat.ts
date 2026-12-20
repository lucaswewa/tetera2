/**
 * The core API versions this UI works with: at least `min`, below `below` (ADR-0004). A UI and a
 * core of different releases meet whenever a browser opens a remote core, so each says which
 * it is and the UI refuses a core it wasn't built for.
 */
export const SUPPORTED = { min: '0.2.0', below: '0.3.0' } as const

export interface Range {
  readonly min: string
  readonly below: string
}

type Version = readonly [number, number, number]

/** `MAJOR.MINOR.PATCH`, numbers only; anything else is undefined. */
export function parseVersion(text: string): Version | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(text.trim())
  if (match === null) return undefined
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function compare(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

/** Whether a core reporting `version` is one this UI works with. */
export function isSupported(version: string, range: Range = SUPPORTED): boolean {
  const v = parseVersion(version)
  const min = parseVersion(range.min)
  const below = parseVersion(range.below)
  if (v === undefined || min === undefined || below === undefined) return false
  return compare(v, min) >= 0 && compare(v, below) < 0
}

/** The range as people read it: `>=0.2.0 <0.3.0`. */
export function describeRange(range: Range = SUPPORTED): string {
  return `>=${range.min} <${range.below}`
}
