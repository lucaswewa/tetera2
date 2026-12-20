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

/** Where a version falls against a range: before it, in it, or after it. */
export type Place = 'too-old' | 'supported' | 'too-new'

/** Where a core reporting `version` falls against `range`; undefined if either isn't a version. */
export function place(version: string, range: Range = SUPPORTED): Place | undefined {
  const v = parseVersion(version)
  const min = parseVersion(range.min)
  const below = parseVersion(range.below)
  if (v === undefined || min === undefined || below === undefined) return undefined
  if (compare(v, min) < 0) return 'too-old'
  return compare(v, below) < 0 ? 'supported' : 'too-new'
}

/** Whether a core reporting `version` is one this UI works with. */
export function isSupported(version: string, range: Range = SUPPORTED): boolean {
  return place(version, range) === 'supported'
}

/** The range as people read it: `>=0.2.0 <0.3.0`. */
export function describeRange(range: Range = SUPPORTED): string {
  return `>=${range.min} <${range.below}`
}
