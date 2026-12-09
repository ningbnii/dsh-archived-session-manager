# Archived sessions

English | [简体中文](README.zh.md)

DeepSeek Harness can archive a session, but it has no delete-session
primitive: `SessionPersistence` exposes create/open/flush/stat/list, and
`workspaceRegistry` exposes archive/unarchive/pin only. Archiving records an
id in the workspace store; the session log keeps occupying disk. This plugin
adds the missing deletion path and puts it behind a panel with a preview and a
typed confirmation.

## What a deletion touches

| Location | What it is | What the plugin does |
|---|---|---|
| `~/.dsh/sessions/<cwd>/session-<id>/` | The session log (`session.v4.jsonl.zstd`) — the only source of truth | Removed recursively |
| `workspace.json` `global.archivedSessionIds` | Durable archive set | Cleared through `workspaceRegistry.unarchiveSession` |
| `workspace.json` `global.pinnedSessionIds` | Durable pin set | Cleared through `workspaceRegistry.unpinSession` |
| `workspace.json` `tables.workspaces[*].sessionIds` | Per-workspace membership | Cleared through each entity's `detachSession` |
| `storages/session_projcache/` | Projection cache | Best-effort removal of the per-session file and its shared table entry |
| `~/.dsh/attachments/` | Content-addressed attachments | **Never touched** — shared across sessions |

All store mutations go through the registry's durable write queue, so the
Host's in-memory state stays consistent; the plugin never rewrites
`workspace.json` itself.

## Safety rules

- Only archived sessions are eligible. An unarchived id is rejected.
- A session whose Agent is running is refused; stop the turn first.
- A session that is still retained by a view (idle Agent) is deletable like any
  other; its Agent is parked before the log is removed. The panel gives no
  warning about it, and the retaining view may error afterwards.
- The requesting session is skipped.
- Deletion is ordered: the log directory first, then the pointers. A failed
  pointer write leaves a dangling id that the next preview reports as an
  orphan, which is recoverable.
- Each session is independent: one failure never blocks the rest, and every
  outcome is reported.
- The first purge of a page session backs up `workspace.json` to
  `workspace.json.bak-purge-<timestamp>`.

## Limitations

- Deletion is permanent. There is no trash, undo, or soft-delete window.
- Import needs the same session format version as the running build; a package
  from a different DSH version is refused rather than migrated.
- Import rewrites the session's recorded working directory to the target
  workspace, and does not carry subagent logs.
- Restoring does not bring back the pin that archiving dropped; pin the session
  again if you need it.
- Attachments are not reclaimed; disk usage stays until they are cleaned by
  another mechanism.
- Run the purge from a single Harness instance. Two instances writing the
  workspace store concurrently can lose the later write.
- Only sessions the store marks as archived are visible. If another mechanism
  removed the archive marker first, the session must be archived again before
  this plugin can delete it.

## Requirements

- DeepSeek Harness `^0.2.3-alpha.4` on the `web` profile.
- Node.js 20 or newer (the Host half runs in the Harness process).

Panel copy follows the DSH interface language and switches live; it falls back
to the browser language only when the locale service is unavailable.

## Install

From npm:

```bash
dsh plugin --profile web add dsh-archived-session-manager
dsh web
```

Straight from the repository:

```bash
dsh plugin --profile web add "github:ningbnii/dsh-archived-session-manager"
dsh web
```

From a checkout (useful while developing):

```bash
git clone https://github.com/ningbnii/dsh-archived-session-manager.git
dsh plugin --profile web add link:/absolute/path/to/dsh-archived-session-manager
dsh web
```

The package declares no install scripts and no Git or remote-URL dependencies, so it
installs unchanged under npm 12's default install-time policy.

Or install through **Plugins → Add plugin** in the Web UI.

Remove it with:

```bash
dsh plugin --profile web remove dsh-archived-session-manager
```

## Design

![The panel, dark theme](https://raw.githubusercontent.com/ningbnii/dsh-archived-session-manager/main/assets/panel-dark.webp)

![The panel, light theme](https://raw.githubusercontent.com/ningbnii/dsh-archived-session-manager/main/assets/panel-light.webp)

A flat ledger rather than a card: hairlines, tabular sizes, mono ids, and one
loud action. The delete button states its scope in its label — the selection
when there is one, every deletable session otherwise.

## Usage

1. Archive the sessions you no longer need (session row → **Archive**).
2. Open **Archived sessions** in the sidebar.
3. Review the list: title, id, directory, size and state. The title is read from
   the session's projection cache; sessions that never got one show the
   localized **Untitled** label. The state column answers one question — can it
   be deleted: `Running` means a turn is in progress and cannot be selected,
   everything else is deletable. **Last active** is when the log was last written,
   and both it and the size sort by clicking the header. Two quick selects add
   every session idle for 30 days, or using more than 10 MB, to the current
   selection. Click a directory to reveal that session's log folder in the host
   file manager; when the host has no desktop, the path is copied instead.
4. Select sessions with the row boxes, or use the header box for all, then click
   the single delete button: its label states the scope — the selection when
   there is one, every deletable session otherwise. Type `DELETE`, confirm.
5. The report shows how many sessions were deleted, how much space was freed,
   skipped entries with reasons, and dangling ids that were cleared.

Each row can also be **exported**: the host streams one ZIP with the session
log, its subagent logs and every referenced attachment. The download lands
in your browser, so it is a copy on another disk — which is the point when
you are reclaiming this one. An export is a portable archive: the Import
action below can load it back as a session.

Each row also offers **Restore**, and the toolbar restores the whole selection.
A restore only removes the archive marker: the log, the projection cache and the
workspace slot are untouched, so the session returns to its recorded position.
It cannot bring back a deleted session.

**Import** takes a ZIP this plugin exported and rebuilds it as a live session:
the log is validated, the session is created through the Host's own session API,
and it is attached to a workspace (its recorded working directory is rewritten to
that workspace's path). Attachments referenced by the log are stored back by
content. The archive's format version must match this DSH build, an existing
session id is never overwritten, forked sessions are refused, and subagent logs
are counted but not imported.

The panel reloads the moment the archive set changes, so a session archived
from another view appears immediately; it also reloads when the page becomes
visible again. After an import the panel asks the session service to re-list,
so the sidebar shows the new session without a page refresh.

## Releasing

Bump `version` in `package.json`, commit, then tag and push:

```bash
git tag v1.0.1 && git push origin v1.0.1
```

`.github/workflows/publish.yml` then runs the tests, refuses a tag that
disagrees with `package.json`, and publishes with npm provenance.

Authentication is **npm trusted publishing**: the package's settings on npmjs.com
name this repository and workflow (`publish.yml`), and the job proves its
identity over OIDC. No publish credential is stored in the repository. The
workflow can also be started by hand from the Actions tab, with a dry run.

## Development

```bash
node --test test/*.test.mjs
```

The tests cover directory scanning, store reading, guard rules, deletion
ordering, idempotency, orphan sweeping and partial failures. No Harness
process is needed: the algorithm takes its side effects as injected
functions.

## License

MIT
