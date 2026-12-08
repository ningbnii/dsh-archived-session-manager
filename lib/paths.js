/**
 * Resolve the directories this plugin reads and deletes.
 *
 * `DSH_HOME` is set for every profile-launched Harness. The config fields let
 * a user point at another home (tests, secondary installs) without editing
 * the plugin.
 *
 * @module dsh-purge-archived/lib/paths
 */

import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * @param env - Process environment (normally `process.env`).
 * @param config - Plugin row config.
 * @returns Absolute paths used by the Host half.
 */
export function resolvePaths(env = process.env, config = {}) {
  const home = String(config.dshHome || env.DSH_HOME || join(homedir(), '.dsh'))
  const sessions = String(config.sessionsRoot || join(home, 'sessions'))
  const storages = join(home, 'storages')
  return {
    home,
    sessions,
    storages,
    workspaceStore: join(storages, 'workspace.json'),
    projcacheDir: join(storages, 'session_projcache', 'sessions'),
    projcacheGlobal: join(storages, 'session_projcache.json'),
  }
}
