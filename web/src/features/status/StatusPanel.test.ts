import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { withStrings } from '../../../test/strings'
import StatusPanel from './StatusPanel.vue'

const endpoint = { url: 'http://127.0.0.1:5000' }

describe('StatusPanel', () => {
  it('shows a connected core and the adapter', () => {
    const panel = mount(StatusPanel, {
      props: {
        hostKind: 'desktop',
        connection: { state: 'connected', endpoint, apiVersion: '0.2.0' },
        probe: {
          state: 'available',
          adapter: 'nvidia ada',
          limits: {
            maxBufferSize: 2 ** 31,
            maxStorageBufferBindingSize: 2 ** 30,
            maxTextureDimension3D: 2048,
          },
        },
      },
      global: withStrings(),
    })
    expect(panel.get('[data-testid="host-status"]').text()).toBe('Desktop')
    expect(panel.get('[data-testid="core-status"]').text()).toBe('Connected, API 0.2.0')
    expect(panel.get('[data-testid="gpu-status"]').text()).toBe('nvidia ada')
    expect(panel.text()).toContain('2,048 MiB')
  })

  it('says when there is no core and no WebGPU', () => {
    const panel = mount(StatusPanel, {
      props: {
        hostKind: 'browser',
        connection: { state: 'unreachable', reason: 'HTTP 404' },
        probe: { state: 'unavailable', reason: 'this page has no WebGPU' },
      },
      global: withStrings(),
    })
    expect(panel.get('[data-testid="core-status"]').text()).toBe('Not reachable')
    expect(panel.get('[data-testid="gpu-status"]').text()).toBe('Unavailable')
  })
})
