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
 * Recursively total the bytes under one directory.
 * @param dir - Directory to measure.
 * @returns Byte count; unreadable entries count as zero.
 */
export async function directorySize(dir) {
  let total = 0
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    const candidate = join(dir, entry.name)
    if (entry.isDirectory()) {
      total += await directorySize(candidate)
    } else if (entry.isFile()) {
      try {
        total += (await stat(candidate)).size
      } catch {
        /* a file removed mid-measurement contributes nothing */
      }
    }
  }
  return total
}
