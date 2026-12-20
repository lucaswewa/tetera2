import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { withStrings } from '../../../test/strings'
import { toEntityId, toJobId, toVersion, type Entity } from '../../api'
import DocumentPanel from './DocumentPanel.vue'

const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const entity = (id: number, kind: string, data = {}): Entity => ({
  id: toEntityId(id),
  kind,
  transform: [...identity.slice(0, 12), 0.25, -1.5, 3, 1],
  material: { color: [0.5, 0.5, 0.5], opacity: 1 },
  data,
})

describe('DocumentPanel', () => {
  it("lists the entities, where they are and their data's handles", () => {
    const mesh = '49e93c41926d74f5e082bca6a04977bce8cf452c402623be91e949c02fadfec6'
    const panel = mount(DocumentPanel, {
      props: {
        status: { state: 'following' },
        version: toVersion(9),
        entities: [entity(2, 'marker'), entity(3, 'mesh', { mesh })],
        jobs: [{ id: toJobId(4), status: 'running' }],
      },
      global: withStrings(),
    })
    expect(panel.get('[data-testid="document-status"]').text()).toBe('Following, version 9')
    expect(panel.get('[data-testid="document-count"]').text()).toBe('2 entities')
    const rows = panel.findAll('tbody tr').map((row) => row.findAll('td').map((td) => td.text()))
    expect(rows).toEqual([
      ['2', 'marker', '0.25, -1.5, 3', ''],
      ['3', 'mesh', '0.25, -1.5, 3', 'mesh 49e93c41…'],
    ])
    expect(panel.get('[data-testid="document-jobs"]').text()).toBe('Job 4: running')
  })

  it('says why it is resuming or was refused, and counts no entities', () => {
    const shown = (status: { state: 'resuming' | 'refused'; reason: string }) =>
      mount(DocumentPanel, {
        props: { status, version: undefined, entities: [], jobs: [] },
        global: withStrings(),
      })
    const resuming = shown({ state: 'resuming', reason: 'the socket closed: 1006' })
    expect(resuming.get('[data-testid="document-status"]').text()).toBe('Resuming')
    expect(resuming.get('[data-testid="document-count"]').text()).toBe('No entities')
    expect(resuming.find('[data-testid="document-entities"]').exists()).toBe(false)
    const refused = shown({ state: 'refused', reason: 'unsupported-protocol' })
    expect(refused.get('[data-testid="document-status"]').text()).toBe('Refused')
  })
})
