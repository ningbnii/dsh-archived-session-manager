import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { directorySize, scanSessionDirs } from '../lib/scan.js'

test('scan finds session directories across working-directory groups', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dshpa-scan-'))
  try {
    await mkdir(join(root, '--home-a--', 'session-1'), { recursive: true })
    await mkdir(join(root, '--home-b--', 'session-2'), { recursive: true })
    await mkdir(join(root, '--home-b--', 'not-a-session'), { recursive: true })
    await writeFile(join(root, '--home-a--', 'session-1', 'session.v4.jsonl.zstd'), 'abcd')
    const dirs = await scanSessionDirs(root)
    assert.deepEqual([...dirs.keys()].sort(), ['session-1', 'session-2'])
    assert.equal(dirs.get('session-1'), join(root, '--home-a--', 'session-1'))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a missing sessions root yields an empty map', async () => {
  const dirs = await scanSessionDirs(join(tmpdir(), 'dshpa-does-not-exist'))
  assert.equal(dirs.size, 0)
})

test('directorySize totals nested file bytes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dshpa-size-'))
  try {
    await mkdir(join(root, 'nested'), { recursive: true })
    await writeFile(join(root, 'a.bin'), Buffer.alloc(10))
    await writeFile(join(root, 'nested', 'b.bin'), Buffer.alloc(25))
    assert.equal(await directorySize(root), 35)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('directorySize returns zero for an unreadable path', async () => {
  assert.equal(await directorySize(join(tmpdir(), 'dshpa-missing-dir')), 0)
})

test('scan ignores files at the group level', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dshpa-scan2-'))
  try {
    await writeFile(join(root, 'session-file'), 'x')
    await mkdir(join(root, '--group--', 'session-live'), { recursive: true })
    const dirs = await scanSessionDirs(root)
    assert.deepEqual([...dirs.keys()], ['session-live'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
