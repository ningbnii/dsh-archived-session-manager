import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRoute, ROUTE_PATH } from '../lib/route.js'
import { resolvePaths } from '../lib/paths.js'

/** Builds a throwaway DSH home and a route wired to fake Host services. */
async function fixture({ agent } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'dshpa-route-'))
  const sessionDir = join(home, 'sessions', '--home-a--', 'session-a')
  await mkdir(sessionDir, { recursive: true })
  await writeFile(join(sessionDir, 'session.v4.jsonl.zstd'), Buffer.alloc(100))
  await mkdir(join(home, 'storages', 'session_projcache', 'sessions'), { recursive: true })
  await writeFile(join(home, 'storages', 'session_projcache', 'sessions', 'session-a.json'), '{}')
  await writeFile(join(home, 'storages', 'session_projcache.json'), JSON.stringify({
    unit: { name: 'session_projcache', version: 3 },
    global: null,
    tables: { sessions: { 'session-a': { rows: {} } } },
  }))
  const workspaceFile = join(home, 'storages', 'workspace.json')
  await writeFile(workspaceFile, JSON.stringify({
    global: { archivedSessionIds: ['session-a'], pinnedSessionIds: [] },
    tables: { workspaces: { 'workspace-1': { path: '/home/a', title: 'a', sessionIds: ['session-a'] } } },
  }))
  await mkdir(join(home, 'attachments', 'v1', 'objects', 'ab'), { recursive: true })
  await writeFile(join(home, 'attachments', 'v1', 'objects', 'ab', 'shared-blob'), 'attachment-bytes')

  const paths = resolvePaths({ DSH_HOME: home }, {})
  const calls = []
  const workspace = {
    id: 'workspace-1',
    sessionIds: ['session-a'],
    detachSession: async (id) => {
      calls.push(['detach', id])
      workspace.sessionIds = workspace.sessionIds.filter((sessionId) => sessionId !== id)
    },
  }
  const ctx = {
    workspaceRegistry: {
      list: () => [workspace],
      unarchiveSession: async (id) => calls.push(['unarchive', id]),
      unpinSession: async (id) => calls.push(['unpin', id]),
    },
    agents: { get: () => agent },
  }
  const route = createRoute({ ctx, paths, config: {} })
  return { home, paths, route, calls, workspace, workspaceFile, sessionDir }
}

