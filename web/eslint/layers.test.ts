import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { layerOf, refusal } from './layers.js'

const src = path.resolve('/repo/web/src')
const file = (rel: string) => path.join(src, ...rel.split('/'))

describe('layers', () => {
  it('places files in their layer', () => {
    expect(layerOf(file('main.ts'), src)).toEqual({ layer: 'root' })
    expect(layerOf(file('features/status/StatusPanel.vue'), src)).toEqual({
      layer: 'features',
      feature: 'status',
    })
    expect(layerOf(path.resolve('/repo/web/vite.config.ts'), src)).toBeUndefined()
  })

  it('places a layer folder, imported for its index, in its layer', () => {
    expect(layerOf(file('api'), src)).toEqual({ layer: 'api' })
    expect(layerOf(file('features/status'), src)).toEqual({ layer: 'features', feature: 'status' })
    expect(refusal(file('app/session.ts'), '../api', src)).toBeUndefined()
    expect(refusal(file('features/status/StatusPanel.vue'), '../../ui', src)).toBeUndefined()
    expect(refusal(file('ui/Badge.vue'), '../api', src)).toMatch('`ui/` may not')
  })

  it('lets each layer import what the table allows', () => {
    expect(refusal(file('app/create.ts'), '@/viewport', src)).toBeUndefined()
    expect(refusal(file('features/status/StatusPanel.vue'), '../../ui', src)).toBeUndefined()
    expect(refusal(file('viewport/Viewport.vue'), '@/ui', src)).toBeUndefined()
  })

  it('refuses what it does not', () => {
    expect(refusal(file('ui/Badge.vue'), '@/api', src)).toMatch('`ui/` may not import from `api/`')
    expect(refusal(file('api/connection.ts'), '../host', src)).toMatch('`api/` may not')
    expect(refusal(file('viewport/Viewport.vue'), '@/features/status', src)).toMatch(
      '`viewport/` may not',
    )
  })

  it('keeps features apart', () => {
    expect(refusal(file('features/status/a.ts'), '../scene/b', src)).toMatch(
      'a feature may not import another',
    )
  })

  it('keeps packages to their one place', () => {
    expect(refusal(file('host/desktop.ts'), '@tauri-apps/api/core', src)).toBeUndefined()
    expect(refusal(file('host/browser.ts'), '@tauri-apps/api/core', src)).toMatch(
      'only `host/desktop.ts`',
    )
    expect(refusal(file('ui/Tooltip.vue'), 'reka-ui', src)).toBeUndefined()
    expect(refusal(file('features/status/a.ts'), 'reka-ui', src)).toMatch('only `ui/`')
    expect(refusal(file('features/status/a.ts'), 'vue', src)).toBeUndefined()
  })
})
