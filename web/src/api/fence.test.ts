import { toVersion, type Version } from '@tetera2/protocol'
import { describe, expect, it } from 'vitest'
import { Fence } from './fence'

/** A copy's version, as the fence reads it, and a way to move it. */
function copyAt(version: number | undefined) {
  const copy: { version: Version | undefined } = {
    version: version === undefined ? undefined : toVersion(version),
  }
  const fence = new Fence(() => copy.version)
  const moveTo = (next: number | undefined) => {
    copy.version = next === undefined ? undefined : toVersion(next)
    fence.moved()
  }
  return { fence, moveTo }
}

/** Whether `promise` has settled, once the microtasks before it have run. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false
  void promise.then(() => (done = true))
  await Promise.resolve()
  await Promise.resolve()
  return done
}

describe('Fence', () => {
  it('lets a version the copy has applied through at once', async () => {
    const { fence } = copyAt(42)
    expect(await settled(fence.reached(42))).toBe(true)
    expect(await settled(fence.reached(7))).toBe(true)
    expect(fence.waiting).toBe(0)
  })

  it('holds a version until the copy applies it, and lets the ones it passes through', async () => {
    const { fence, moveTo } = copyAt(40)
    const at42 = fence.reached(42)
    const at45 = fence.reached(45)
    moveTo(41)
    expect(await settled(at42)).toBe(false)
    // Versions may skip: 43 passes 42.
    moveTo(43)
    expect(await settled(at42)).toBe(true)
    expect(await settled(at45)).toBe(false)
    expect(fence.waiting).toBe(1)
  })

  it('lets through what a snapshot passes, but not what an earlier one does', async () => {
    const { fence, moveTo } = copyAt(undefined)
    const at3 = fence.reached(3)
    const at9 = fence.reached(9)
    // A copy that has no version yet has applied nothing.
    moveTo(undefined)
    expect(await settled(at3)).toBe(false)
    moveTo(2)
    expect(await settled(at3)).toBe(false)
    moveTo(10)
    expect(await settled(at3)).toBe(true)
    expect(await settled(at9)).toBe(true)
    expect(fence.waiting).toBe(0)
  })
})
