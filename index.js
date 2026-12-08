/**
 * dsh-purge-archived · Host half.
 *
 * DeepSeek Harness has no "delete session" primitive: `SessionPersistence`
 * exposes create/open/flush/stat/list and `workspaceRegistry` exposes
 * archive/unarchive/pin only. Archiving is a durable id in the workspace
 * store, while the session log keeps occupying disk. This plugin owns the
 * deletion path: it removes the log directory (the only source of truth)
 * and then clears every pointer that still names the session, using the
 * registry's own durable methods so the Host's in-memory state stays in
 * sync.
 *
 * The Client half talks to this file through one authenticated Host route:
 *   POST /api/purge-archived   { action: 'preview' | 'purge', ids?, currentSessionId? }
 * `connection.fetch.register` applies the browser-session and same-origin
 * fence, so the route never becomes an unauthenticated file deleter.
 *
 * The plugin imports nothing from the DSH installation: a profile-installed
 * bundle is resolved outside the DSH tree, where a bare `@deepseek-ai/*`
 * specifier cannot resolve. Everything it needs arrives through `ctx`.
 *
 * @module dsh-purge-archived
 */

import { resolvePaths } from './lib/paths.js'
import { createImportRoute, createRoute } from './lib/route.js'

/** Cordis plugin name; the patch row reuses it. */
export const name = 'purge-archived'

/** No mandatory services beyond the ones the route injects below. */
export const inject = []

/**
 * Activate the Host half.
 * @param ctx - Cordis context of the plugin row.
 * @param config - Row config: optional `dshHome`, `sessionsRoot`, `maxPerRun`.
 */
export function apply(ctx, config = {}) {
  const paths = resolvePaths(process.env, config)
  const install = (scoped) => {
    const route = createRoute({ ctx: scoped, paths, config })
    const importRoute = createImportRoute({ ctx: scoped, paths })
    scoped.effect(() => scoped.connection.fetch.register(route))
    scoped.effect(() => scoped.connection.fetch.register(importRoute))
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['connection', 'workspaceRegistry', 'agents'], install)
  } else {
    install(ctx)
  }
}
