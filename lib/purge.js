/**
 * The deletion algorithm, with every side effect injected.
 *
 * Order matters. The session log is the only source of truth, so it is
 * removed first; pointers are cleared afterwards. If clearing a pointer
 * fails, the id remains as a dangling reference that the next preview reports
 * as an orphan, which is recoverable. The opposite order would leave an
 * unreferenced log that nothing surfaces again.
 *
 * @module dsh-purge-archived/lib/purge
 */

/** Skip reasons returned to the Client. */
export const SKIP = Object.freeze({
  RUNNING: 'running',
  OPEN: 'open',
  CURRENT: 'current-session',
  NOT_ARCHIVED: 'not-archived',
  NOT_FOUND: 'not-found',
  FS_ERROR: 'fs-error',
})

/**
 * Delete the requested archived sessions and sweep dangling archive ids.
 *
 * @param deps - Injected collaborators.
 * @param deps.ids - Requested session ids; duplicates collapse.
 * @param deps.archived - Authoritative archived ids from the workspace store.
 * @param deps.lifecycle - Reports `{ open, running }` for one session.
 *   `open` means an Agent is still retained in memory; `running` means that
 *   Agent is inside a turn. Presence alone is not a reason to refuse.
 * @param deps.force - Allows deleting an open but idle session; never a
 *   running one.
 * @param deps.settle - Parks the Agent of an open session before deletion.
 * @param deps.currentSessionId - Session that asked for the deletion.
 * @param deps.sessionDirs - Map of session id to log directory.
 * @param deps.maxPerRun - Upper bound on requested ids processed per call.
 * @param deps.sizeOf - Measures a directory in bytes.
 * @param deps.detach - Removes the id from every workspace membership.
 * @param deps.unarchive - Drops the id from the durable archive set.
 * @param deps.unpin - Drops the id from the durable pin set.
 * @param deps.removeSessionDir - Recursively removes one log directory.
 * @param deps.removeCache - Drops projection-cache entries for one id.
 * @param deps.backup - One-shot backup of the workspace store.
 * @returns Report with removed ids, skipped ids and reasons, freed bytes.
 */
export async function purgeTargets(deps) {
  const {
    ids = [],
    archived = [],
    lifecycle = () => ({ open: false, running: false }),
    force = false,
    settle = async () => {},
    currentSessionId,
    sessionDirs = new Map(),
    maxPerRun = 200,
    sizeOf = async () => 0,
    detach = async () => {},
    unarchive = async () => {},
    unpin = async () => {},
    removeSessionDir = async () => {},
    removeCache = async () => {},
    backup,
  } = deps

  const archivedSet = archived instanceof Set ? archived : new Set(archived)
  const report = { removed: [], skipped: [], freedBytes: 0, removedOrphans: 0, warnings: [] }
  const seen = new Set()
  let backedUp = false

  const ensureBackup = async () => {
    if (backedUp) return
    backedUp = true
    if (typeof backup !== 'function') return
    try {
      await backup()
    } catch (error) {
      report.warnings.push(`workspace backup failed: ${message(error)}`)
    }
  }

  const skip = (id, reason, detail) => {
    report.skipped.push(detail === undefined ? { id, reason } : { id, reason, detail })
  }

  /** Clears every pointer that names an id whose log is already gone. */
  const clearPointers = async (id) => {
    let ok = true
    for (const [label, operation] of [['membership', detach], ['archive', unarchive], ['pin', unpin]]) {
      try {
        await operation(id)
      } catch (error) {
        ok = false
        report.warnings.push(`${label} cleanup failed for ${id}: ${message(error)}`)
      }
    }
    return ok
  }

  const queue = []
  for (const candidate of ids) {
    const id = typeof candidate === 'string' ? candidate : String(candidate)
    if (id.length === 0 || seen.has(id)) continue
    seen.add(id)
    queue.push(id)
  }
  if (queue.length > maxPerRun) {
    report.warnings.push(`only ${maxPerRun} of ${queue.length} requested sessions were processed`)
  }

  for (const id of queue.slice(0, maxPerRun)) {
    if (currentSessionId !== undefined && id === currentSessionId) {
      skip(id, SKIP.CURRENT)
      continue
    }
    if (!archivedSet.has(id)) {
      skip(id, sessionDirs.has(id) ? SKIP.NOT_ARCHIVED : SKIP.NOT_FOUND)
      continue
    }
    let state = { open: false, running: false }
    try {
      state = normalizeLifecycle(lifecycle(id))
    } catch {
      /* an unreadable Agent state is treated as running: refuse, do not guess */
      state = { open: true, running: true }
    }
    if (state.running) {
      skip(id, SKIP.RUNNING)
      continue
    }
    if (state.open && force !== true) {
      skip(id, SKIP.OPEN)
      continue
    }

    const dir = sessionDirs.get(id)
    if (dir === undefined) {
      if (await clearPointers(id)) report.removedOrphans += 1
      continue
    }

    let bytes = 0
    try {
      bytes = await sizeOf(dir)
    } catch {
      bytes = 0
    }

    await ensureBackup()
    if (state.open) {
      try {
        await settle(id)
      } catch (error) {
        report.warnings.push(`agent settle failed for ${id}: ${message(error)}`)
      }
    }
    try {
      await removeSessionDir(dir)
    } catch (error) {
      skip(id, SKIP.FS_ERROR, message(error))
      continue
    }

    await clearPointers(id)
    try {
      await removeCache(id)
    } catch (error) {
      report.warnings.push(`cache cleanup failed for ${id}: ${message(error)}`)
    }

    report.removed.push(id)
    report.freedBytes += bytes
  }

  for (const id of archivedSet) {
    if (seen.has(id) || sessionDirs.has(id)) continue
    try {
      if (normalizeLifecycle(lifecycle(id)).running) continue
    } catch {
      continue
    }
    if (await clearPointers(id)) report.removedOrphans += 1
  }

  return report
}

/**
 * Coerce a lifecycle answer into the two known booleans.
 * @param value - Whatever the injected probe returned.
 * @returns A safe `{ open, running }` pair.
 */
function normalizeLifecycle(value) {
  if (value === true) return { open: true, running: true }
  if (value === false || value === undefined || value === null) return { open: false, running: false }
  return { open: value.open === true, running: value.running === true }
}

/**
 * @param error - Thrown value.
 * @returns A short readable message for the report.
 */
export function message(error) {
  const text = error instanceof Error ? error.message : String(error)
  return text.length > 200 ? `${text.slice(0, 197)}...` : text
}
