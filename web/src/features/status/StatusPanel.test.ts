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

  it("names a core's API that's too old or too new, and the versions this app needs", () => {
    const shown = (apiVersion: string, place: 'too-old' | 'too-new') =>
      mount(StatusPanel, {
        props: {
          hostKind: 'browser',
          connection: {
            state: 'incompatible',
            endpoint,
            apiVersion,
            place,
            supported: '>=0.2.0 <0.3.0',
          },
          probe: { state: 'probing' },
        },
        global: withStrings(),
      })
        .get('[data-testid="core-status"]')
        .text()
    expect(shown('0.1.0', 'too-old')).toBe('API 0.1.0 is too old: this app needs >=0.2.0 <0.3.0')
    expect(shown('0.3.0', 'too-new')).toBe('API 0.3.0 is too new: this app needs >=0.2.0 <0.3.0')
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

  it('says when a core stops answering', () => {
    const panel = mount(StatusPanel, {
      props: {
        hostKind: 'desktop',
        connection: { state: 'gone', reason: 'the core stopped, with exit code 1' },
        probe: { state: 'probing' },
      },
      global: withStrings(),
    })
    expect(panel.get('[data-testid="core-status"]').text()).toBe('Stopped answering')
  })
})
