// The page's copy of the document: its entities and its jobs at the last version applied, fed
// only by the subscription's snapshots and changes (ADR-0002, decision 4).
import type { Change, Entity, EntityId, Job, JobId, Snapshot, Version } from '@tetera2/protocol'

/** The document as the page holds it. The store makes it reactive. */
export interface DocumentCopy {
  /** The last version applied: none before the first snapshot or change. */
  version: Version | undefined
  readonly entities: Map<EntityId, Entity>
  /** The jobs not finished, `pending` or `running`, as a snapshot lists them. */
  readonly jobs: Map<JobId, Job>
}

/** A copy with nothing in it yet. */
export function emptyCopy(): DocumentCopy {
  return { version: undefined, entities: new Map(), jobs: new Map() }
}

/**
 * A change that names what the copy can't have: an entity it hasn't, or one it has already. The
 * copy has gone wrong, so it's replaced with a snapshot.
 */
export class Diverged extends Error {
  override name = 'Diverged'
}

/**
 * Makes the copy the snapshot's, at its version, whatever the copy was at: even a later version,
 * as a core with another document answers.
 */
export function resetTo(copy: DocumentCopy, snapshot: Snapshot) {
  copy.entities.clear()
  for (const entity of snapshot.entities) copy.entities.set(entity.id, entity)
  copy.jobs.clear()
  for (const job of snapshot.jobs ?? []) setJob(copy, job)
  copy.version = snapshot.version
}

/**
 * Applies `change` if it's newer than the last change applied, and returns whether it did.
 *
 * - **The version check:** a change at or below the copy's version was applied already, as the
 *   changes a resumed subscription sends again, and is passed over. Versions only go up, but they
 *   may skip, so a change is applied if it's greater, not only if it's the next.
 * - **All or nothing:** its operations are checked against the copy before any is applied, so a
 *   change that throws {@link Diverged} leaves the copy as it was.
 */
export function apply(copy: DocumentCopy, change: Change): boolean {
  if (copy.version !== undefined && change.version <= copy.version) return false
  // What the operations make of the entities they touch, in order; undefined is removed.
  const touched = new Map<EntityId, Entity | undefined>()
  const current = (id: EntityId) => (touched.has(id) ? touched.get(id) : copy.entities.get(id))
  const existing = (id: EntityId) => {
    const entity = current(id)
    if (entity === undefined) {
      throw new Diverged(`change ${change.version} names entity ${id}, which this copy hasn't`)
    }
    return entity
  }
  for (const operation of change.operations) {
    switch (operation.op) {
      case 'entity-added':
        if (current(operation.entity.id) !== undefined) {
          throw new Diverged(
            `change ${change.version} adds entity ${operation.entity.id}, which this copy has`,
          )
        }
        touched.set(operation.entity.id, operation.entity)
        break
      case 'entity-removed':
        existing(operation.id)
        touched.set(operation.id, undefined)
        break
      case 'transform-changed':
        touched.set(operation.id, { ...existing(operation.id), transform: operation.transform })
        break
      case 'material-changed':
        touched.set(operation.id, { ...existing(operation.id), material: operation.material })
        break
      case 'data-changed':
        touched.set(operation.id, { ...existing(operation.id), data: operation.data })
        break
      default: {
        // The protocol's reader refuses an op it doesn't know, so none gets here.
        const unknown: never = operation
        throw new Diverged(`change ${change.version} has an op this page doesn't know: ${unknown}`)
      }
    }
  }
  for (const [id, entity] of touched) {
    if (entity === undefined) copy.entities.delete(id)
    else copy.entities.set(id, entity)
  }
  if (change.job !== undefined) setJob(copy, change.job)
  copy.version = change.version
  return true
}

/** Keeps a job while it isn't finished, as a snapshot does. */
function setJob(copy: DocumentCopy, job: Job) {
  if (job.status === 'pending' || job.status === 'running') copy.jobs.set(job.id, job)
  else copy.jobs.delete(job.id)
}
