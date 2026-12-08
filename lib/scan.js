/**
 * Locate session log directories and measure them.
 *
 * Sessions live at `<dshHome>/sessions/<cwd-slug>/session-<uuid>/`. The slug
 * is derived from the session's working directory, so a batch of archived
 * sessions can span several groups; callers must scan instead of guessing a
 * path from an id.
 *
 * @module dsh-purge-archived/lib/scan
 */

import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * @param root - Absolute path of the sessions root.
 * @returns Map of session id to its directory; empty when the root is absent.
 */
export async function scanSessionDirs(root) {
  const dirs = new Map()
  let groups
  try {
    groups = await readdir(root, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') return dirs
    throw error
  }
  for (const group of groups) {
    if (!group.isDirectory()) continue
    const groupPath = join(root, group.name)
    let children
    try {
      children = await readdir(groupPath, { withFileTypes: true })
    } catch {
      continue
    }
    for (const child of children) {
      if (!child.isDirectory() || !child.name.startsWith('session-')) continue
      dirs.set(child.name, join(groupPath, child.name))
    }
  }
  return dirs
}

/**
 * Measure one session directory: total bytes and the newest file write.
 *
 * The newest write is the closest thing to "last activity" that needs no log
 * parsing. Subagent logs live one or two levels down, so the walk recurses a
 * bounded number of levels instead of measuring only the top entries.
 *
 * @param dir - Directory to measure.
 * @param depth - Current recursion depth; the walk stops below the bound.
 * @returns Byte count (unreadable entries count as zero) and the newest mtime.
 */
export async function directoryStats(dir, depth = 0) {
  let sizeBytes = 0
  let lastActiveMs = 0
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return { sizeBytes, lastActiveMs: null }
  }
  for (const entry of entries) {
    const candidate = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (depth < 3) {
        const nested = await directoryStats(candidate, depth + 1)
        sizeBytes += nested.sizeBytes
        if (nested.lastActiveMs !== null && nested.lastActiveMs > lastActiveMs) lastActiveMs = nested.lastActiveMs
      }
      continue
    }
    try {
      const info = await stat(candidate)
      sizeBytes += info.size
      if (info.mtimeMs > lastActiveMs) lastActiveMs = info.mtimeMs
    } catch {
      /* an unreadable entry contributes nothing */
    }
  }
  return { sizeBytes, lastActiveMs: lastActiveMs > 0 ? lastActiveMs : null }
}

/**
 * Recursively total the bytes under one directory.
 * @param dir - Directory to measure.
 * @returns Byte count; unreadable entries count as zero.
 */
export async function directorySize(dir) {
  return (await directoryStats(dir)).sizeBytes
}
