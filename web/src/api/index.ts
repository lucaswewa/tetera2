export { describeRange, isSupported, place, SUPPORTED } from './compat'
export type { Place } from './compat'
export { API_VERSION_PATH, connect } from './connection'
export type { Endpoint } from './client'
export type { Connection } from './connection'
export { CHECK_EVERY_MS, watchCore } from './watch'
export type { CoreStatus, WatchOptions } from './watch'
export { GIVE_UP_AFTER_MS, Lost, newKey, Refused, RESEND_AFTER_MS, sendCommand } from './commands'
export type {
  CommandInput,
  CommandName,
  CommandOutput,
  CommandStatus,
  CommandTarget,
} from './commands'
export type { DocumentCopy } from './document'
export { Fence } from './fence'
export { followDocument } from './subscription'
export type { FollowStatus } from './subscription'
// The protocol's names, for the layers that may not import it.
export { toEntityId, toJobId, toVersion } from '@tetera2/protocol'
export type { Entity, Job, Version } from '@tetera2/protocol'
