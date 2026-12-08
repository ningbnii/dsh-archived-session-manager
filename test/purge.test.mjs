import test from 'node:test'
import assert from 'node:assert/strict'
import { purgeTargets, SKIP } from '../lib/purge.js'

/**
 * Builds purge dependencies that record their calls in order.
 * @param overrides - Replaces individual dependency fields.
 */
function harness(overrides = {}) {
  const calls = []
  const deps = {
    ids: ['session-a'],
    archived: ['session-a'],
    lifecycle: () => ({ open: false, running: false }),
    sessionDirs: new Map([['session-a', '/logs/--home--/session-a']]),
    sizeOf: async () => 2048,
    settle: async (id) => calls.push(['settle', id]),
    detach: async (id) => calls.push(['detach', id]),
    unarchive: async (id) => calls.push(['unarchive', id]),
    unpin: async (id) => calls.push(['unpin', id]),
    removeSessionDir: async (dir) => calls.push(['remove', dir]),
    removeCache: async (id) => calls.push(['cache', id]),
    backup: async () => calls.push(['backup']),
    ...overrides,
  }
  return { deps, calls }
}

test('removes the log before clearing pointers', async () => {
  const { deps, calls } = harness()
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, ['session-a'])
  assert.equal(report.freedBytes, 2048)
  assert.equal(report.skipped.length, 0)
  assert.deepEqual(calls, [
    ['backup'],
    ['remove', '/logs/--home--/session-a'],
    ['detach', 'session-a'],
    ['unarchive', 'session-a'],
    ['unpin', 'session-a'],
    ['cache', 'session-a'],
  ])
})

test('a running session is skipped and nothing is deleted', async () => {
  const { deps, calls } = harness({ lifecycle: () => ({ open: true, running: true }) })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, [])
  assert.equal(report.skipped[0].reason, SKIP.RUNNING)
  assert.deepEqual(calls, [])
})

test('an open but idle session is refused without force', async () => {
  const { deps, calls } = harness({ lifecycle: () => ({ open: true, running: false }) })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, [])
  assert.equal(report.skipped[0].reason, SKIP.OPEN)
  assert.deepEqual(calls, [])
})

test('force deletes an open idle session after settling its agent', async () => {
  const { deps, calls } = harness({
    lifecycle: () => ({ open: true, running: false }),
    force: true,
  })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, ['session-a'])
  assert.deepEqual(calls.slice(0, 3), [
    ['backup'],
    ['settle', 'session-a'],
    ['remove', '/logs/--home--/session-a'],
  ])
})

test('force never bypasses a running session', async () => {
  const { deps, calls } = harness({
    lifecycle: () => ({ open: true, running: true }),
    force: true,
  })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, [])
  assert.equal(report.skipped[0].reason, SKIP.RUNNING)
  assert.deepEqual(calls, [])
})

test('an unreadable lifecycle refuses the session instead of guessing', async () => {
  const { deps } = harness({ lifecycle: () => { throw new Error('boom') } })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, [])
  assert.equal(report.skipped[0].reason, SKIP.RUNNING)
})

test('an unarchived session is rejected', async () => {
  const { deps, calls } = harness({ archived: [] })
  const report = await purgeTargets(deps)
  assert.equal(report.skipped[0].reason, SKIP.NOT_ARCHIVED)
  assert.deepEqual(calls, [])
})

test('a missing session that is not archived reports not-found', async () => {
  const { deps } = harness({ archived: [], sessionDirs: new Map() })
  const report = await purgeTargets(deps)
  assert.equal(report.skipped[0].reason, SKIP.NOT_FOUND)
})

test('the requesting session is always skipped', async () => {
  const { deps, calls } = harness({ currentSessionId: 'session-a' })
  const report = await purgeTargets(deps)
  assert.equal(report.skipped[0].reason, SKIP.CURRENT)
  assert.deepEqual(calls, [])
})

test('a filesystem failure keeps pointers untouched', async () => {
  const { deps, calls } = harness({ removeSessionDir: async () => { throw new Error('EBUSY') } })
  const report = await purgeTargets(deps)
  assert.equal(report.skipped[0].reason, SKIP.FS_ERROR)
  assert.equal(report.skipped[0].detail, 'EBUSY')
  assert.deepEqual(report.removed, [])
  assert.deepEqual(calls, [['backup']])
})

test('the workspace backup runs once for a batch', async () => {
  const { deps, calls } = harness({
    ids: ['session-a', 'session-b'],
    archived: ['session-a', 'session-b'],
    sessionDirs: new Map([
      ['session-a', '/logs/a'],
      ['session-b', '/logs/b'],
    ]),
  })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, ['session-a', 'session-b'])
  assert.equal(calls.filter(([name]) => name === 'backup').length, 1)
})

test('a duplicate id is processed once', async () => {
  const { deps } = harness({ ids: ['session-a', 'session-a'] })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, ['session-a'])
})

test('a second run is idempotent', async () => {
  const { deps } = harness()
  await purgeTargets(deps)
  const second = await purgeTargets(harness({ archived: [] }).deps)
  assert.deepEqual(second.removed, [])
  assert.equal(second.skipped[0].reason, SKIP.NOT_ARCHIVED)
})

test('dangling archived ids are swept without a log', async () => {
  const calls = []
  const report = await purgeTargets({
    ids: [],
    archived: ['session-gone'],
    sessionDirs: new Map(),
    detach: async (id) => calls.push(['detach', id]),
    unarchive: async (id) => calls.push(['unarchive', id]),
    unpin: async (id) => calls.push(['unpin', id]),
    backup: async () => calls.push(['backup']),
  })
  assert.equal(report.removedOrphans, 1)
  assert.deepEqual(report.removed, [])
  assert.deepEqual(calls, [['detach', 'session-gone'], ['unarchive', 'session-gone'], ['unpin', 'session-gone']])
})

test('an archived id without a log in the request is swept as an orphan', async () => {
  const calls = []
  const report = await purgeTargets({
    ids: ['session-gone'],
    archived: ['session-gone'],
    sessionDirs: new Map(),
    detach: async (id) => calls.push(['detach', id]),
    unarchive: async (id) => calls.push(['unarchive', id]),
    unpin: async (id) => calls.push(['unpin', id]),
  })
  assert.equal(report.removedOrphans, 1)
  assert.equal(report.skipped.length, 0)
})

test('a pointer failure is recorded as a warning and the log stays deleted', async () => {
  const { deps } = harness({ detach: async () => { throw new Error('store busy') } })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, ['session-a'])
  assert.equal(report.warnings.length > 0, true)
  assert.match(report.warnings[0], /membership cleanup failed/)
})

test('a cache failure is a warning, not a skipped session', async () => {
  const { deps } = harness({ removeCache: async () => { throw new Error('EACCES') } })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, ['session-a'])
  assert.match(report.warnings[0], /cache cleanup failed/)
})

test('maxPerRun truncates the request and warns', async () => {
  const { deps } = harness({
    ids: ['session-a', 'session-b'],
    archived: ['session-a', 'session-b'],
    sessionDirs: new Map([['session-a', '/a'], ['session-b', '/b']]),
    maxPerRun: 1,
  })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, ['session-a'])
  assert.match(report.warnings.at(-1), /only 1 of 2/)
})

test('a backup failure does not stop the deletion', async () => {
  const { deps } = harness({ backup: async () => { throw new Error('EROFS') } })
  const report = await purgeTargets(deps)
  assert.deepEqual(report.removed, ['session-a'])
  assert.match(report.warnings[0], /workspace backup failed/)
})