/** Calls the route the way the browser would. */
async function invoke(route, body) {
  const response = await route.fetch(new Request(`http://127.0.0.1${ROUTE_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
  return { status: response.status, payload: await response.json() }
}

test('the route exposes the documented contract', async () => {
  const { route, home } = await fixture()
  try {
    assert.equal(route.path, ROUTE_PATH)
    assert.deepEqual(route.methods, ['POST'])
    assert.equal(route.requestBody, 'buffered')
    assert.equal(typeof route.fetch, 'function')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('preview lists archived sessions with sizes and orphans', async () => {
  const { route, home, workspaceFile } = await fixture()
  try {
    const before = await readFile(workspaceFile, 'utf8')
    const { status, payload } = await invoke(route, { action: 'preview' })
    assert.equal(status, 200)
    assert.equal(payload.ok, true)
    assert.equal(payload.preview.archived.length, 1)
    assert.equal(payload.preview.archived[0].id, 'session-a')
    assert.equal(payload.preview.archived[0].sizeBytes, 100)
    assert.equal(payload.preview.archived[0].running, false)
    assert.equal(payload.preview.archived[0].open, false)
    assert.deepEqual(payload.preview.orphans, [])
    assert.equal(payload.preview.totalBytes, 100)
    assert.equal(await readFile(workspaceFile, 'utf8'), before)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('preview reports dangling archived ids as orphans', async () => {
  const { route, home, workspaceFile } = await fixture()
  try {
    await writeFile(workspaceFile, JSON.stringify({
      global: { archivedSessionIds: ['session-a', 'session-gone'] },
      tables: { workspaces: {} },
    }))
    const { payload } = await invoke(route, { action: 'preview' })
    assert.deepEqual(payload.preview.orphans, ['session-gone'])
    assert.equal(payload.preview.archived.length, 1)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('purge removes the log, the pointers and the cache', async () => {
  const { route, home, paths, calls, workspace } = await fixture()
  try {
    const { status, payload } = await invoke(route, { action: 'purge', ids: ['session-a'] })
    assert.equal(status, 200)
    assert.equal(payload.ok, true)
    assert.deepEqual(payload.report.removed, ['session-a'])
    assert.equal(payload.report.freedBytes, 100)

    await assert.rejects(() => stat(join(home, 'sessions', '--home-a--', 'session-a')), /ENOENT/)
    await assert.rejects(() => stat(join(home, 'storages', 'session_projcache', 'sessions', 'session-a.json')), /ENOENT/)

    const cache = JSON.parse(await readFile(paths.projcacheGlobal, 'utf8'))
    assert.equal('session-a' in cache.tables.sessions, false)

    assert.deepEqual(workspace.sessionIds, [])
    assert.deepEqual(calls, [['detach', 'session-a'], ['unarchive', 'session-a'], ['unpin', 'session-a']])

    const backup = JSON.parse(await readFile(`${paths.workspaceStore}.bak-purge-${await backupStamp(paths)}`, 'utf8'))
    assert.deepEqual(backup.global.archivedSessionIds, ['session-a'])
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('purging every archived session needs no ids', async () => {
  const { route, home } = await fixture()
  try {
    const { payload } = await invoke(route, { action: 'purge' })
    assert.deepEqual(payload.report.removed, ['session-a'])
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('a running session is refused by the Host', async () => {
  const { route, home, sessionDir } = await fixture({ agent: { status: 'running' } })
  try {
    const { payload } = await invoke(route, { action: 'purge', ids: ['session-a'] })
    assert.deepEqual(payload.report.removed, [])
    assert.equal(payload.report.skipped[0].reason, 'running')
    assert.equal((await stat(sessionDir)).isDirectory(), true)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('an open idle session is listed as open and deletes without extra flags', async () => {
  const cancelled = []
  const { route, home, sessionDir } = await fixture({
    agent: { status: 'idle', cancel: (cause) => cancelled.push(cause) },
  })
  try {
    const preview = await invoke(route, { action: 'preview' })
    assert.equal(preview.payload.preview.archived[0].open, true)
    assert.equal(preview.payload.preview.archived[0].running, false)

    const { payload } = await invoke(route, { action: 'purge', ids: ['session-a'] })
    assert.deepEqual(payload.report.removed, ['session-a'])
    assert.deepEqual(cancelled, [{ kind: 'disposed' }])
    await assert.rejects(() => stat(sessionDir), /ENOENT/)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('the agent is parked while the log still exists', async () => {
  const cancelled = []
  const agent = { status: 'idle' }
  const { route, home, sessionDir } = await fixture({ agent })
  const observedAtCancel = []
  agent.cancel = (cause) => {
    cancelled.push(cause)
    observedAtCancel.push(existsSync(sessionDir))
  }
  try {
    const { payload } = await invoke(route, { action: 'purge', ids: ['session-a'] })
    assert.deepEqual(payload.report.removed, ['session-a'])
    assert.deepEqual(cancelled, [{ kind: 'disposed' }])
    assert.deepEqual(observedAtCancel, [true])
    await assert.rejects(() => stat(sessionDir), /ENOENT/)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('a running session is refused even when a force field is sent', async () => {
  const cancelled = []
  const { route, home, sessionDir } = await fixture({
    agent: { status: 'running', cancel: (cause) => cancelled.push(cause) },
  })
  try {
    const { payload } = await invoke(route, { action: 'purge', ids: ['session-a'], force: true })
    assert.deepEqual(payload.report.removed, [])
    assert.equal(payload.report.skipped[0].reason, 'running')
    assert.deepEqual(cancelled, [])
    assert.equal((await stat(sessionDir)).isDirectory(), true)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('a corrupt workspace store surfaces as a 500 with a message', async () => {
  const { route, home, workspaceFile } = await fixture()
  try {
    await writeFile(workspaceFile, '{broken')
    const { status, payload } = await invoke(route, { action: 'preview' })
    assert.equal(status, 500)
    assert.equal(payload.ok, false)
    assert.match(payload.error, /not valid JSON/)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('attachments survive a purge untouched', async () => {
  const { route, home } = await fixture()
  try {
    const shared = join(home, 'attachments', 'v1', 'objects', 'ab', 'shared-blob')
    const before = await readFile(shared, 'utf8')
    const { payload } = await invoke(route, { action: 'purge', ids: ['session-a'] })
    assert.deepEqual(payload.report.removed, ['session-a'])
    assert.equal(await readFile(shared, 'utf8'), before)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

/** Finds the backup file created by the purge. */
async function backupStamp(paths) {
  const { readdir } = await import('node:fs/promises')
  const prefix = `${paths.workspaceStore}.bak-purge-`
  const entries = await readdir(paths.storages)
  const match = entries.find((name) => name.startsWith('workspace.json.bak-purge-'))
  assert.ok(match, `no backup matching ${prefix}*`)
  return match.slice('workspace.json.bak-purge-'.length)
}
