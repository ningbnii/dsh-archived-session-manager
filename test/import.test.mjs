import test from 'node:test'
import assert from 'node:assert/strict'
import { importArchive, ImportError } from '../lib/import.js'
import { buildZip, sessionLog } from './zip-fixture.mjs'

/** Dependencies recording every call the import makes. */
function deps(overrides = {}) {
  const calls = []
  const base = {
    sessionExists: async () => false,
    pickWorkspace: () => ({ id: 'workspace-1', path: '/home/someone/project' }),
    clearArchiveMarker: async (id) => calls.push(['clear', id]),
    createSession: async (header, events) => calls.push(['create', header, events.length]),
    attachSession: async (id, workspace) => calls.push(['attach', id, workspace.id]),
    rollback: async (id) => calls.push(['rollback', id]),
    saveImage: async (input) => ({ attachmentId: 'attachment-id', mediaType: input.mediaType }),
  }
  return { calls, deps: { ...base, ...overrides } }
}

test('imports a package and reports what it wrote', async () => {
  const { calls, deps: d } = deps({
    saveImage: async (input) => {
      calls.push(['saveImage', input.mediaType, input.data.length])
      return { attachmentId: 'abc123' }
    },
  })
  const zip = buildZip([
    { name: 'session.v4.jsonl', data: sessionLog({ attachmentIds: ['abc123'] }), method: 8 },
    { name: 'media/abc123.png', data: 'PNG' },
  ])
  const result = await importArchive({ buffer: zip, deps: d })

  assert.equal(result.id, 'session-11111111-2222-3333-4444-555555555555')
  assert.equal(result.workspaceId, 'workspace-1')
  assert.equal(result.cwd, '/home/someone/project')
  assert.equal(result.events, 2)
  assert.deepEqual(result.attachments, { saved: 1, skipped: 0 })
  assert.deepEqual(calls[0], ['clear', 'session-11111111-2222-3333-4444-555555555555'])
  assert.equal(calls[1][0], 'create')
  assert.equal(calls[2][0], 'attach')
})

test('rewrites cwd to the target workspace', async () => {
  const { calls, deps: d } = deps({
    pickWorkspace: () => ({ id: 'w2', path: '/srv/work' }),
  })
  const zip = buildZip([{ name: 'session.v4.jsonl', data: sessionLog() }])
  await importArchive({ buffer: zip, deps: d })
  const create = calls.find((call) => call[0] === 'create')
  assert.equal(create[1].cwd, '/srv/work')
})

test('refuses an id that already exists', async () => {
  const { calls, deps: d } = deps({ sessionExists: async () => true })
  const zip = buildZip([{ name: 'session.v4.jsonl', data: sessionLog() }])
  await assert.rejects(importArchive({ buffer: zip, deps: d }), (error) => error.code === 'already-exists')
  assert.deepEqual(calls, [])
})

test('refuses a forked package', async () => {
  const { deps: d } = deps()
  const zip = buildZip([{ name: 'session.v4.jsonl', data: sessionLog({ isSeeded: true }) }])
  await assert.rejects(importArchive({ buffer: zip, deps: d }), (error) => error.code === 'forked-unsupported')
})

test('refuses a damaged event line and says which one', async () => {
  const { calls, deps: d } = deps()
  const lines = sessionLog().split('\n')
  lines[2] = '{not json'
  const zip = buildZip([{ name: 'session.v4.jsonl', data: lines.join('\n') }])
  await assert.rejects(importArchive({ buffer: zip, deps: d }), (error) => {
    assert.equal(error.code, 'corrupt-log')
    assert.match(error.message, /line 3/)
    return true
  })
  assert.deepEqual(calls, [])
})

test('refuses an archive without a root log', async () => {
  const { deps: d } = deps()
  const zip = buildZip([{ name: 'media/x.png', data: 'PNG' }])
  await assert.rejects(importArchive({ buffer: zip, deps: d }), (error) => error.code === 'missing-log')
})

test('maps a version refusal from the session service', async () => {
  const { calls, deps: d } = deps({
    createSession: async () => {
      throw new Error('unsupported session format version 3')
    },
  })
  const zip = buildZip([{ name: 'session.v4.jsonl', data: sessionLog() }])
  await assert.rejects(importArchive({ buffer: zip, deps: d }), (error) => error.code === 'format-mismatch')
  assert.equal(calls.some((call) => call[0] === 'rollback'), false)
})

test('rolls the session back when the handover fails', async () => {
  const { calls, deps: d } = deps({
    attachSession: async () => {
      throw new Error('attach failed')
    },
  })
  const zip = buildZip([{ name: 'session.v4.jsonl', data: sessionLog() }])
  await assert.rejects(importArchive({ buffer: zip, deps: d }), (error) => error.code === 'create-failed')
  const rollback = calls.find((call) => call[0] === 'rollback')
  assert.equal(rollback[1], 'session-11111111-2222-3333-4444-555555555555')
})

test('skips media the root log never references and warns on a mismatch', async () => {
  let saved = 0
  const { deps: d } = deps({
    saveImage: async () => {
      saved += 1
      return { attachmentId: 'different-id' }
    },
  })
  const zip = buildZip([
    { name: 'session.v4.jsonl', data: sessionLog({ attachmentIds: ['referenced'] }) },
    { name: 'media/referenced.png', data: 'PNG' },
    { name: 'media/orphan.png', data: 'PNG' },
  ])
  const result = await importArchive({ buffer: zip, deps: d })
  assert.deepEqual(result.attachments, { saved: 0, skipped: 2 })
  assert.equal(saved, 1)
  assert.equal(result.warnings.some((warning) => warning.reason === 'id-mismatch'), true)
})

test('reports subagents it did not import', async () => {
  const { deps: d } = deps()
  const zip = buildZip([
    { name: 'session.v4.jsonl', data: sessionLog() },
    { name: 'subagents/child-1/session.v4.jsonl', data: sessionLog({ id: 'session-child-1' }) },
    { name: 'subagents/child-2/session.v4.jsonl', data: sessionLog({ id: 'session-child-2' }) },
  ])
  const result = await importArchive({ buffer: zip, deps: d })
  assert.deepEqual(result.subagents, { found: 2, imported: 0 })
  assert.equal(result.warnings.some((warning) => warning.reason === 'subagents-skipped'), true)
})

test('refuses when no workspace can take the session', async () => {
  const { deps: d } = deps({ pickWorkspace: () => undefined })
  const zip = buildZip([{ name: 'session.v4.jsonl', data: sessionLog() }])
  await assert.rejects(importArchive({ buffer: zip, deps: d }), (error) => error.code === 'no-workspace')
})

test('ImportError keeps its code', () => {
  const error = new ImportError('x', 'y')
  assert.equal(error.code, 'x')
  assert.equal(error.name, 'ImportError')
})

test('drops machine-specific header fields', async () => {
  const { calls, deps: d } = deps()
  const zip = buildZip([{
    name: 'session.v4.jsonl',
    data: sessionLog({ agentPreset: 'old-preset', delegationDepth: 2, parentSession: 'session-parent' }),
  }])
  await importArchive({ buffer: zip, deps: d })
  const header = calls.find((call) => call[0] === 'create')[1]
  assert.deepEqual(Object.keys(header).sort(), ['createdAt', 'cwd', 'id', 'isSeeded', 'version'])
})
