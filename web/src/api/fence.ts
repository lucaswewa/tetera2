// The fence: a command counts as done only once the page has applied the change it made, so the
// UI never shows the document as it was before it (ADR-0002, decision 3).
import type { Version } from '@tetera2/protocol'

/**
 * Waits for the copy of the document to reach a version. The subscription calls {@link moved}
 * each time it applies a change or a snapshot; {@link reached} resolves once the copy's version
 * is at least the one asked for, however it got there: one change after another, a skip, or a
 * snapshot.
 */
export class Fence {
  readonly #applied: () => Version | undefined
  readonly #waiting = new Set<{ readonly version: number; readonly resolve: () => void }>()

  /** `applied` says the copy's version: the last change it applied, if any. */
  constructor(applied: () => Version | undefined) {
    this.#applied = applied
  }

  /** Resolves once the copy has applied `version`: at once, if it already has. */
  reached(version: number): Promise<void> {
    if (this.#passed(version)) return Promise.resolve()
    return new Promise((resolve) => this.#waiting.add({ version, resolve }))
  }

  /** The copy's version has moved: resolves each wait it has reached. */
  moved(): void {
    for (const waiting of this.#waiting) {
      if (this.#passed(waiting.version)) {
        this.#waiting.delete(waiting)
        waiting.resolve()
      }
    }
  }

  /** How many waits are still waiting. */
  get waiting(): number {
    return this.#waiting.size
  }

  #passed(version: number): boolean {
    const applied = this.#applied()
    return applied !== undefined && applied >= version
  }
}
