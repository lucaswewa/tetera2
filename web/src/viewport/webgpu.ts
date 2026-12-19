/** The limits a renderer of large data cares about first (ADR-0001's first spike). */
export interface GpuLimits {
  readonly maxBufferSize: number
  readonly maxStorageBufferBindingSize: number
  readonly maxTextureDimension3D: number
}

/** Whether the page has WebGPU, and what kind. */
export type GpuProbe =
  | { readonly state: 'available'; readonly adapter: string; readonly limits: GpuLimits }
  | { readonly state: 'unavailable'; readonly reason: string }

/** An adapter to draw with, and what was found. */
export interface OpenedGpu {
  readonly probe: GpuProbe
  readonly gpu?: GPU
  readonly adapter?: GPUAdapter
}

/**
 * Asks for a WebGPU adapter. WebView2 and Chromium have WebGPU, but a GPU or a driver on their
 * block list, or a remote desktop session, can leave the page without one.
 */
export async function openGpu(gpu: GPU | undefined = navigator.gpu): Promise<OpenedGpu> {
  if (gpu === undefined) {
    return { probe: { state: 'unavailable', reason: 'this page has no WebGPU' } }
  }
  let adapter: GPUAdapter | null
  try {
    adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' })
  } catch (e) {
    return { probe: { state: 'unavailable', reason: e instanceof Error ? e.message : String(e) } }
  }
  if (adapter === null) {
    return { probe: { state: 'unavailable', reason: 'no adapter: the GPU may be blocked' } }
  }
  const info = adapter.info
  const name = [info.vendor, info.architecture, info.description].filter((s) => s !== '').join(' ')
  const limits = {
    maxBufferSize: adapter.limits.maxBufferSize,
    maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
    maxTextureDimension3D: adapter.limits.maxTextureDimension3D,
  }
  return {
    probe: { state: 'available', adapter: name === '' ? 'a WebGPU adapter' : name, limits },
    gpu,
    adapter,
  }
}
