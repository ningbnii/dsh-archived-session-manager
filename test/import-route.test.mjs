import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createImportRoute, IMPORT_PATH } from '../lib/route.js'
import { resolvePaths } from '../lib/paths.js'
import { buildZip, sessionLog } from './zip-fixture.mjs'

/** Fake Host services the import drives. */
function services(calls) {
  const workspace = {
    id: 'workspace-1',
    path: '/home/someone/project',
    attachSession: async (id) => calls.push(['attach', id]),
  }
  return {
    sessionPersistence: { stat: async () => undefined },
    workspaceRegistry: {
      list: () => [workspace],
      unarchiveSession: async (id) => calls.push(['unarchive', id]),
    },
    agents: {
      createFromData: async (data, options) => {
        calls.push(['createFromData', options.mode])
        return { dispose: async () => calls.push(['dispose']) }
      },
    },
    sessionData: {
      create: async (header, options) => {
        calls.push(['create', header.cwd, options.seed.length])
        return { id: header.id }
      },
    },
    attachments: {
      saveImages: async (inputs) => {
        calls.push(['saveImages', inputs.length])
        return [{ attachmentId: 'abc123', mediaType: inputs[0].mediaType }]
      },
    },
  }
}

/** Build a route bound to a throwaway home and fake services. */
async function fixture() {
  const home = await mkdtemp(join(tmpdir(), 'dshpa-import-'))
  const calls = []
  const paths = resolvePaths({ DSH_HOME: home }, {})
  const ctx = services(calls)
  const route = createImportRoute({ ctx, paths })
  return { home, calls, route, paths }
}

const upload = (bytes) => new Request(`http://localhost${IMPORT_PATH}`, {
  method: 'POST',
  headers: { 'content-type': 'application/zip' },
  body: bytes,
})

test('imports a streamed archive and removes the temp file', async () => {
  const { home, calls, route, paths } = await fixture()
  try {
    const zip = buildZip([
      { name: 'session.v4.jsonl', data: sessionLog({ attachmentIds: ['abc123'] }) },
      { name: 'media/abc123.png', data: 'PNG' },
    ])
    const response = await route.fetch(upload(zip))
    const payload = await response.json()
    assert.equal(response.status, 200)
    assert.equal(payload.ok, true)
    assert.equal(payload.imported.id, 'session-11111111-2222-3333-4444-555555555555')
    assert.equal(payload.imported.cwd, '/home/someone/project')
    assert.deepEqual(calls[0], ['create', '/home/someone/project', 2])
    assert.deepEqual(calls[1], ['createFromData', 'create'])
    assert.deepEqual(calls[2], ['dispose'])
    assert.deepEqual(calls[3], ['attach', 'session-11111111-2222-3333-4444-555555555555'])
    const cacheDir = join(paths.home, 'cache', 'purge-archived')
    const leftovers = await readdir(cacheDir).catch(() => [])
    assert.deepEqual(leftovers, [], 'the uploaded archive must not stay on disk')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('reports a refusal with its code and status', async () => {
  const { home, route } = await fixture()
  try {
    const response = await route.fetch(upload(Buffer.from('definitely not a zip')))
    const payload = await response.json()
    assert.equal(response.status, 400)
    assert.equal(payload.ok, false)
    assert.equal(payload.code, 'not-a-zip')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('rejects an oversized upload before reading it', async () => {
  const { home, route } = await fixture()
  try {
    const request = new Request(`http://localhost${IMPORT_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/zip', 'content-length': String(600 * 1024 * 1024) },
      body: buildZip([{ name: 'a.txt', data: 'x' }]),
    })
    const response = await route.fetch(request)
    assert.equal(response.status, 413)
    const payload = await response.json()
    assert.equal(payload.code, 'too-large')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('route exposes the streaming body mode', () => {
  const route = createImportRoute({ ctx: {}, paths: resolvePaths({ DSH_HOME: '/tmp/x' }, {}) })
  assert.equal(route.path, IMPORT_PATH)
  assert.equal(route.requestBody, 'streaming')
  assert.deepEqual(route.methods, ['POST'])
})

test('refuses when storage still has the session', async () => {
  const home = await mkdtemp(join(tmpdir(), 'dshpa-import-'))
  try {
    const paths = resolvePaths({ DSH_HOME: home }, {})
    const ctx = services([])
    ctx.sessionPersistence = { stat: async () => ({ header: { id: 'x' } }) }
    const route = createImportRoute({ ctx, paths })
    const zip = buildZip([{ name: 'session.v4.jsonl', data: sessionLog() }])
    const response = await route.fetch(upload(zip))
    const payload = await response.json()
    assert.equal(response.status, 409)
    assert.equal(payload.code, 'already-exists')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('proceeds when storage reports no such session', async () => {
  const home = await mkdtemp(join(tmpdir(), 'dshpa-import-'))
  try {
    const paths = resolvePaths({ DSH_HOME: home }, {})
    const calls = []
    const ctx = services(calls)
    ctx.sessionPersistence = { stat: async (id) => { calls.push(['stat', id]); return undefined } }
    const route = createImportRoute({ ctx, paths })
    const zip = buildZip([{ name: 'session.v4.jsonl', data: sessionLog() }])
    const response = await route.fetch(upload(zip))
    const payload = await response.json()
    assert.equal(response.status, 200)
    assert.equal(payload.ok, true)
    assert.deepEqual(calls[0], ['stat', 'session-11111111-2222-3333-4444-555555555555'])
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('closes an abandoned handle when the handover fails', async () => {
  const home = await mkdtemp(join(tmpdir(), 'dshpa-import-'))
  try {
    const paths = resolvePaths({ DSH_HOME: home }, {})
    const calls = []
    const ctx = services(calls)
    ctx.sessionData = {
      create: async (header) => {
        calls.push(['create', header.id])
        return { close: async () => calls.push(['close-data']) }
      },
    }
    ctx.agents = {
      createFromData: async () => {
        throw new Error('agent factory refused')
      },
    }
    const route = createImportRoute({ ctx, paths })
    const zip = buildZip([{ name: 'session.v4.jsonl', data: sessionLog() }])
    const response = await route.fetch(upload(zip))
    const payload = await response.json()
    assert.equal(payload.ok, false)
    assert.equal(payload.code, 'create-failed')
    const closeIndex = calls.findIndex((call) => call[0] === 'close-data')
    assert.notEqual(closeIndex, -1, 'the abandoned data handle must be closed')
    assert.equal(calls.some((call) => call[0] === 'attach'), false)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})
