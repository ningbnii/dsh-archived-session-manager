/**
 * The single authenticated Host route the Web panel talks to.
 *
 * `connection.fetch.register` wraps the handler in the browser-session and
 * same-origin fence, so a request is only served to an admitted DSH page.
 * The route speaks JSON and never returns a stack trace.
 *
 * @module dsh-purge-archived/lib/route
 */

import { createWriteStream } from 'node:fs'
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { directorySize, directoryStats, scanSessionDirs } from './scan.js'
import { readWorkspaceState } from './store.js'
import { ImportError, importArchive } from './import.js'
import { message, purgeTargets } from './purge.js'

/** Route path shared with the Client half. */
export const ROUTE_PATH = '/api/purge-archived'

/** Separate streaming route: an archive upload must not block the JSON actions. */
export const IMPORT_PATH = '/api/purge-archived/import'

/** Largest accepted upload; the body streams to a temp file, never memory. */
const MAX_UPLOAD_BYTES = 512 * 1024 * 1024

/** HTTP status per import failure code. */
const IMPORT_STATUS = {
  busy: 409,
  'not-a-zip': 400,
  'unsafe-entry': 400,
  'missing-log': 400,
  'ambiguous-log': 400,
  'corrupt-log': 400,
  'duplicate-entry': 400,
  'too-many-entries': 400,
  'zip64-unsupported': 400,
  'multi-disk-unsupported': 400,
  'encrypted-unsupported': 400,
  'method-unsupported': 400,
  'too-large': 413,
  'already-exists': 409,
  'format-mismatch': 422,
  'forked-unsupported': 422,
  'no-workspace': 422,
  'stale-handle': 409,
  'create-failed': 500,
  'import-failed': 500,
}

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
      const stats = await directoryStats(dir)
      totalBytes += stats.sizeBytes
      const agentState = lifecycle(id)
      archived.push({
        id,
        title: await readCachedTitle(paths.projcacheDir, id),
        group: basename(dirname(dir)),
        path: dir,
        sizeBytes: stats.sizeBytes,
        lastActiveAt: stats.lastActiveMs,
        open: agentState.open,
        running: agentState.running,
      })
    }
    archived.sort((left, right) => right.sizeBytes - left.sizeBytes || left.id.localeCompare(right.id))
    await fillMissingTitles(ctx, archived)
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

  /**
   * Undo path: drop archived ids from the durable archive set.
   *
   * Only the archive marker changes. The log, the projection cache and the
   * workspace membership slot stay exactly as they are, which is what makes
   * the session return to its recorded position. Ids without a log are left
   * alone: "restoring" them would only surface an unopenable sidebar row, so
   * they stay for the delete path to sweep.
   */
  async function restore(body) {
    const state = await readWorkspaceState(paths.workspaceStore)
    const dirs = await scanSessionDirs(paths.sessions)
    const archived = new Set(state.archived)
    const requested = Array.isArray(body.ids) && body.ids.length > 0 ? body.ids : state.archived
    const report = { restored: [], skipped: [] }
    const seen = new Set()
    for (const raw of requested) {
      const id = typeof raw === 'string' ? raw : String(raw)
      if (id.length === 0 || seen.has(id)) continue
      seen.add(id)
      if (!archived.has(id)) {
        report.skipped.push({ id, reason: 'not-archived' })
        continue
      }
      if (!dirs.has(id)) {
        report.skipped.push({ id, reason: 'missing' })
        continue
      }
      try {
        await registry.unarchiveSession(id)
        report.restored.push(id)
      } catch (error) {
        report.skipped.push({ id, reason: 'registry-error', detail: message(error) })
      }
    }
    if (report.restored.length > 0) {
      console.log(`[purge-archived] restored ${report.restored.length} session(s)`)
    }
    return report
  }

  /**
   * Hand one archived session's log directory to the host desktop.
   *
   * The directory is derived from the session id Host-side: a client can never
   * name an arbitrary path, which keeps the opener limited to directories this
   * plugin already manages. When the host has no desktop, the caller receives
   * the resolved path so it can fall back to copying it.
   */
  async function reveal(body) {
    const id = typeof body.id === 'string' ? body.id : ''
    const state = await readWorkspaceState(paths.workspaceStore)
    if (id.length === 0 || !state.archived.includes(id)) {
      return { opened: false, reason: 'not-archived' }
    }
    const dirs = await scanSessionDirs(paths.sessions)
    const dir = dirs.get(id)
    if (dir === undefined) return { opened: false, reason: 'missing' }
    let service
    try {
      service = typeof ctx.get === 'function' ? ctx.get('desktopFiles') : ctx.desktopFiles
    } catch {
      service = undefined
    }
    if (service === undefined || service === null || typeof service.open !== 'function') {
      return { opened: false, reason: 'unavailable', path: dir }
    }
    try {
      if (typeof service.canOpen === 'function' && !service.canOpen()) {
        return { opened: false, reason: 'unavailable', path: dir }
      }
      await service.open({ path: dir, action: 'reveal' }, AbortSignal.timeout(REVEAL_TIMEOUT_MS))
      return { opened: true, path: dir }
    } catch (error) {
      return { opened: false, reason: 'failed', path: dir, detail: message(error) }
    }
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
        if (body.action === 'unarchive') {
          return json({ ok: true, report: await restore(body) })
        }
        if (body.action === 'reveal') {
          return json({ ok: true, revealed: await reveal(body) })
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

/** How long the host may take to hand a directory to its file manager. */
const REVEAL_TIMEOUT_MS = 5000

/** Longest title kept in the payload; the panel truncates visually as well. */
const MAX_TITLE_LENGTH = 120

/**
 * Read one session's cached title projection.
 *
 * The projection is `string | null` and lives in the same projection cache the
 * plugin already cleans up. A missing or unreadable file is a cache miss, not
 * an error: the row simply has no title.
 *
 * @param cacheDir - Absolute path of `storages/session_projcache/sessions`.
 * @param id - Session id.
 * @returns The title, or null when none is cached.
 */
export async function readCachedTitle(cacheDir, id) {
  try {
    const raw = await readFile(join(cacheDir, `${id}.json`), 'utf8')
    return sanitizeTitle(JSON.parse(raw)?.record?.rows?.title?.val)
  } catch {
    return null
  }
}

/**
 * Collapse whitespace and bound the length so a title cannot break a row.
 * @param value - Raw projection value.
 * @returns A single-line title, or null when nothing usable remains.
 */
export function sanitizeTitle(value) {
  if (typeof value !== 'string') return null
  const flat = value.replace(/\s+/g, ' ').trim()
  if (flat.length === 0) return null
  return flat.length > MAX_TITLE_LENGTH ? `${flat.slice(0, MAX_TITLE_LENGTH - 1)}…` : flat
}

/**
 * Fill titles the cache could not answer for, with one controller listing.
 * Cold summaries read the same cache, so this only covers ids whose cache
 * file is gone while the session itself is still listed.
 *
 * @param ctx - Scoped context; `sessionController` is optional.
 * @param rows - Preview rows, updated in place.
 */
async function fillMissingTitles(ctx, rows) {
  const missing = rows.filter((row) => row.title === null)
  if (missing.length === 0) return
  try {
    const controller = typeof ctx.get === 'function' ? ctx.get('sessionController') : ctx.sessionController
    if (controller === undefined || controller === null || typeof controller.list !== 'function') return
    // The Remote method answers `{ items }`; accept a bare array too so a
    // different wire shape degrades to "no title" instead of a 500.
    const answer = await controller.list({}, undefined)
    const summaries = Array.isArray(answer) ? answer : Array.isArray(answer?.items) ? answer.items : []
    const byId = new Map()
    for (const summary of summaries) {
      const title = sanitizeTitle(summary?.projections?.values?.title)
      if (title !== null) byId.set(summary.sessionId, title)
    }
    for (const row of missing) {
      const title = byId.get(row.id)
      if (title !== undefined) row.title = title
    }
  } catch {
    /* Titles are optional metadata: any controller failure leaves them null. */
  }
}

/**
 * Build the streaming import route.
 *
 * A separate route keeps an archive upload off the JSON action route: the body
 * streams to a temporary file (the ZIP directory lives at the end, so the
 * reader needs random access), one import runs at a time, and the temp file is
 * removed whether the import succeeds or not.
 *
 * @param options - Host bindings.
 * @param options.ctx - Scoped context carrying the services the import needs.
 * @param options.paths - Resolved directories from `lib/paths.js`.
 * @returns `{ path, methods, requestBody, fetch }`.
 */
export function createImportRoute({ ctx, paths }) {
  let running = false
  return {
    path: IMPORT_PATH,
    methods: ['POST'],
    requestBody: 'streaming',
    async fetch(request) {
      if (running) {
        return json({ ok: false, code: 'busy', error: 'an import is already running' }, IMPORT_STATUS.busy)
      }
      const declared = Number(request.headers.get('content-length') || 0)
      if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) {
        return json(
          { ok: false, code: 'too-large', error: `the archive exceeds ${MAX_UPLOAD_BYTES} bytes` },
          IMPORT_STATUS['too-large'],
        )
      }
      if (request.body === null || request.body === undefined) {
        return json({ ok: false, code: 'not-a-zip', error: 'the request has no body' }, 400)
      }

      running = true
      const temp = join(
        paths.home,
        'cache',
        'purge-archived',
        `import-${Date.now()}-${Math.random().toString(36).slice(2)}.zip`,
      )
      try {
        await mkdir(dirname(temp), { recursive: true })
        let written = 0
        const source = Readable.fromWeb(request.body)
        source.on('data', (chunk) => {
          written += chunk.length
          if (written > MAX_UPLOAD_BYTES) {
            source.destroy(new ImportError('too-large', `the archive exceeds ${MAX_UPLOAD_BYTES} bytes`))
          }
        })
        await pipeline(source, createWriteStream(temp), { signal: request.signal })
        const buffer = await readFile(temp)
        const imported = await importArchive({ buffer, deps: importDeps(ctx, paths) })
        return json({ ok: true, imported })
      } catch (error) {
        const code = error instanceof ImportError ? error.code : 'import-failed'
        console.error(`[purge-archived] import failed (${code}): ${message(error)}`)
        const detail = error instanceof ImportError ? error.detail : undefined
        const body = { ok: false, code, error: message(error) }
        if (detail !== undefined) body.detail = detail
        return json(body, IMPORT_STATUS[code] ?? 500)
      } finally {
        running = false
        await rm(temp, { force: true }).catch(() => {})
      }
    },
  }
}

/**
 * Bind the import's dependencies to the live Host services.
 *
 * Every capability arrives through `ctx`: a profile-installed bundle cannot
 * resolve `@deepseek-ai/*` specifiers, so nothing here imports the Harness.
 *
 * @param ctx - Scoped plugin context.
 * @param paths - Resolved directories.
 * @returns the dependency object `importArchive` expects.
 */
export function importDeps(ctx, paths) {
  const get = (name) => {
    try {
      return typeof ctx.get === 'function' ? ctx.get(name) : ctx[name]
    } catch {
      return undefined
    }
  }
  const registry = ctx.workspaceRegistry ?? get('workspaceRegistry')

  /** Remove everything this plugin wrote for one id. */
  const dropSession = async (id) => {
    const dirs = await scanSessionDirs(paths.sessions)
    const dir = dirs.get(id)
    if (dir !== undefined) await rm(dir, { recursive: true, force: true })
    await rm(join(paths.projcacheDir, `${id}.json`), { force: true })
    await pruneGlobalCache(paths.projcacheGlobal, id)
  }

  return {
    async sessionExists(id) {
      // `stat` answers from storage itself and returns undefined when the
      // session is gone. The session controller's list is not authoritative
      // here: it can still answer for a session whose log was just deleted.
      const persistence = get('sessionPersistence')
      if (persistence !== undefined && persistence !== null && typeof persistence.stat === 'function') {
        try {
          const snapshot = await persistence.stat(id, {})
          return snapshot !== undefined && snapshot !== null
        } catch {
          /* fall back to the directory scan below */
        }
      }
      const dirs = await scanSessionDirs(paths.sessions)
      return dirs.has(id)
    },

    pickWorkspace(cwd) {
      const list = registry !== undefined && registry !== null && typeof registry.list === 'function' ? registry.list() : []
      if (!Array.isArray(list) || list.length === 0) return undefined
      const normalize = (value) => String(value ?? '').replace(/[/\\]+$/u, '')
      const wanted = typeof cwd === 'string' ? normalize(cwd) : undefined
      const match = wanted === undefined ? undefined : list.find((entry) => normalize(entry.path) === wanted)
      const chosen = match ?? list[0]
      if (chosen === undefined || chosen === null) return undefined
      return { id: chosen.id, path: chosen.path, entity: chosen }
    },

    async clearArchiveMarker(id) {
      const state = await readWorkspaceState(paths.workspaceStore)
      if (!state.archived.includes(id)) return
      if (registry === undefined || registry === null) throw new Error('the workspace registry is unavailable')
      await registry.unarchiveSession(id)
    },

    async createSession(header, events) {
      const sessionData = get('sessionData')
      if (sessionData === undefined || sessionData === null || typeof sessionData.create !== 'function') {
        throw new Error('the sessionData service is unavailable')
      }
      if (ctx.agents === undefined || ctx.agents === null || typeof ctx.agents.createFromData !== 'function') {
        throw new Error('the agent service cannot create sessions from data')
      }
      let data
      try {
        data = await sessionData.create(header, { seed: events })
        const handle = await ctx.agents.createFromData(data, { mode: 'create' })
        await handle.dispose()
      } catch (error) {
        // An abandoned write handle keeps the id registered as pending, so every
        // later create for it is refused until the process restarts. Close it and
        // drop the log this call wrote, otherwise one failed import poisons the id.
        if (data !== undefined && data !== null && typeof data.close === 'function') {
          await data.close().catch(() => {})
        }
        await dropSession(header.id).catch(() => {})
        throw error
      }
    },

    async attachSession(id, workspace) {
      const entity = workspace.entity
      if (entity === undefined || entity === null || typeof entity.attachSession !== 'function') {
        throw new Error('the target workspace cannot attach sessions')
      }
      await entity.attachSession(id)
    },

    async rollback(id) {
      await dropSession(id)
    },

    async saveImage({ data, mediaType }) {
      const attachments = get('attachments')
      if (attachments === undefined || attachments === null || typeof attachments.saveImages !== 'function') {
        throw new Error('the attachment store is unavailable')
      }
      const refs = await attachments.saveImages([{ data, mediaType }])
      return Array.isArray(refs) ? refs[0] : undefined
    },
  }
}
