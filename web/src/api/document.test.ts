import {
  decodeChange,
  decodeSnapshot,
  toEntityId,
  toJobId,
  toVersion,
  type Change,
  type Snapshot,
} from '@tetera2/protocol'
import { describe, expect, it } from 'vitest'
import { apply, Diverged, emptyCopy, resetTo, type DocumentCopy } from './document'
import recorded from './fixtures/doc.json'

// What core 0.2.0 sent a subscriber (e2e/record-doc.ts), read as the page reads it.
const changes: Change[] = recorded.changes.map((c) => decodeChange(JSON.stringify(c)))
const midway: Snapshot = decodeSnapshot(JSON.stringify(recorded.snapshots.midway))
const last: Snapshot = decodeSnapshot(JSON.stringify(recorded.snapshots.last))

/** The copy as a snapshot has it, to compare with a snapshot. */
function asSnapshot(copy: DocumentCopy) {
  return {
    version: copy.version,
    entities: [...copy.entities.values()].sort((a, b) => a.id - b.id),
    jobs: [...copy.jobs.values()],
  }
}

/** `change`, made at another version. */
const at = (change: Change, version: number): Change => ({ ...change, version: toVersion(version) })
const id = toEntityId

function snapshotted(snapshot: Snapshot) {
  return { version: snapshot.version, entities: snapshot.entities, jobs: snapshot.jobs ?? [] }
}

describe("the document's copy", () => {
  it('reaches the last snapshot from the recorded changes', () => {
    const copy = emptyCopy()
    for (const change of changes) expect(apply(copy, change)).toBe(true)
    expect(asSnapshot(copy)).toEqual(snapshotted(last))
  })

  it('reaches it from a snapshot taken midway, and the changes after it', () => {
    const copy = emptyCopy()
    resetTo(copy, midway)
    expect(asSnapshot(copy)).toEqual(snapshotted(midway))
    for (const change of changes.filter((c) => c.version > midway.version)) apply(copy, change)
    expect(asSnapshot(copy)).toEqual(snapshotted(last))
  })

  it('passes over a change it has applied, as a resumed subscription sends again', () => {
    const copy = emptyCopy()
    resetTo(copy, midway)
    const before = asSnapshot(copy)
    for (const change of changes.filter((c) => c.version <= midway.version)) {
      expect(apply(copy, change)).toBe(false)
    }
    expect(asSnapshot(copy)).toEqual(before)
  })

  it('applies a change after a skipped version, as versions only go up', () => {
    const copy = emptyCopy()
    resetTo(copy, midway)
    const later = at(changes[8]!, changes[8]!.version + 10)
    expect(apply(copy, later)).toBe(true)
    expect(copy.version).toBe(later.version)
    expect(copy.entities.has(id(1))).toBe(false)
  })

  it('keeps a job while it runs, as a snapshot lists it, and drops it when it finishes', () => {
    const copy = emptyCopy()
    const [started, completed] = [changes[4]!, changes[5]!]
    for (const change of changes.slice(0, 5)) apply(copy, change)
    expect([...copy.jobs.values()]).toEqual([started.job])
    apply(copy, completed)
    expect(copy.jobs.size).toBe(0)
    expect(copy.entities.get(id(3))?.kind).toBe('mesh')
  })

  it("takes a snapshot's jobs, and a snapshot at any version, even an earlier one", () => {
    const copy = emptyCopy()
    for (const change of changes) apply(copy, change)
    const running = { id: toJobId(7), status: 'running' } as const
    resetTo(copy, { ...midway, jobs: [running] })
    expect(asSnapshot(copy)).toEqual({ ...snapshotted(midway), jobs: [running] })
  })

  it("refuses a change that names an entity it hasn't, before applying any of it", () => {
    const copy = emptyCopy()
    resetTo(copy, midway)
    // Change 9 removes entity 1: once, then again, as if the copy had missed its removal.
    const removal = changes[8]!
    apply(copy, at(removal, 5))
    expect(() => apply(copy, at(removal, 6))).toThrow(Diverged)
    expect(copy.version).toBe(5)
    // Its first operation would have removed entity 2, which the copy still has.
    const operations: Change['operations'] = [
      { op: 'entity-removed', id: id(2) },
      { op: 'entity-removed', id: id(1) },
    ]
    expect(() => apply(copy, { ...at(removal, 7), operations })).toThrow(/names entity 1/)
    expect([...copy.entities.keys()]).toEqual([2])
    expect(copy.version).toBe(5)
  })

  it('refuses a change that adds an entity it has', () => {
    const copy = emptyCopy()
    resetTo(copy, midway)
    const twice = at(changes[0]!, 5)
    expect(() => apply(copy, twice)).toThrow(/adds entity 1, which this copy has/)
    expect(copy.version).toBe(midway.version)
  })
})
