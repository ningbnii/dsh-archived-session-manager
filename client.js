/**
 * dsh-purge-archived · Client half.
 *
 * Registers a sidebar entry and a full-width panel. Everything the panel
 * shows comes from the Host route `/api/purge-archived`; the Client never
 * touches files, and it never decides what is deletable — the Host re-checks
 * every identifier and returns skip reasons.
 */
window.__ModuleLoader__.load({
  // Must equal the package name: the web loader keys client bundles by it.
  id: 'dsh-archived-session-manager',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useState, useCallback, useRef } = React

    const ENDPOINT = '/api/purge-archived'
    const EXPORT_ENDPOINT = '/api/session.export'

    const ZH = {
      title: '归档会话清理',
      subtitle: '归档会话的日志与全部指针一并移除，释放磁盘占用。删除不可恢复，附件不受影响。',
      refresh: '刷新',
      selectAllLabel: '全选',
      metaTotal: '{n} 个归档会话，共 {size}',
      metaSelected: '已选 {n} 个，{size}',
      deleteScopeAll: '彻底删除全部 {n} 个可删除归档',
      deleteScopeSelected: '彻底删除所选 ({n})',
      footHint: '删除不可恢复，附件不受影响。',
      restore: '还原',
      export: '导出',
      import: '导入',
      importing: '正在导入…',
      importHint: '选择本插件导出的 ZIP',
      importedTitle: '导入完成',
      importedBody: '已导入 {id}',
      importedStats: '{events} 条事件，写回 {saved} 个附件',
      importedSkipped: '{n} 个附件被跳过',
      importedSubagents: '{n} 个子会话未导入',
      importFailed: '导入失败',
      dismiss: '关闭',
      importCodes: {
        'already-exists': '该会话已存在；先彻底删除它，或换一台机器导入',
        'format-mismatch': '导出包的格式版本与当前不一致',
        'forked-unsupported': '分叉会话暂不支持导入',
        'missing-log': '导出包里没有会话日志',
        'ambiguous-log': '导出包里有多份会话日志',
        'corrupt-log': '日志内容损坏',
        'unsafe-entry': '导出包条目路径不安全',
        'not-a-zip': '不是有效的 ZIP 文件',
        'too-large': '文件超过体积上限',
        'no-workspace': '没有可挂载的工作区',
        'create-failed': '创建会话失败',
        'stale-handle': '这个 id 仍被当前进程占用（多半是此前失败的导入留下的），重启一次 DSH 后即可导入',
        busy: '已有导入正在进行',
        'import-failed': '导入失败',
      },
      exportedNotice: '已下载 {name}（{size}）',
      exportAuth: '登录状态已失效，请重新登录后再导出',
      exportMissing: '会话日志已不存在，未生成压缩包',
      exportEmpty: '导出结果为空，未下载',
      exportNetwork: '导出中断，请重试',
      exportFailed: '导出失败（HTTP {status}）',
      restoreSelected: '还原所选',
      restoredNotice: '已还原 {n} 个会话',
      columnActions: '操作',
      empty: '没有归档会话',
      emptyHint: '在会话列表里归档的会话会出现在这里。',
      loading: '正在读取归档会话…',
      columnSession: '会话',
      untitled: '未命名',
      columnGroup: '工作目录',
      columnActive: '最后活跃',
      activeHint: '该会话日志最后一次写入的时间',
      activeNow: '刚刚',
      quickLabel: '快选',
      quickOld: '30 天未动',
      quickOldHint: '选中 30 天内没有写入日志的会话',
      quickLarge: '大于 10MB',
      quickLargeHint: '选中占用超过 10MB 的会话',
      sortBySize: '按占用排序',
      sortByActive: '按最后活跃时间排序',
      dirHint: '在文件管理器中打开',
      revealedNotice: '已在宿主机文件管理器中打开',
      copiedNotice: '宿主机没有可用桌面，已复制路径：{path}',
      copyFailedNotice: '无法打开目录。路径：{path}',
      columnSize: '占用',
      columnStatus: '状态',
      statusReady: '可删除',
      statusRunning: '运行中',
      confirmTitle: '彻底删除 {n} 个归档会话？',
      confirmBody: '将删除 {size} 的会话日志，并从归档、置顶与工作区成员中移除。此操作不可恢复。',
      cancel: '取消',
      confirm: '确认删除',
      working: '正在删除…',
      resultTitle: '删除完成',
      resultRemoved: '已删除 {n} 个会话，释放 {size}',
      resultOrphans: '清理悬空标识 {n} 个',
      resultSkipped: '跳过 {n} 个',
      warnings: '注意事项',
      errorTitle: '操作失败',
      orphanNotice: '另有 {n} 个归档标识指向已不存在的会话，执行删除时一并清理。',
      reasons: {
        running: '运行中',
        'current-session': '当前会话',
        'not-archived': '未归档',
        'not-found': '不存在',
        missing: '缺失日志',
        'registry-error': '写入失败',
        'fs-error': '文件系统错误',
      },
      confirmHint: '输入 DELETE 以确认',
      confirmWord: 'DELETE',
    }

    const EN = {
      title: 'Archived session purge',
      subtitle: 'Removes archived logs and every pointer to them to reclaim disk. Permanent; attachments are unaffected.',
      refresh: 'Refresh',
      selectAllLabel: 'Select all',
      metaTotal: '{n} archived session(s), {size} total',
      metaSelected: '{n} selected, {size}',
      deleteScopeAll: 'Delete all {n} deletable',
      deleteScopeSelected: 'Delete selected ({n})',
      footHint: 'Deletion is permanent. Attachments are unaffected.',
      restore: 'Restore',
      export: 'Export',
      import: 'Import',
      importing: 'Importing…',
      importHint: 'Choose a ZIP exported by this plugin',
      importedTitle: 'Import complete',
      importedBody: 'Imported {id}',
      importedStats: '{events} events, {saved} attachment(s) restored',
      importedSkipped: '{n} attachment(s) skipped',
      importedSubagents: '{n} subagent(s) not imported',
      importFailed: 'Import failed',
      dismiss: 'Dismiss',
      importCodes: {
        'already-exists': 'that session already exists; delete it first, or import on another machine',
        'format-mismatch': 'the archive format version does not match this build',
        'forked-unsupported': 'forked sessions cannot be imported yet',
        'missing-log': 'the archive has no session log',
        'ambiguous-log': 'the archive has more than one session log',
        'corrupt-log': 'the session log is damaged',
        'unsafe-entry': 'the archive contains an unsafe entry path',
        'not-a-zip': 'that file is not a valid ZIP',
        'too-large': 'the file exceeds the size limit',
        'no-workspace': 'no workspace is available',
        'create-failed': 'creating the session failed',
        'stale-handle': 'this id is still held by the running process (usually a failed import); restart DSH once and retry',
        busy: 'an import is already running',
        'import-failed': 'import failed',
      },
      exportedNotice: 'Downloaded {name} ({size})',
      exportAuth: 'Your sign-in expired; sign in again to export',
      exportMissing: 'The session log no longer exists; nothing was downloaded',
      exportEmpty: 'The export was empty; nothing was downloaded',
      exportNetwork: 'The export was interrupted; try again',
      exportFailed: 'Export failed (HTTP {status})',
      restoreSelected: 'Restore selected',
      restoredNotice: 'Restored {n} session(s)',
      columnActions: 'Actions',
      empty: 'No archived sessions',
      emptyHint: 'Sessions you archive from the session list appear here.',
      loading: 'Reading archived sessions…',
      columnSession: 'Session',
      untitled: 'Untitled',
      columnGroup: 'Directory',
      columnActive: 'Last active',
      activeHint: 'When this session log was last written',
      activeNow: 'just now',
      quickLabel: 'Quick select',
      quickOld: '30 days idle',
      quickOldHint: 'Select sessions with no writes in the last 30 days',
      quickLarge: 'Over 10 MB',
      quickLargeHint: 'Select sessions using more than 10 MB',
      sortBySize: 'Sort by size',
      sortByActive: 'Sort by last activity',
      dirHint: 'Open in the file manager',
      revealedNotice: 'Opened on the host desktop',
      copiedNotice: 'No host desktop available; path copied: {path}',
      copyFailedNotice: 'Could not open the directory. Path: {path}',
      columnSize: 'Size',
      columnStatus: 'State',
      statusReady: 'Deletable',
      statusRunning: 'Running',
      confirmTitle: 'Permanently delete {n} archived session(s)?',
      confirmBody: 'This removes {size} of session logs and clears archive, pin and workspace membership entries. It cannot be undone.',
      cancel: 'Cancel',
      confirm: 'Delete',
      working: 'Deleting…',
      resultTitle: 'Deletion complete',
      resultRemoved: 'Deleted {n} session(s), freed {size}',
      resultOrphans: 'Cleared {n} dangling id(s)',
      resultSkipped: 'Skipped {n}',
      warnings: 'Notes',
      errorTitle: 'Operation failed',
      orphanNotice: '{n} archived id(s) point at sessions that no longer exist; a purge clears them too.',
      reasons: {
        running: 'running',
        'current-session': 'current session',
        'not-archived': 'not archived',
        'not-found': 'missing',
        missing: 'log missing',
        'registry-error': 'store write failed',
        'fs-error': 'filesystem error',
      },
      confirmHint: 'Type DELETE to confirm',
      confirmWord: 'DELETE',
    }

    /** Copy is chosen from the DSH locale service; navigator is only a fallback. */
    function dictFor(active) {
      return String(active || '').toLowerCase().startsWith('zh') ? ZH : EN
    }

    function translate(dict, key, values) {
      const template = dict[key] ?? key
      if (!values) return template
      return template.replace(/\{(\w+)\}/g, (_, name) => (values[name] === undefined ? '' : String(values[name])))
    }

    /** Set by `apply` from `ctx.locale`; null when the service is unavailable. */
    let localeFace = null
    let clientCtx = null

    function browserLanguage() {
      try {
        return String(navigator.language || '')
      } catch {
        return ''
      }
    }

    const subscribeLocale = (notify) => (localeFace && typeof localeFace.subscribe === 'function'
      ? localeFace.subscribe(notify)
      : () => {})

    const readLocale = () => {
      const active = localeFace && typeof localeFace.getSnapshot === 'function'
        ? localeFace.getSnapshot()?.active
        : undefined
      return active || browserLanguage()
    }

    /** uSES keeps live locale switches cheap; older React falls back to one read. */
    const useActiveLocale = typeof React.useSyncExternalStore === 'function'
      ? function useActiveLocaleWithStore() {
        return React.useSyncExternalStore(subscribeLocale, readLocale, readLocale)
      }
      : function useActiveLocaleOnce() {
        return readLocale()
      }

    /** Resolve the client workspace service on demand (see {@link sessionsService}). */
    function workspacesService() {
      try {
        if (clientCtx === null) return null
        return (typeof clientCtx.get === 'function' ? clientCtx.get('workspaces') : clientCtx.workspaces) || null
      } catch {
        return null
      }
    }

    /** Stable key for the archived set, used to ignore unrelated workspace updates. */
    function archiveKey(source) {
      try {
        const snapshot = typeof source.getSnapshot === 'function' ? source.getSnapshot() : undefined
        const ids = snapshot && Array.isArray(snapshot.archivedSessionIds) ? snapshot.archivedSessionIds : []
        return ids.join(',')
      } catch {
        return ''
      }
    }

    /**
     * Call back whenever the registry-global archive set changes.
     * @returns an unsubscribe function, or a no-op when the service is absent.
     */
    function subscribeArchiveSet(listener) {
      const workspaces = workspacesService()
      const source = workspaces && workspaces.list
      if (!source || typeof source.subscribe !== 'function') return () => {}
      const canRead = typeof source.getSnapshot === 'function'
      let previous = canRead ? archiveKey(source) : ''
      const unsubscribe = source.subscribe(() => {
        if (!canRead) {
          listener()
          return
        }
        const next = archiveKey(source)
        if (next === previous) return
        previous = next
        listener()
      })
      return typeof unsubscribe === 'function' ? unsubscribe : () => {}
    }

    /**
     * Resolve the client session service on demand.
     * A plugin's apply may run before that service is registered, so caching the
     * handle at apply time can leave it permanently null.
     */
    function sessionsService() {
      try {
        if (clientCtx === null) return null
        return (typeof clientCtx.get === 'function' ? clientCtx.get('sessions') : clientCtx.sessions) || null
      } catch {
        return null
      }
    }

    let relativeFormatter = null
    let relativeLocale = null

    /** "3 days ago" in the active UI language; exact when Intl is missing. */
    function formatRelative(ms, locale) {
      if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—'
      const delta = ms - Date.now()
      const abs = Math.abs(delta)
      const minute = 60_000
      const hour = 3_600_000
      const day = 86_400_000
      const month = 2_592_000_000
      const year = 31_536_000_000
      let unit = 'minute'
      let value = Math.round(delta / minute)
      if (abs >= year) {
        unit = 'year'
        value = Math.round(delta / year)
      } else if (abs >= month) {
        unit = 'month'
        value = Math.round(delta / month)
      } else if (abs >= day) {
        unit = 'day'
        value = Math.round(delta / day)
      } else if (abs >= hour) {
        unit = 'hour'
        value = Math.round(delta / hour)
      } else if (abs < minute) {
        return translate(dictFor(locale), 'activeNow')
      }
      try {
        if (relativeFormatter === null || relativeLocale !== locale) {
          relativeFormatter = new Intl.RelativeTimeFormat(locale || undefined, { numeric: 'auto' })
          relativeLocale = locale
        }
        return relativeFormatter.format(value, unit)
      } catch {
        return new Date(ms).toLocaleDateString()
      }
    }

    /** Human-readable byte count. */
    function formatBytes(bytes) {
      const value = Number(bytes) || 0
      if (value < 1024) return `${value} B`
      const units = ['KB', 'MB', 'GB', 'TB']
      let size = value / 1024
      let index = 0
      while (size >= 1024 && index < units.length - 1) {
        size /= 1024
        index += 1
      }
      return `${size >= 100 ? size.toFixed(0) : size.toFixed(1)} ${units[index]}`
    }

    /** Copy text; the panel has no clipboard service, so it degrades quietly. */
    async function copyText(text) {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        /* insecure context or denied permission: fall through to the legacy path */
      }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const copied = document.execCommand('copy')
        area.remove()
        return copied === true
      } catch {
        return false
      }
    }

    /** Filename from a Content-Disposition header, or a session-based fallback. */
    function downloadName(disposition, id) {
      if (typeof disposition === 'string') {
        const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)
        if (match) {
          try {
            return decodeURIComponent(match[1])
          } catch {
            return match[1]
          }
        }
      }
      return `session-${id}.zip`
    }

    /** Hand a blob to the browser download machinery. */
    function saveBlob(blob, name) {
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    }

    /** One POST to the Host route. */
    async function call(body) {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || !payload || payload.ok !== true) {
        throw new Error((payload && payload.error) || `HTTP ${response.status}`)
      }
      return payload
    }

    const CSS = `
.dshpa-root{
  --p-ink:#14161B;--p-ink2:#5F646C;--p-ink3:#8A8F97;
  --p-line:#E4E6EA;--p-line2:#EFF0F3;--p-surface:#fff;--p-tint:#F7F8FA;
  --p-danger:#C0271E;--p-danger-hover:#A81E16;--p-danger-tint:#FDECEA;
  --p-ok:#0E7B45;--p-warn:#9A5B00;
  --p-font:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);
  --p-mono:var(--ds-font-family-code,"SF Mono","JetBrains Mono","Fira Code",Consolas,Menlo,monospace);
  --p-display:'Montserrat',var(--p-font);
  height:100%;overflow:auto;background:var(--dsw-alias-bg-base,#fff);color:var(--p-ink);
  font:13px/1.55 var(--p-font);-webkit-font-smoothing:antialiased;
}
body[data-ds-dark-theme] .dshpa-root{
  --p-ink:#F3F4F6;--p-ink2:#A9AEB6;--p-ink3:#7E848D;
  --p-line:#2B2E34;--p-line2:#23262B;--p-surface:#16181D;--p-tint:#1B1E23;
  --p-danger:#FF6A5C;--p-danger-hover:#E8584B;--p-danger-tint:rgba(255,106,92,.12);
  --p-ok:#57D68D;--p-warn:#F0B45C;
  background:var(--dsw-alias-bg-base,#101216);
}
.dshpa-root *{box-sizing:border-box}
.dshpa-root :focus-visible{outline:2px solid color-mix(in srgb,var(--p-ink) 55%,transparent);outline-offset:2px}
.dshpa-sheet{width:100%;max-width:1120px;margin:0 auto;padding:26px 28px 40px}
.dshpa-head{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;flex-wrap:wrap;margin-bottom:22px}
.dshpa-headtext{min-width:0}
.dshpa-title{margin:0;font-family:var(--p-display);font-size:21px;line-height:1.25;font-weight:600;letter-spacing:-.015em}
.dshpa-sub{margin:7px 0 0;font-size:12.5px;line-height:1.6;color:var(--p-ink2);max-width:640px}
.dshpa-actions{display:flex;gap:8px;flex-wrap:wrap;flex-shrink:0}
.dshpa-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:1px solid var(--p-line);
  border-radius:8px;background:var(--p-surface);color:var(--p-ink);font:12.5px/1 var(--p-font);cursor:pointer;
  white-space:nowrap;transition:background .12s,border-color .12s,color .12s}
.dshpa-btn:hover:not(:disabled){background:var(--p-tint);border-color:color-mix(in srgb,var(--p-ink) 18%,var(--p-line))}
.dshpa-btn:disabled{opacity:.4;cursor:default}
.dshpa-btn.danger{background:var(--p-danger);border-color:var(--p-danger);color:#fff;font-weight:550;height:34px;padding:0 16px}
.dshpa-btn.danger:hover:not(:disabled){background:var(--p-danger-hover);border-color:var(--p-danger-hover)}
body[data-ds-dark-theme] .dshpa-btn.danger{color:#17110F}
.dshpa-link{appearance:none;border:0;background:none;margin:-2px -4px;padding:3px 4px;border-radius:6px;
  font:12.5px var(--p-font);color:var(--p-ink2);cursor:pointer;transition:color .12s,background .12s}
.dshpa-link:hover:not(:disabled){color:var(--p-ink);background:var(--p-tint)}
.dshpa-link:disabled{opacity:.4;cursor:default}
.dshpa-meta{display:flex;align-items:baseline;justify-content:space-between;gap:16px;padding:0 2px 10px;
  font-size:12.5px;color:var(--p-ink2);font-variant-numeric:tabular-nums}
.dshpa-meta-sel{color:var(--p-ink);font-weight:550}
.dshpa-meta-left{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.dshpa-quick{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dshpa-quick-label{font-size:11.5px;color:var(--p-ink3)}
.dshpa-chip{height:24px;padding:0 9px;border:1px solid var(--p-line);border-radius:6px;background:var(--p-surface);
  font:11.5px/1 var(--p-font);color:var(--p-ink2);cursor:pointer;white-space:nowrap;
  transition:background .12s,border-color .12s,color .12s}
.dshpa-chip:hover:not(:disabled){background:var(--p-tint);color:var(--p-ink);border-color:color-mix(in srgb,var(--p-ink) 18%,var(--p-line))}
.dshpa-chip:disabled{opacity:.4;cursor:default}
.dshpa-th-active,.dshpa-td-active{width:104px;white-space:nowrap}
.dshpa-td-active{color:var(--p-ink2);font-size:12.5px;font-variant-numeric:tabular-nums}
.dshpa-sort{display:inline-flex;align-items:center;gap:4px;padding:0;border:0;background:none;font:inherit;color:inherit;cursor:pointer}
.dshpa-sort:hover{color:var(--p-ink)}
.dshpa-sort-mark{font-size:10px;line-height:1;min-width:8px}
.dshpa-table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed}
.dshpa-table th{position:sticky;top:0;z-index:1;background:var(--p-surface);text-align:left;font-size:11.5px;
  font-weight:500;letter-spacing:.01em;color:var(--p-ink3);padding:10px 12px;white-space:nowrap;
  border-bottom:1px solid var(--p-line)}
.dshpa-table td{padding:12px;border-bottom:1px solid var(--p-line2);vertical-align:middle}
.dshpa-table tr:last-child td{border-bottom:none}
.dshpa-table tbody tr:hover td{background:#FAFAFB;background:color-mix(in srgb,var(--p-ink) 2.5%,transparent)}
.dshpa-table tbody tr.is-selected td{background:#F4F5F7;background:color-mix(in srgb,var(--p-ink) 4%,transparent)}
.dshpa-table tbody tr.is-selected td:first-child{box-shadow:inset 2px 0 0 var(--p-ink)}
.dshpa-th-check,.dshpa-td-check{width:40px;padding-right:4px}
.dshpa-th-num,.dshpa-td-num{text-align:right;width:96px;font-variant-numeric:tabular-nums;white-space:nowrap}
.dshpa-th-action,.dshpa-td-action{text-align:right;width:116px}
.dshpa-row-actions{display:flex;justify-content:flex-end;gap:10px}
.dshpa-box{width:15px;height:15px;margin:0;accent-color:var(--p-ink);cursor:pointer;vertical-align:middle}
.dshpa-box:disabled{cursor:default;opacity:.45}
.dshpa-cell{display:flex;flex-direction:column;gap:2px;min-width:0}
.dshpa-cell-title{font-size:13.5px;font-weight:550;letter-spacing:-.005em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshpa-cell-id{font-family:var(--p-mono);font-size:11.5px;color:var(--p-ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshpa-dir{display:block;max-width:100%;padding:2px 4px;margin:-2px -4px;border:0;border-radius:5px;background:none;
  text-align:left;cursor:pointer;font-family:var(--p-mono);font-size:12px;color:var(--p-ink2);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:color .12s,background .12s}
.dshpa-dir:hover:not(:disabled){color:var(--p-ink);background:var(--p-tint)}
.dshpa-dir:disabled{cursor:default;opacity:.6}
.dshpa-mono{display:block;font-family:var(--p-mono);font-size:12px;color:var(--p-ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshpa-td-group{overflow:hidden}
.dshpa-state{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--p-ink2);white-space:nowrap}
.dshpa-dot{width:6px;height:6px;border-radius:50%;background:var(--p-ok);flex:none}
.dshpa-state.warn .dshpa-dot{background:var(--p-warn)}
.dshpa-note{margin-top:12px;padding:10px 12px;border-left:2px solid var(--p-line);font-size:12px;line-height:1.55;color:var(--p-ink3)}
.dshpa-foot{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-top:16px}
.dshpa-foot-hint{font-size:12px;color:var(--p-ink3)}
.dshpa-empty{padding:64px 20px;text-align:center;color:var(--p-ink2)}
.dshpa-empty strong{display:block;font-size:14px;font-weight:600;color:var(--p-ink);margin-bottom:6px}
.dshpa-alert{margin-bottom:14px;padding:10px 12px;border:1px solid #E4E6EA;border-color:color-mix(in srgb,var(--p-ink) 12%,transparent);
  border-radius:8px;background:var(--p-tint);color:var(--p-ink2);font-size:12.5px;line-height:1.55}
.dshpa-alert{position:relative;padding-right:34px}
.dshpa-alert-close{position:absolute;top:6px;right:8px;width:22px;height:22px;padding:0;border:0;border-radius:5px;
  background:none;color:inherit;opacity:.5;font-size:15px;line-height:1;cursor:pointer}
.dshpa-alert-close:hover{opacity:1;background:color-mix(in srgb,currentColor 14%,transparent)}
.dshpa-alert strong{font-weight:600;color:var(--p-ink)}
.dshpa-alert.error{border-color:color-mix(in srgb,var(--p-danger) 32%,transparent);background:var(--p-danger-tint);color:var(--p-danger)}
.dshpa-alert.error strong{color:var(--p-danger)}
.dshpa-alert.ok{border-color:color-mix(in srgb,var(--p-ok) 30%,transparent);background:color-mix(in srgb,var(--p-ok) 8%,transparent);color:var(--p-ok)}
.dshpa-alert.ok strong{color:var(--p-ok)}
.dshpa-list{margin:6px 0 0;padding-left:16px}
.dshpa-overlay{position:fixed;inset:0;z-index:2000;display:grid;place-items:center;padding:20px;
  background:rgba(11,13,18,.44);background:color-mix(in srgb,#0B0D12 44%,transparent);animation:dshpa-fade .14s ease-out}
.dshpa-dialog{width:min(452px,100%);padding:22px 24px;border:1px solid var(--p-line);border-radius:16px;
  background:var(--p-surface);color:var(--p-ink);box-shadow:0 24px 60px -12px rgba(10,14,22,.35);
  animation:dshpa-pop .16s cubic-bezier(.2,.8,.2,1)}
.dshpa-dialog h3{margin:0 0 6px;font-family:var(--p-display);font-size:17px;font-weight:600;letter-spacing:-.01em}
.dshpa-dialog p{margin:0 0 16px;font-size:13px;line-height:1.6;color:var(--p-ink2)}
.dshpa-input{width:100%;height:38px;padding:0 12px;border:1px solid var(--p-line);border-radius:8px;
  background:var(--p-surface);color:var(--p-ink);font:13px var(--p-mono);letter-spacing:.04em}
.dshpa-input::placeholder{color:var(--p-ink3);font-family:var(--p-font);letter-spacing:0}
.dshpa-input:focus{outline:none;border-color:color-mix(in srgb,var(--p-ink) 40%,var(--p-line));
  box-shadow:0 0 0 3px rgba(20,22,27,.1);box-shadow:0 0 0 3px color-mix(in srgb,var(--p-ink) 10%,transparent)}
.dshpa-dialog-foot{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}
@keyframes dshpa-fade{from{opacity:0}}
@keyframes dshpa-pop{from{opacity:0;transform:translateY(6px) scale(.99)}}
@media (max-width:760px){
  .dshpa-sheet{padding:20px 16px 32px}
  .dshpa-th-group,.dshpa-td-group{display:none}
  .dshpa-head{gap:14px}
}
@media (prefers-reduced-motion:reduce){
  .dshpa-root *{transition:none!important;animation:none!important}
}
`

    /** Sidebar glyph: an archive box with a struck-through lid. */
    function HeaderIcon() {
      return h(
        'svg',
        { viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: 'M4 7h16v3H4z' }),
        h('path', { d: 'M5.5 10v8.2a1.3 1.3 0 0 0 1.3 1.3h10.4a1.3 1.3 0 0 0 1.3-1.3V10' }),
        h('path', { d: 'M9.5 14.2h5' }),
        h('path', { d: 'M3 3l18 18' }),
      )
    }

    /** Main panel: preview, select, confirm, purge, repeat. */
    function Panel() {
      const active = useActiveLocale()
      const L = dictFor(active)
      const t = (key, values) => translate(L, key, values)
      const [state, setState] = useState({ status: 'loading', data: null, error: null })
      const [selected, setSelected] = useState(() => new Set())
      const [confirming, setConfirming] = useState(null)
      const [typed, setTyped] = useState('')
      const [busy, setBusy] = useState(false)
      const [restoring, setRestoring] = useState(false)
      const [revealing, setRevealing] = useState(null)
      const [exporting, setExporting] = useState(null)
      const [importing, setImporting] = useState(false)
      const [importResult, setImportResult] = useState(null)
      const fileInput = useRef(null)
      const [sortKey, setSortKey] = useState('size')
      const [sortDir, setSortDir] = useState('desc')
      const [notice, setNotice] = useState(null)
      const [result, setResult] = useState(null)
      const [actionError, setActionError] = useState(null)
      const mounted = useRef(true)

      useEffect(() => {
        mounted.current = true
        return () => {
          mounted.current = false
        }
      }, [])

      const load = useCallback(async () => {
        setState((current) => ({ ...current, status: current.data ? 'refreshing' : 'loading', error: null }))
        try {
          const payload = await call({ action: 'preview' })
          if (!mounted.current) return
          setState({ status: 'ready', data: payload.preview, error: null })
          setSelected((current) => {
            const alive = new Set(payload.preview.archived.map((row) => row.id))
            const next = new Set()
            for (const id of current) if (alive.has(id)) next.add(id)
            return next
          })
        } catch (error) {
          if (!mounted.current) return
          setState({ status: 'error', data: null, error: error.message })
        }
      }, [])

      useEffect(() => {
        load()
      }, [load])

      const rows = state.data ? state.data.archived : []
      const selectable = useMemo(() => rows.filter((row) => !row.running).map((row) => row.id), [rows])
      const sortedRows = useMemo(() => {
        const factor = sortDir === 'asc' ? 1 : -1
        const value = (row) => (sortKey === 'active' ? (row.lastActiveAt ?? 0) : row.sizeBytes)
        return [...rows].sort((left, right) => (value(left) - value(right)) * factor || left.id.localeCompare(right.id))
      }, [rows, sortKey, sortDir])

      const toggleSort = (key) => {
        if (sortKey === key) {
          setSortDir((current) => (current === 'desc' ? 'asc' : 'desc'))
          return
        }
        setSortKey(key)
        setSortDir('desc')
      }

      const idleIds = useMemo(() => {
        const cutoff = Date.now() - 30 * 86_400_000
        return rows
          .filter((row) => !row.running && typeof row.lastActiveAt === 'number' && row.lastActiveAt < cutoff)
          .map((row) => row.id)
      }, [rows])

      const largeIds = useMemo(
        () => rows.filter((row) => !row.running && row.sizeBytes > 10 * 1024 * 1024).map((row) => row.id),
        [rows],
      )

      const addToSelection = (ids) => {
        if (ids.length === 0) return
        setSelected((current) => new Set([...current, ...ids]))
      }
      const selectedBytes = useMemo(
        () => rows.reduce((total, row) => (selected.has(row.id) ? total + row.sizeBytes : total), 0),
        [rows, selected],
      )

      const toggle = (id) => {
        setSelected((current) => {
          const next = new Set(current)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
      }
      const selectAll = () => setSelected(new Set(selectable))
      const selectNone = () => setSelected(new Set())

      const openConfirm = (ids) => {
        if (ids.length === 0) return
        setTyped('')
        setActionError(null)
        setConfirming(ids)
      }

      const runPurge = async () => {
        const ids = confirming
        setBusy(true)
        setActionError(null)
        try {
          const payload = await call({ action: 'purge', ids })
          if (!mounted.current) return
          setResult(payload.report)
          setConfirming(null)
          setSelected(new Set())
          await load()
        } catch (error) {
          if (mounted.current) setActionError(error.message)
        } finally {
          if (mounted.current) setBusy(false)
        }
      }

      const restoreIds = async (ids) => {
        if (ids.length === 0 || restoring) return
        setRestoring(true)
        setActionError(null)
        setNotice(null)
        try {
          const payload = await call({ action: 'unarchive', ids })
          if (!mounted.current) return
          setNotice({ kind: 'restored', n: payload.report?.restored?.length ?? 0 })
          setSelected(new Set())
          await load()
        } catch (error) {
          if (mounted.current) setActionError(error.message)
        } finally {
          if (mounted.current) setRestoring(false)
        }
      }

      const importFile = async (file) => {
        if (!file || importing) return
        setImporting(true)
        setActionError(null)
        setNotice(null)
        setImportResult(null)
        try {
          const response = await fetch(`${ENDPOINT}/import`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/zip' },
            body: file,
          })
          let payload = null
          try {
            payload = await response.json()
          } catch {
            payload = null
          }
          if (!mounted.current) return
          if (!response.ok || !payload || payload.ok !== true) {
            const code = (payload && payload.code) || 'import-failed'
            const label = L.importCodes[code] || code
            const detail = payload && typeof payload.error === 'string' ? payload.error : ''
            const suffix = detail.length > 0 && !label.includes(detail) ? `（${detail}）` : ''
            setActionError(`${t('importFailed')} — ${label}${suffix}`)
            return
          }
          setImportResult(payload.imported)
          await load()
          // The Host announces the new session, but its disposal also removes it
          // from the client list; re-list so the sidebar shows it immediately.
          const sessions = sessionsService()
          if (sessions !== null && typeof sessions.refresh === 'function') {
            try {
              await sessions.refresh()
            } catch {
              /* a failed re-list only costs the user a manual refresh */
            }
            // The list baseline can land before the import's rows do; one more
            // read a moment later closes that race without polling the sidebar.
            setTimeout(() => {
              sessions.refresh().catch(() => {})
            }, 1200)
          }
        } catch (error) {
          if (mounted.current) setActionError(error.message)
        } finally {
          if (mounted.current) setImporting(false)
        }
      }

      const exportSession = async (row) => {
        if (exporting !== null) return
        setExporting(row.id)
        setActionError(null)
        setNotice(null)
        try {
          const response = await fetch(
            `${EXPORT_ENDPOINT}?sessionId=${encodeURIComponent(row.id)}&includeDescendants=true`,
            { credentials: 'same-origin' },
          )
          if (!response.ok) {
            if (!mounted.current) return
            const reason = response.status === 401 || response.status === 403
              ? 'auth'
              : response.status === 404 ? 'missing' : 'failed'
            setNotice({ kind: 'exportFailed', reason, status: response.status })
            return
          }
          const blob = await response.blob()
          if (!mounted.current) return
          if (blob.size === 0) {
            setNotice({ kind: 'exportFailed', reason: 'empty' })
            return
          }
          const name = downloadName(response.headers.get('content-disposition'), row.id)
          saveBlob(blob, name)
          setNotice({ kind: 'exported', name, size: blob.size })
        } catch {
          if (mounted.current) setNotice({ kind: 'exportFailed', reason: 'network' })
        } finally {
          if (mounted.current) setExporting(null)
        }
      }

      const revealDir = async (row) => {
        if (revealing !== null) return
        setRevealing(row.id)
        setActionError(null)
        setNotice(null)
        try {
          const payload = await call({ action: 'reveal', id: row.id })
          const revealed = (payload && payload.revealed) || {}
          if (!mounted.current) return
          if (revealed.opened === true) {
            setNotice({ kind: 'revealed' })
            return
          }
          const path = revealed.path || row.path
          const copied = await copyText(path)
          if (mounted.current) setNotice({ kind: copied ? 'copied' : 'copyFailed', path })
        } catch (error) {
          if (mounted.current) setActionError(error.message)
        } finally {
          if (mounted.current) setRevealing(null)
        }
      }

      /** Results and notices are transient; errors stay long enough to read. */
      useEffect(() => {
        if (result === null) return undefined
        const timer = setTimeout(() => setResult(null), 8000)
        return () => clearTimeout(timer)
      }, [result])

      useEffect(() => {
        if (notice === null) return undefined
        const timer = setTimeout(() => setNotice(null), 6000)
        return () => clearTimeout(timer)
      }, [notice])

      useEffect(() => {
        if (importResult === null) return undefined
        const timer = setTimeout(() => setImportResult(null), 8000)
        return () => clearTimeout(timer)
      }, [importResult])

      useEffect(() => {
        if (actionError === null) return undefined
        const timer = setTimeout(() => setActionError(null), 15000)
        return () => clearTimeout(timer)
      }, [actionError])

      /** Archiving happens in another view: reload the moment the archive set moves. */
      useEffect(() => subscribeArchiveSet(() => load()), [load])

      /** No timer: reloading when the page becomes visible again is enough. */
      useEffect(() => {
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible') load()
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [load])

      useEffect(() => {
        if (!confirming) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape' && !busy) setConfirming(null)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [confirming, busy])

      const canConfirm = typed.trim().toUpperCase() === L.confirmWord
      const noticeFailed = notice !== null && notice.kind === 'exportFailed'
      const noticeText = (value) => {
        switch (value.kind) {
          case 'restored':
            return t('restoredNotice', { n: value.n })
          case 'revealed':
            return t('revealedNotice')
          case 'copied':
            return t('copiedNotice', { path: value.path })
          case 'copyFailed':
            return t('copyFailedNotice', { path: value.path })
          case 'exported':
            return t('exportedNotice', { name: value.name, size: formatBytes(value.size) })
          default:
            if (value.reason === 'auth') return t('exportAuth')
            if (value.reason === 'missing') return t('exportMissing')
            if (value.reason === 'empty') return t('exportEmpty')
            if (value.reason === 'network') return t('exportNetwork')
            return t('exportFailed', { status: value.status || 0 })
        }
      }
      const totalBytes = state.data ? state.data.totalBytes : 0
      const orphanCount = state.data ? state.data.orphans.length : 0
      const allSelected = selectable.length > 0 && selectable.every((id) => selected.has(id))
      const confirmBytes = selectedBytes || rows
        .filter((row) => confirming && confirming.includes(row.id))
        .reduce((total, row) => total + row.sizeBytes, 0)

      return h(
        'div',
        { className: 'dshpa-root' },
        h('style', null, CSS),
        h(
          'div',
          { className: 'dshpa-sheet' },
          h(
            'header',
            { className: 'dshpa-head' },
            h(
              'div',
              { className: 'dshpa-headtext' },
              h('h2', { className: 'dshpa-title' }, t('title')),
              h('p', { className: 'dshpa-sub' }, t('subtitle')),
            ),
            h(
              'div',
              { className: 'dshpa-actions' },
              h('input', {
                ref: fileInput,
                type: 'file',
                accept: '.zip,application/zip',
                style: { display: 'none' },
                onChange: (event) => {
                  const file = event.target.files && event.target.files[0]
                  event.target.value = ''
                  importFile(file)
                },
              }),
              h('button', {
                type: 'button',
                className: 'dshpa-btn',
                title: t('importHint'),
                disabled: busy || importing,
                onClick: () => {
                  if (fileInput.current) fileInput.current.click()
                },
              }, importing ? t('importing') : t('import')),
              h('button', { type: 'button', className: 'dshpa-btn', onClick: load, disabled: busy }, t('refresh')),
              h('button', {
                type: 'button',
                className: 'dshpa-btn',
                disabled: busy || restoring || selected.size === 0,
                onClick: () => restoreIds([...selected]),
              }, `${t('restoreSelected')} (${selected.size})`),
            ),
          ),

          result
            ? h(
              'div',
              { className: 'dshpa-alert ok' },
              h('button', {
                type: 'button',
                className: 'dshpa-alert-close',
                'aria-label': t('dismiss'),
                onClick: () => setResult(null),
              }, '×'),
              h('strong', null, t('resultTitle')),
              h(
                'ul',
                { className: 'dshpa-list' },
                h('li', null, t('resultRemoved', { n: result.removed.length, size: formatBytes(result.freedBytes) })),
                result.removedOrphans > 0 ? h('li', null, t('resultOrphans', { n: result.removedOrphans })) : null,
                result.skipped.length > 0
                  ? h('li', null, `${t('resultSkipped', { n: result.skipped.length })}: ${
                    result.skipped.map((item) => `${item.id.slice(0, 22)}… (${L.reasons[item.reason] || item.reason})`).join(', ')}`)
                  : null,
              ),
              result.warnings.length > 0
                ? h(
                  'details',
                  null,
                  h('summary', null, t('warnings')),
                  h('ul', { className: 'dshpa-list' }, result.warnings.map((warning, index) => h('li', { key: index }, warning))),
                )
                : null,
            )
            : null,

          actionError
            ? h(
              'div',
              { className: 'dshpa-alert error' },
              h('button', {
                type: 'button',
                className: 'dshpa-alert-close',
                'aria-label': t('dismiss'),
                onClick: () => setActionError(null),
              }, '×'),
              h('strong', null, t('errorTitle')),
              ` — ${actionError}`,
            )
            : null,
          notice
            ? h(
              'div',
              { className: `dshpa-alert ${noticeFailed ? 'error' : 'ok'}` },
              h('button', {
                type: 'button',
                className: 'dshpa-alert-close',
                'aria-label': t('dismiss'),
                onClick: () => setNotice(null),
              }, '×'),
              noticeText(notice),
            )
            : null,

          importResult
            ? h(
              'div',
              { className: 'dshpa-alert ok' },
              h('button', {
                type: 'button',
                className: 'dshpa-alert-close',
                'aria-label': t('dismiss'),
                onClick: () => setImportResult(null),
              }, '×'),
              h('strong', null, t('importedTitle')),
              h(
                'ul',
                { className: 'dshpa-list' },
                h('li', null, t('importedBody', { id: importResult.id })),
                h('li', null, t('importedStats', {
                  events: importResult.events,
                  saved: importResult.attachments ? importResult.attachments.saved : 0,
                })),
                importResult.warnings && importResult.warnings.length > 0
                  ? h('li', null, importResult.warnings
                    .map((warning) => (warning.reason === 'subagents-skipped'
                      ? t('importedSubagents', { n: warning.count })
                      : `${warning.name}（${warning.reason}）`))
                    .join('；'))
                  : null,
              ),
            )
            : null,

          state.status === 'loading' ? h('div', { className: 'dshpa-empty' }, t('loading')) : null,

          state.status === 'error'
            ? h('div', { className: 'dshpa-alert error' }, h('strong', null, t('errorTitle')), ` — ${state.error}`)
            : null,

          state.status !== 'loading' && state.status !== 'error'
            ? h(
              'section',
              null,
              rows.length === 0
                ? h(
                  'div',
                  { className: 'dshpa-empty' },
                  h('strong', null, t('empty')),
                  h('span', null, t('emptyHint')),
                )
                : [
                  h(
                    'div',
                    { key: 'meta', className: 'dshpa-meta' },
                    h(
                      'div',
                      { className: 'dshpa-meta-left' },
                      h('span', null, t('metaTotal', { n: rows.length, size: formatBytes(totalBytes) })),
                      h(
                        'div',
                        { className: 'dshpa-quick' },
                        h('span', { className: 'dshpa-quick-label' }, t('quickLabel')),
                        h('button', {
                          type: 'button',
                          className: 'dshpa-chip',
                          title: t('quickOldHint'),
                          disabled: busy || idleIds.length === 0,
                          onClick: () => addToSelection(idleIds),
                        }, `${t('quickOld')} (${idleIds.length})`),
                        h('button', {
                          type: 'button',
                          className: 'dshpa-chip',
                          title: t('quickLargeHint'),
                          disabled: busy || largeIds.length === 0,
                          onClick: () => addToSelection(largeIds),
                        }, `${t('quickLarge')} (${largeIds.length})`),
                      ),
                    ),
                    selected.size > 0
                      ? h('span', { className: 'dshpa-meta-sel' }, t('metaSelected', { n: selected.size, size: formatBytes(selectedBytes) }))
                      : null,
                  ),
                  h(
                    'table',
                    { key: 'table', className: 'dshpa-table' },
                    h(
                      'colgroup',
                      null,
                      h('col', { style: { width: 40 } }),
                      h('col', null),
                      h('col', { style: { width: '24%' } }),
                      h('col', { style: { width: 104 } }),
                      h('col', { style: { width: 92 } }),
                      h('col', { style: { width: 92 } }),
                      h('col', { style: { width: 116 } }),
                    ),
                    h(
                      'thead',
                      null,
                      h(
                        'tr',
                        null,
                        h(
                          'th',
                          { className: 'dshpa-th-check' },
                          h('input', {
                            type: 'checkbox',
                            className: 'dshpa-box',
                            checked: allSelected,
                            disabled: busy || selectable.length === 0,
                            onChange: () => (allSelected ? selectNone() : selectAll()),
                            'aria-label': t('selectAllLabel'),
                          }),
                        ),
                        h('th', null, t('columnSession')),
                        h('th', { className: 'dshpa-th-group' }, t('columnGroup')),
                        h(
                          'th',
                          { className: 'dshpa-th-active', 'aria-sort': sortKey === 'active' ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none' },
                          h('button', {
                            type: 'button',
                            className: 'dshpa-sort',
                            'aria-label': t('sortByActive'),
                            onClick: () => toggleSort('active'),
                          }, t('columnActive'), h('span', { className: 'dshpa-sort-mark' }, sortKey === 'active' ? (sortDir === 'desc' ? '↓' : '↑') : '')),
                        ),
                        h(
                          'th',
                          { className: 'dshpa-th-num', 'aria-sort': sortKey === 'size' ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none' },
                          h('button', {
                            type: 'button',
                            className: 'dshpa-sort',
                            'aria-label': t('sortBySize'),
                            onClick: () => toggleSort('size'),
                          }, t('columnSize'), h('span', { className: 'dshpa-sort-mark' }, sortKey === 'size' ? (sortDir === 'desc' ? '↓' : '↑') : '')),
                        ),
                        h('th', null, t('columnStatus')),
                        h('th', { className: 'dshpa-th-action' }, t('columnActions')),
                      ),
                    ),
                    h(
                      'tbody',
                      null,
                      sortedRows.map((row) => h(
                        'tr',
                        { key: row.id, className: selected.has(row.id) ? 'is-selected' : undefined },
                        h(
                          'td',
                          { className: 'dshpa-td-check' },
                          h('input', {
                            type: 'checkbox',
                            className: 'dshpa-box',
                            checked: selected.has(row.id),
                            disabled: busy || row.running,
                            onChange: () => toggle(row.id),
                            'aria-label': row.id,
                          }),
                        ),
                        h(
                          'td',
                          null,
                          h(
                            'div',
                            { className: 'dshpa-cell' },
                            h(
                              'span',
                              { className: 'dshpa-cell-title', title: row.title || t('untitled') },
                              row.title || t('untitled'),
                            ),
                            h('span', { className: 'dshpa-cell-id', title: row.path }, row.id),
                          ),
                        ),
                        h(
                          'td',
                          { className: 'dshpa-td-group' },
                          h('button', {
                            type: 'button',
                            className: 'dshpa-dir',
                            title: t('dirHint'),
                            disabled: busy || revealing === row.id,
                            onClick: () => revealDir(row),
                          }, row.group),
                        ),
                        h(
                          'td',
                          { className: 'dshpa-td-active' },
                          h(
                            'span',
                            { title: typeof row.lastActiveAt === 'number' ? new Date(row.lastActiveAt).toLocaleString(active || undefined) : t('activeHint') },
                            formatRelative(row.lastActiveAt, active),
                          ),
                        ),
                        h('td', { className: 'dshpa-td-num' }, formatBytes(row.sizeBytes)),
                        h(
                          'td',
                          null,
                          h(
                            'span',
                            { className: `dshpa-state ${row.running ? 'warn' : 'ok'}` },
                            h('i', { className: 'dshpa-dot', 'aria-hidden': true }),
                            row.running ? t('statusRunning') : t('statusReady'),
                          ),
                        ),
                        h(
                          'td',
                          { className: 'dshpa-td-action' },
                          h(
                            'div',
                            { className: 'dshpa-row-actions' },
                            h('button', {
                              type: 'button',
                              className: 'dshpa-link',
                              disabled: busy || exporting !== null,
                              onClick: () => exportSession(row),
                            }, t('export')),
                            h('button', {
                              type: 'button',
                              className: 'dshpa-link',
                              disabled: busy || restoring,
                              onClick: () => restoreIds([row.id]),
                            }, t('restore')),
                          ),
                        ),
                      )),
                    ),
                  ),
                ],
              orphanCount > 0
                ? h('div', { className: 'dshpa-note' }, t('orphanNotice', { n: orphanCount }))
                : null,
              rows.length > 0
                ? h(
                  'div',
                  { className: 'dshpa-foot' },
                  h('span', { className: 'dshpa-foot-hint' }, t('footHint')),
                  h('button', {
                    type: 'button',
                    className: 'dshpa-btn danger',
                    disabled: busy || selectable.length === 0,
                    onClick: () => openConfirm(selected.size > 0 ? [...selected] : selectable),
                  }, selected.size > 0
                    ? t('deleteScopeSelected', { n: selected.size })
                    : t('deleteScopeAll', { n: selectable.length })),
                )
                : null,
            )
            : null,

          confirming
            ? h(
              'div',
              {
                className: 'dshpa-overlay',
                role: 'presentation',
                onMouseDown: (event) => {
                  if (event.target === event.currentTarget && !busy) setConfirming(null)
                },
              },
              h(
                'div',
                { className: 'dshpa-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dshpa-confirm-title' },
                h('h3', { id: 'dshpa-confirm-title' }, t('confirmTitle', { n: confirming.length })),
                h('p', null, t('confirmBody', { size: formatBytes(confirmBytes) })),
                h('input', {
                  type: 'text',
                  className: 'dshpa-input',
                  value: typed,
                  placeholder: t('confirmHint'),
                  autoFocus: true,
                  disabled: busy,
                  onChange: (event) => setTyped(event.target.value),
                }),
                h(
                  'div',
                  { className: 'dshpa-dialog-foot' },
                  h('button', { type: 'button', className: 'dshpa-btn', disabled: busy, onClick: () => setConfirming(null) }, t('cancel')),
                  h('button', {
                    type: 'button',
                    className: 'dshpa-btn danger',
                    disabled: busy || !canConfirm,
                    onClick: runPurge,
                  }, busy ? t('working') : t('confirm')),
                ),
              ),
            )
            : null,
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        try {
          localeFace = (ctx && (typeof ctx.get === 'function' ? ctx.get('locale') : ctx.locale)) || null
        } catch {
          /* locale is optional; the panel falls back to the browser language */
          localeFace = null
        }
        clientCtx = ctx || null
        const slots = ctx && ctx.slots
        if (!slots || typeof slots.inject !== 'function' || typeof slots.register !== 'function') return
        const register = () => {
          const disposers = []
          disposers.push(slots.inject('sidebar.panellist', () => slots.register({
            name: 'sidebar.panellist',
            id: 'purge-archived',
            order: 74,
            label: () => translate(dictFor(readLocale()), 'title'),
          }, HeaderIcon)))
          disposers.push(slots.inject('main', () => slots.register({
            name: 'main',
            key: 'purge-archived',
          }, Panel)))
          return () => {
            for (const dispose of disposers.reverse()) {
              if (typeof dispose === 'function') dispose()
            }
          }
        }
        if (typeof ctx.effect === 'function') ctx.effect(register, 'purge-archived: panel registrations')
        else register()
      },
    }
  },
})
