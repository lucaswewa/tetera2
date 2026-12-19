import { describe, expect, it } from 'vitest'
import { openGpu } from './webgpu'

const adapter = {
  info: { vendor: 'nvidia', architecture: 'ada', description: '' },
  limits: {
    maxBufferSize: 2 ** 31,
    maxStorageBufferBindingSize: 2 ** 30,
    maxTextureDimension3D: 2048,
  },
} as unknown as GPUAdapter

const gpuWith = (found: GPUAdapter | null) =>
  ({ requestAdapter: async () => found }) as unknown as GPU

describe('openGpu', () => {
  it('names the adapter and its limits', async () => {
    const { probe } = await openGpu(gpuWith(adapter))
    expect(probe).toEqual({
      state: 'available',
      adapter: 'nvidia ada',
      limits: {
        maxBufferSize: 2 ** 31,
        maxStorageBufferBindingSize: 2 ** 30,
        maxTextureDimension3D: 2048,
      },
    })
  })

  it('says why there is none', async () => {
    expect((await openGpu(undefined)).probe).toEqual({
      state: 'unavailable',
      reason: 'this page has no WebGPU',
    })
    expect((await openGpu(gpuWith(null))).probe).toMatchObject({ state: 'unavailable' })
  })
})
