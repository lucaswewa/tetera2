import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { withStrings } from '../../../test/strings'
import CommandsPanel from './CommandsPanel.vue'

describe('CommandsPanel', () => {
  it('shows each state a command went through, and when', () => {
    const panel = mount(CommandsPanel, {
      props: {
        disabled: false,
        commands: [
          {
            key: '0123456789abcdef0123456789abcdef',
            name: 'add_entity',
            steps: [
              { state: 'sent', attempt: 1, at: 0 },
              { state: 'sent', attempt: 2, reason: 'Failed to fetch', at: 251 },
              { state: 'acknowledged', version: 42, at: 262 },
              { state: 'applied', version: 42, at: 263 },
            ],
          },
          {
            key: 'fedcba9876543210fedcba9876543210',
            name: 'set_transform',
            steps: [
              { state: 'sent', attempt: 1, at: 0 },
              { state: 'refused', reason: 'edit 0 names entity 99', at: 4 },
            ],
          },
        ],
      },
      global: withStrings(),
    })
    const [added, moved] = panel.findAll('[data-testid="command"]')
    expect(added?.attributes('data-state')).toBe('applied')
    expect(added?.findAll('[data-step]').map((step) => step.text())).toEqual([
      'Sent at 0 ms',
      'Sent again (2) at 251 ms: Failed to fetch',
      'Acknowledged, version 42 at 262 ms',
      'Applied at 263 ms',
    ])
    expect(added?.get('.commands__name').text()).toBe('add_entity')
    expect(added?.get('.commands__key').text()).toBe('01234567')
    expect(moved?.attributes('data-state')).toBe('refused')
    expect(moved?.get('[data-step="refused"]').text()).toBe(
      'Refused at 4 ms: edit 0 names entity 99',
    )
  })

  it('asks for a marker, unless there is no core yet', async () => {
    const shown = (disabled: boolean) =>
      mount(CommandsPanel, { props: { disabled, commands: [] }, global: withStrings() })
    const ready = shown(false)
    expect(ready.text()).toContain('None sent yet')
    await ready.get('[data-testid="add-marker"]').trigger('click')
    expect(ready.emitted('add')).toHaveLength(1)
    const waiting = shown(true)
    expect(waiting.get('[data-testid="add-marker"]').attributes()).toHaveProperty('disabled')
  })
})
