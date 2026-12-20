// Records what a core sends a subscriber of the document, for api/'s unit tests: its changes
// and two snapshots, into src/api/fixtures/doc.json. From web/, with a core's server:
//
//   node e2e/record-doc.ts ..\desktop\binaries\tetera2-server-x86_64-pc-windows-msvc.exe
//
// The core runs with `--listen` on port 0 and a temporary data root. The commands: two
// entities added, a transform and a material changed, a snapshot taken, a mesh imported, an
// import that fails, and an entity removed; then the last snapshot.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'

const server = process.argv[2]
if (server === undefined) throw new Error('usage: node e2e/record-doc.ts <tetera2-server.exe>')
const folder = mkdtempSync(path.join(tmpdir(), 'tetera2-record-doc-'))
const core = spawn(server, ['--listen', '127.0.0.1:0', '--data-root', folder], { stdio: 'pipe' })
const url = await new Promise<string>((resolve, reject) => {
  let said = ''
  const read = (chunk: Buffer) => {
    said += chunk.toString()
    const found = /serving on (http:\/\/127\.0\.0\.1:\d+)\//.exec(said)
    if (found?.[1] !== undefined) resolve(found[1])
  }
  core.stdout.on('data', read)
  core.stderr.on('data', read)
  core.on('exit', (code) => reject(new Error(`the core exited with ${code}: ${said}`)))
})

type Message = { type: string; [field: string]: unknown }
type Change = { version: number; job?: { status: string } }

/** A subscription of the document, with every message it has received. */
function subscribe() {
  const socket = new WebSocket(`${url.replace('http', 'ws')}/subscription/socket`)
  const received: Message[] = []
  let wake = () => {}
  socket.onopen = () =>
    socket.send(JSON.stringify({ type: 'subscribe', topic: 'doc', protocol: '0.1' }))
  socket.onmessage = (event) => {
    received.push(JSON.parse(String(event.data)) as Message)
    wake()
  }
  const changes = () =>
    received.flatMap((m) => (m.type === 'changes' ? (m['changes'] as Change[]) : []))
  /** Resolves once `ready` holds of what has come. */
  const until = (ready: () => boolean) =>
    new Promise<void>((resolve) => {
      wake = () => {
        if (ready()) resolve()
      }
      wake()
    })
  return { socket, received, changes, until }
}

const subscriber = subscribe()
await subscriber.until(() => subscriber.received.length > 0)
let version = 0

/** Invokes a `document` command, and waits for the change it makes. */
async function command(name: string, input: object, made = (c: Change) => c.version > version) {
  const answer = await fetch(`${url}/document/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: randomUUID(), base: version, ...input }),
  })
  if (!answer.ok) throw new Error(`${name}: HTTP ${answer.status}: ${await answer.text()}`)
  await subscriber.until(() => subscriber.changes().some(made))
  version = Math.max(...subscriber.changes().map((c) => c.version))
}

async function upload(bytes: string): Promise<string> {
  const answer = await fetch(`${url}/content/upload`, { method: 'POST', body: bytes })
  return ((await answer.json()) as { handle: string }).handle
}

/** A snapshot of the document now, as a new subscriber gets it, fetched at `/data/{handle}`. */
async function snapshot(): Promise<unknown> {
  const fresh = subscribe()
  await fresh.until(() => fresh.received.length > 0)
  fresh.socket.close()
  const first = fresh.received[0]
  if (first?.type !== 'snapshot') throw new Error(`not a snapshot: ${JSON.stringify(first)}`)
  return (await fetch(`${url}/data/${String(first['handle'])}`)).json()
}

const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const grey = { color: [0.5, 0.5, 0.5], opacity: 1 }
await command('add_entity', { kind: 'marker', transform: identity, material: grey })
await command('add_entity', { kind: 'marker', transform: identity, material: grey })
await command('set_transform', { id: 1, transform: [...identity.slice(0, 12), 0.25, -1.5, 3, 1] })
await command('set_material', { id: 2, material: { color: [1, 0.2, 0], opacity: 0.4 } })
const midway = await snapshot()
const triangle = [
  'ply',
  'format ascii 1.0',
  'element vertex 3',
  'property float x',
  'property float y',
  'property float z',
  'element face 1',
  'property list uchar int vertex_indices',
  'end_header',
  '0 0 0',
  '1 0 0',
  '0 1 0',
  '3 0 1 2',
  '',
].join('\n')
const finished = (c: Change) => c.job?.status === 'completed' || c.job?.status === 'error'
const finishedAfter = (v: number) => (c: Change) => c.version > v && finished(c)
await command('import', { upload: await upload(triangle), format: 'ply' }, finishedAfter(version))
await command(
  'import',
  { upload: await upload('not a mesh'), format: 'ply' },
  finishedAfter(version),
)
await command('remove_entity', { id: 1 })
const last = await snapshot()

subscriber.socket.close()
core.kill()
const recorded = {
  recorded: `by e2e/record-doc.ts, from ${path.basename(server)}`,
  first: subscriber.received[0],
  changes: subscriber.changes(),
  snapshots: { midway, last },
}
const out = new URL('../src/api/fixtures/doc.json', import.meta.url)
writeFileSync(out, `${JSON.stringify(recorded, null, 2)}\n`)
rmSync(folder, { recursive: true, force: true })
process.stdout.write(`${recorded.changes.length} changes, to version ${version}: ${out.pathname}\n`)
