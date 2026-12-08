import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readWorkspaceState } from '../lib/store.js'

async function withStore(content, run) {
  const root = await mkdtemp(join(tmpdir(), 'dshpa-store-'))
  const file = join(root, 'workspace.json')
  try {
    if (content !== undefined) await writeFile(file, content)
    return await run(file)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('reads archived and pinned ids in durable order', async () => {
  await withStore(JSON.stringify({
    global: { archivedSessionIds: ['session-a', 'session-b'], pinnedSessionIds: ['session-c'] },
    tables: {},
  }), async (file) => {
    const state = await readWorkspaceState(file)
    assert.deepEqual(state.archived, ['session-a', 'session-b'])
    assert.deepEqual(state.pinned, ['session-c'])
    assert.equal(state.missing, false)
  })
})

test('drops duplicates and non-string entries', async () => {
  await withStore(JSON.stringify({
    global: { archivedSessionIds: ['session-a', 'session-a', 42, '', null, 'session-b'] },
  }), async (file) => {
    const state = await readWorkspaceState(file)
    assert.deepEqual(state.archived, ['session-a', 'session-b'])
  })
})

test('a missing store is empty, not an error', async () => {
  await withStore(undefined, async (file) => {
    const state = await readWorkspaceState(file)
    assert.deepEqual(state.archived, [])
    assert.deepEqual(state.pinned, [])
    assert.equal(state.missing, true)
  })
})

test('a store without a global section is empty', async () => {
  await withStore(JSON.stringify({ tables: {} }), async (file) => {
    const state = await readWorkspaceState(file)
    assert.deepEqual(state.archived, [])
  })
})

test('a corrupt store fails instead of pretending nothing is archived', async () => {
  await withStore('{not json', async (file) => {
    await assert.rejects(() => readWorkspaceState(file), /not valid JSON/)
  })
})
