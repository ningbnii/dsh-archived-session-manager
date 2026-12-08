/**
 * The single authenticated Host route the Web panel talks to.
 *
 * `connection.fetch.register` wraps the handler in the browser-session and
 * same-origin fence, so a request is only served to an admitted DSH page.
 * The route speaks JSON and never returns a stack trace.
 *
 * @module dsh-purge-archived/lib/route
 */

import { copyFile, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { directorySize, scanSessionDirs } from './scan.js'
import { readWorkspaceState } from './store.js'
import { message, purgeTargets } from './purge.js'

/** Route path shared with the Client half. */
export const ROUTE_PATH = '/api/purge-archived'

/**
 * Build the route object expected by `ctx.connection.fetch.register`.
 *
 * @param options - Host bindings.
 * @param options.ctx - Scoped context that owns `workspaceRegistry` and `agents`.
 * @param options.paths - Resolved directories from `lib/paths.js`.
 * @param options.config - Plugin row config (`maxPerRun`).
 * @returns `{ path, methods, requestBody, fetch }`.
 */
export function createRoute({ ctx, paths, config = {} }) {
  const maxPerRun = Number.isInteger(config.maxPerRun) && config.maxPerRun > 0 ? config.maxPerRun : 200
  const registry = ctx.workspaceRegistry
  const agents = ctx.agents

  /**
   * Agent presence and Agent activity are different facts. DSH's own archive
   * admission tests `status === 'running'`; presence alone only means the
   * session is still retained by an open view.
   */
  const lifecycle = (id) => {
    try {
      const agent = agents.get(id)
      return { open: agent !== undefined, running: agent?.status === 'running' }
    } catch {
      /* an unreadable Agent state is refused rather than guessed */
      return { open: true, running: true }
    }
  }

  /** Park an idle Agent so a stale tab cannot wake it after the log is gone. */
  const settle = (id) => {
    const agent = agents.get(id)
    if (agent !== undefined && typeof agent.cancel === 'function') agent.cancel({ kind: 'disposed' })
  }

  /** Membership lives on each workspace entity; detaching is idempotent. */
  const detach = async (id) => {
    for (const workspace of registry.list()) {
      await workspace.detachSession(id)
    }
  }

  const unarchive = (id) => registry.unarchiveSession(id)
  const unpin = (id) => registry.unpinSession(id)
  const removeSessionDir = (dir) => rm(dir, { recursive: true, force: true })
  const removeCache = async (id) => {
    await rm(join(paths.projcacheDir, `${id}.json`), { force: true })
    await pruneGlobalCache(paths.projcacheGlobal, id)
  }
  const backup = () => copyFile(paths.workspaceStore, `${paths.workspaceStore}.bak-purge-${stamp()}`)

  /** Read-only listing used by both the panel and the pre-confirmation view. */
  async function preview() {
    const state = await readWorkspaceState(paths.workspaceStore)
    const dirs = await scanSessionDirs(paths.sessions)
    const archived = []
    const orphans = []
    let totalBytes = 0
    for (const id of state.archived) {
      const dir = dirs.get(id)
      if (dir === undefined) {
        orphans.push(id)
        continue
      }
      const sizeBytes = await directorySize(dir)
      totalBytes += sizeBytes
      const state = lifecycle(id)
      archived.push({
        id,
        group: basename(dirname(dir)),
        path: dir,
        sizeBytes,
        open: state.open,
        running: state.running,
      })
    }
    archived.sort((left, right) => right.sizeBytes - left.sizeBytes || left.id.localeCompare(right.id))
    return { archived, orphans, totalBytes, pinned: state.pinned.length, storeMissing: state.missing === true }
  }

  /** Destructive path; identifiers are re-validated Host-side. */
  async function purge(body) {
    const state = await readWorkspaceState(paths.workspaceStore)
    const dirs = await scanSessionDirs(paths.sessions)
    const requested = Array.isArray(body.ids) && body.ids.length > 0 ? body.ids : state.archived
    const report = await purgeTargets({
      ids: requested,
      archived: state.archived,
      lifecycle,
      force: body.force === true,
      settle,
      currentSessionId: typeof body.currentSessionId === 'string' ? body.currentSessionId : undefined,
      sessionDirs: dirs,
      maxPerRun,
      sizeOf: directorySize,
      detach,
      unarchive,
      unpin,
      removeSessionDir,
      removeCache,
      backup,
    })
    if (report.removed.length > 0 || report.removedOrphans > 0) {
      console.log(
        `[purge-archived] removed ${report.removed.length} session(s), `
        + `${report.removedOrphans} dangling id(s), freed ${report.freedBytes} bytes`,
      )
    }
    return report
  }

  return {
    path: ROUTE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body = {}
      try {
        body = await request.json()
      } catch {
        body = {}
      }
      try {
        if (body.action === 'purge') {
          return json({ ok: true, report: await purge(body) })
        }
        return json({ ok: true, preview: await preview() })
      } catch (error) {
        return json({ ok: false, error: message(error) }, 500)
      }
    },
  }
}

/**
 * @param value - JSON-serializable response body.
 * @param status - HTTP status.
 * @returns A JSON response with caching disabled.
 */
function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/**
 * Drop one session's entry from the shared projection-cache table.
 * Best effort: the table is a cache, and a concurrent Host write may win.
 *
 * @param file - Absolute path of `session_projcache.json`.
 * @param id - Session id to remove.
 */
async function pruneGlobalCache(file, id) {
  let raw
  try {
    raw = await readFile(file, 'utf8')
  } catch {
    return
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return
  }
  const table = parsed?.tables?.sessions
  if (!table || typeof table !== 'object' || !(id in table)) return
  delete table[id]
  const temporary = `${file}.${Date.now()}.tmp`
  try {
    await writeFile(temporary, `${JSON.stringify(parsed)}\n`)
    await rename(temporary, file)
  } catch {
    await rm(temporary, { force: true }).catch(() => {})
  }
}

/** @returns A filename-safe local timestamp. */
function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
}
