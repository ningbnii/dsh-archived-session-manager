# Archived session purge

DeepSeek Harness archives sessions but never deletes them. Archiving writes an
id into the durable workspace store; the session log keeps occupying disk, and
the only way to reclaim it is to remove the log plus every pointer that names
it. This plugin adds that deletion path to the Web UI.

## What it does

The sidebar entry **Archived session purge** opens a panel that lists every
archived session known to the workspace store:

- session title (localized **Untitled** when the projection cache has none),
  its id, its working-directory group, and its byte size,
- whether a turn is running (not selectable) or the session is deletable,
- a clickable working-directory cell: the host file manager reveals that log
  folder, or the path is copied when the host has no desktop,
- the newest write time inside the directory as **Last active**, shown as a
  relative time and sortable from its header, plus quick selects for
  sessions idle 30 days or larger than 10 MB,
- the total size of all archived sessions,
- dangling archive ids whose logs are already gone.

**Import** rebuilds a session from a ZIP this plugin exported. The host parses
the archive, validates the header and every event, then creates the session
through its own API and attaches it to a workspace; the recorded working
directory becomes that workspace's path. Attachments stay content-addressed,
so the log's references resolve again. The format version must match, ids are
never overwritten, forked archives are refused, and `subagents/` logs are
reported but not imported.

Each row also offers **Export**, which streams one ZIP from the host:
the session log, its subagent logs and every referenced attachment. The file is
saved by the browser, so it is a second copy on another disk. An export is an
archive, not a restorable session; DSH offers no import route.

Each row also offers **Restore**, and the toolbar restores the selection. A
restore only removes the archive marker: the log, the projection cache and the
workspace membership slot stay untouched, so the session returns to its
recorded position. Restoring is idempotent and never touches session data; it
cannot bring back a deleted session, and it does not restore the pin that
archiving dropped.

Select sessions with the row checkboxes (the header checkbox selects every
deletable session), then use the single delete button. Its label states the
scope: the selection when there is one, all deletable archived sessions
otherwise. Type `DELETE` in the confirmation dialog and confirm. A report shows deleted count, freed bytes,
skipped entries with reasons, and how many dangling ids were cleared.

## Deletion semantics

Deleting one session performs, in this order:

1. the session log directory `sessions/<cwd>/session-<id>/` is removed,
2. the id is detached from every workspace membership,
3. the id is removed from the durable archive set,
4. the id is removed from the durable pin set,
5. the projection-cache entry for the id is removed (best effort).

The log is removed first on purpose. If a pointer write then fails, the id
survives as a dangling reference that the next preview reports as an orphan and
can be cleaned again. The opposite order would leave an unreferenced log that
nothing surfaces.

Store mutations use the registry's own durable methods
(`unarchiveSession`, `unpinSession`, `detachSession`), so the running Host's
in-memory registry stays consistent. The plugin never rewrites
`workspace.json` itself.

## Guards

- Unarchived sessions are rejected with `not-archived`.
- Sessions whose Agent is running are rejected with `running`.
- Sessions still retained by an open view are **not** rejected: archiving
  already freezes new turns, so presence is informational. Their Agent is
  parked (`cancel({ kind: 'disposed' })`) before the log is removed, so a
  stale tab is less likely to write the session back.
- The requesting session is rejected with `current-session`.
- Missing logs are recorded as `not-found` and never deleted.
- A filesystem failure skips that session with `fs-error`; the rest continue.
- Repeat runs are idempotent: already-deleted ids come back as skipped, not as
  errors.

## What is never touched

Attachments under `~/.dsh/attachments/` are content-addressed and shared
between sessions, so a single-session deletion cannot safely reclaim them. The
disk total of the panel therefore excludes attachment bytes.

## Requirements and limits

- DeepSeek Harness `^0.2.3-alpha.4`, `web` profile.
- Panel copy follows the DSH interface language and updates on a live switch;
  the browser language is only a fallback when the locale service is absent.
- Deletion is permanent: no trash, no undo, no soft-delete window.
- Use one Harness instance while purging; concurrent instances can overwrite
  each other's workspace-store write.
- A session whose archive marker was already removed elsewhere is not listed;
  archive it again first.
