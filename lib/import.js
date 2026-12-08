/**
 * Rebuild one exported session archive as a live Session.
 *
 * The Host owns Session creation, so this module never writes a log file: it
 * parses the archive, validates everything it can, then drives
 * `sessionData.create` + `agents.createFromData` + `workspace.attachSession`
 * through injected dependencies. Keeping them injected is what makes the whole
 * path unit-testable without a running Harness.
 *
 * @module dsh-purge-archived/lib/import
 */

import { openZip, ZipError } from './zip.js'

/** Event ceiling per archive; a damaged package must not become a memory bomb. */
const MAX_EVENTS = 200_000

/** Events parsed between event-loop yields. */
const YIELD_EVERY = 2000

/** Media types the attachment store accepts, keyed by file extension. */
const MEDIA_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
}

/** Canonical log basenames the exporter writes at the archive root. */
const ROOT_LOG = /^session(?:\.v[1-9][0-9]*)?\.jsonl$/u

/** A rejected import carries a stable code the route reports verbatim. */
export class ImportError extends Error {
  /**
   * @param code - machine-readable reason.
   * @param message - human-readable explanation.
   * @param detail - optional extra context for the result payload.
   */
  constructor(code, message, detail) {
    super(message)
    this.name = 'ImportError'
    this.code = code
    this.detail = detail
  }
}

const yieldNow = () => new Promise((resolve) => setImmediate(resolve))

/** @param error - arbitrary rejection. @returns its message. */
function message(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Find the archive's root log entry.
 * @param zip - opened archive.
 * @returns the root log entry name.
 * @throws {ImportError} `missing-log` or `ambiguous-log`.
 */
function rootLogName(zip) {
  const candidates = zip.entries
    .filter((entry) => !entry.name.includes('/') && ROOT_LOG.test(entry.name))
    .map((entry) => entry.name)
  if (candidates.length === 0) throw new ImportError('missing-log', 'the archive has no root session log')
  if (candidates.length > 1) throw new ImportError('ambiguous-log', `the archive has ${candidates.length} root logs`)
  return candidates[0]
}

/**
 * Parse and validate a session log: header first, then one event per line.
 * @param bytes - canonical JSONL bytes.
 * @returns the header, its events, and the decoded text for reference scans.
 * @throws {ImportError} for a malformed header, damaged events, or size ceilings.
 */
async function parseLog(bytes) {
  const text = bytes.toString('utf8')
  const lines = text.split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  if (lines.length === 0) throw new ImportError('missing-log', 'the root log is empty')

  let header
  try {
    header = JSON.parse(lines[0])
  } catch {
    throw new ImportError('corrupt-log', 'the header line is not JSON')
  }
  if (header === null || typeof header !== 'object' || Array.isArray(header)) {
    throw new ImportError('corrupt-log', 'the header line is not an object')
  }
  const id = header.id
  if (typeof id !== 'string' || !/^session-[A-Za-z0-9._-]{4,}$/u.test(id)) {
    throw new ImportError('corrupt-log', 'the header has no usable session id')
  }
  if (typeof header.createdAt !== 'number' || !Number.isFinite(header.createdAt)) {
    throw new ImportError('corrupt-log', 'the header has no usable creation time')
  }
  if (header.isSeeded === true) {
    throw new ImportError('forked-unsupported', 'forked sessions cannot be imported yet')
  }

  const events = []
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index]
    if (line.trim() === '') continue
    if (events.length >= MAX_EVENTS) throw new ImportError('too-large', `the log exceeds ${MAX_EVENTS} events`)
    let event
    try {
      event = JSON.parse(line)
    } catch {
      throw new ImportError('corrupt-log', `line ${index + 1} is not JSON`)
    }
    if (event === null || typeof event !== 'object' || Array.isArray(event)) {
      throw new ImportError('corrupt-log', `line ${index + 1} is not an event object`)
    }
    events.push(event)
    if (events.length % YIELD_EVERY === 0) await yieldNow()
  }
  return { header, events, text }
}

/**
 * Write back the media a session references, content-addressed by the store.
 * @param zip - opened archive.
 * @param rootText - decoded root log, scanned for the attachment ids.
 * @param deps - import dependencies.
 * @returns counts plus per-entry warnings.
 */
