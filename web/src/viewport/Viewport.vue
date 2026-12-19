<script setup lang="ts">
// The 3D viewport (ADR-0001). Until tetera2-render has a release, it only opens WebGPU and
// clears the canvas: enough to know the page can draw, and what with. The renderer will replace
// `draw`, and own the data plane's client (ADR-0002).
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import { openGpu, type GpuProbe } from './webgpu'

const emit = defineEmits<{ probed: [probe: GpuProbe] }>()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')

let device: GPUDevice | undefined
let context: GPUCanvasContext | undefined
let observer: ResizeObserver | undefined
let frame = 0

function draw() {
  frame = 0
  if (device === undefined || context === undefined) return
  const encoder = device.createCommandEncoder()
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: context.getCurrentTexture().createView(),
        clearValue: { r: 0.11, g: 0.12, b: 0.14, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      },
    ],
  })
  pass.end()
  device.queue.submit([encoder.finish()])
}

/** Draws on the next frame, once however often it is asked: the viewport draws on demand. */
function requestDraw() {
  if (frame === 0) frame = requestAnimationFrame(draw)
}

onMounted(async () => {
  const opened = await openGpu()
  emit('probed', opened.probe)
  const target = canvas.value
  if (opened.adapter === undefined || opened.gpu === undefined || target === null) return
  device = await opened.adapter.requestDevice()
  context = target.getContext('webgpu') ?? undefined
  if (context === undefined) return
  context.configure({ device, format: opened.gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' })
  observer = new ResizeObserver(([entry]) => {
    const size = entry?.devicePixelContentBoxSize?.[0]
    target.width = Math.max(
      1,
      size?.inlineSize ?? Math.round(target.clientWidth * devicePixelRatio),
    )
    target.height = Math.max(
      1,
      size?.blockSize ?? Math.round(target.clientHeight * devicePixelRatio),
    )
    requestDraw()
  })
  observer.observe(target, { box: 'device-pixel-content-box' })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  if (frame !== 0) cancelAnimationFrame(frame)
  device?.destroy()
})
</script>

<template>
  <div class="viewport">
    <canvas ref="canvas" class="viewport__canvas" />
  </div>
</template>

<style scoped>
.viewport {
  position: relative;
  min-width: 0;
  min-height: 0;
  background: rgb(28 31 36);
}

.viewport__canvas {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
