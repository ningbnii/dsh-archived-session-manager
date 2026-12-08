/**
 * Read the durable workspace store far enough to know which sessions are
 * archived and pinned.
 *
 * The plugin never writes this file: archive-set and membership mutations go
 * through `workspaceRegistry`, whose write queue owns the durable state. The
 * file is only a read model here, which keeps the Host's in-memory registry
 * authoritative.
 *
 * @module dsh-purge-archived/lib/store
 */

import { readFile } from 'node:fs/promises'

/**
 * @param file - Absolute path of `workspace.json`.
 * @returns Archived and pinned session ids, in durable order.
 * @throws When the file exists but is not valid JSON: a corrupt store must
 *   never masquerade as "nothing is archived".
 */
export async function readWorkspaceState(file) {
  let raw
  try {
    raw = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { archived: [], pinned: [], missing: true }
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error(`workspace store is not valid JSON: ${file}`)
  }
  const global = parsed && typeof parsed === 'object' && typeof parsed.global === 'object' && parsed.global ? parsed.global : {}
  return {
    archived: uniqueIds(global.archivedSessionIds),
    pinned: uniqueIds(global.pinnedSessionIds),
    missing: false,
  }
}

/**
 * @param value - Candidate list from the store.
 * @returns Non-empty strings, first occurrence wins.
 */
function uniqueIds(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const out = []
  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0 || seen.has(item)) continue
    seen.add(item)
    out.push(item)
  }
  return out
}