async function restoreMedia(zip, rootText, deps) {
  const result = { saved: 0, skipped: 0, warnings: [] }
  for (const entry of zip.entries) {
    if (!entry.name.startsWith('media/')) continue
    const base = entry.name.slice('media/'.length)
    const dot = base.lastIndexOf('.')
    const id = dot === -1 ? base : base.slice(0, dot)
    if (!rootText.includes(id)) {
      result.skipped += 1
      continue
    }
    const mediaType = dot === -1 ? undefined : MEDIA_TYPES[base.slice(dot + 1).toLowerCase()]
    if (mediaType === undefined) {
      result.skipped += 1
      result.warnings.push({ name: entry.name, reason: 'unsupported-media' })
      continue
    }
    try {
      const ref = await deps.saveImage({ data: zip.read(entry.name), mediaType })
      if (ref !== undefined && ref !== null && ref.attachmentId === id) {
        result.saved += 1
      } else {
        result.skipped += 1
        result.warnings.push({ name: entry.name, reason: 'id-mismatch' })
      }
    } catch (error) {
      result.skipped += 1
      result.warnings.push({ name: entry.name, reason: 'store-failed', detail: message(error) })
    }
  }
  return result
}

/**
 * Count the subagent sessions an archive carries; this version does not import them.
 * @param zip - opened archive.
 * @returns the number of distinct subagent ids.
 */
function countSubagents(zip) {
  const ids = new Set()
  for (const entry of zip.entries) {
    const match = /^subagents\/([^/]+)\//u.exec(entry.name)
    if (match !== null) ids.add(match[1])
  }
  return ids.size
}

/**
 * Map a creation failure onto the result vocabulary.
 * @param error - rejection from session creation or attachment.
 * @returns the import failure.
 */
function classify(error) {
  if (error instanceof ImportError) return error
  if (error instanceof ZipError) return new ImportError(error.code, error.message)
  const text = message(error)
  if (/version/iu.test(text)) return new ImportError('format-mismatch', text)
  if (/seeded/iu.test(text)) return new ImportError('forked-unsupported', text)
  // The store checks its in-memory handles as well as disk; a handle abandoned
  // by an earlier failed attempt keeps an otherwise deleted id unusable.
  if (/already exists/iu.test(text)) return new ImportError('stale-handle', text)
  return new ImportError('create-failed', text)
}

/**
 * Import one archive.
 *
 * Order matters: everything is validated before `sessionData.create` runs, and
 * a failure after the log exists rolls that log back, because the id was proven
 * absent beforehand and therefore names only this import.
 *
 * @param options - archive bytes and the injected Host dependencies.
 * @param options.buffer - the whole ZIP.
 * @param options.deps - session/workspace/attachment operations.
 * @returns the import result the panel renders.
 * @throws {ImportError} for every refusal.
 */
export async function importArchive({ buffer, deps }) {
  let zip
  try {
    zip = openZip(buffer)
  } catch (error) {
    throw classify(error)
  }
  const logName = rootLogName(zip)
  const { header, events, text } = await parseLog(zip.read(logName))
  const id = header.id

  if (await deps.sessionExists(id)) throw new ImportError('already-exists', `session ${id} already exists`)
  const workspace = deps.pickWorkspace(typeof header.cwd === 'string' ? header.cwd : undefined)
  if (workspace === undefined || typeof workspace.path !== 'string' || workspace.path.length === 0) {
    throw new ImportError('no-workspace', 'no workspace is available to attach the session to')
  }

  // Build a minimal header instead of spreading the archive's: fields such as
  // agentPreset, delegationDepth and parentSession describe the machine the
  // session came from, and an unknown preset makes the Agent factory refuse.
  const target = {
    version: header.version,
    id,
    createdAt: header.createdAt,
    cwd: workspace.path,
    isSeeded: false,
  }
  await deps.clearArchiveMarker(id)

  let created = false
  try {
    await deps.createSession(target, events)
    created = true
    await deps.attachSession(id, workspace)
  } catch (error) {
    if (created) {
      try {
        await deps.rollback(id)
      } catch {
        /* the original failure is the one worth reporting */
      }
    }
    throw classify(error)
  }

  const attachments = await restoreMedia(zip, text, deps)
  const subagents = countSubagents(zip)
  const warnings = [...attachments.warnings]
  if (subagents > 0) warnings.push({ name: 'subagents/', reason: 'subagents-skipped', count: subagents })

  return {
    id,
    title: typeof header.title === 'string' ? header.title : null,
    cwd: workspace.path,
    workspaceId: workspace.id,
    events: events.length,
    attachments: { saved: attachments.saved, skipped: attachments.skipped },
    subagents: { found: subagents, imported: 0 },
    warnings,
  }
}
