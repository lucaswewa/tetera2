// The app's strings for a component's test: `mount(C, { global: withStrings() })`. Outside
// `src/`, so a feature's test may use what only `app/` holds.
import { createStrings } from '../src/app/strings'

export function withStrings() {
  return { plugins: [createStrings()] }
}
