/**
 * dsh-purge-archived · Client half.
 *
 * Registers a sidebar entry and a full-width panel. Everything the panel
 * shows comes from the Host route `/api/purge-archived`; the Client never
 * touches files, and it never decides what is deletable — the Host re-checks
 * every identifier and returns skip reasons.
 */
window.__ModuleLoader__.load({
  id: 'dsh-purge-archived',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useState, useCallback, useRef } = React

    const ENDPOINT = '/api/purge-archived'

    const ZH = {
      title: '归档会话清理',
      subtitle: '删除归档会话的日志与全部指针以释放磁盘空间。删除不可逆，附件不会被回收。',
      refresh: '刷新',
      selectAll: '全选',
      selectNone: '取消选择',
      deleteSelected: '彻底删除所选',
      deleteAll: '彻底删除全部归档',
      restore: '还原',
      restoreSelected: '还原所选',
      restoredNotice: '已还原 {n} 个会话',
      columnActions: '操作',
      empty: '没有归档会话',
      emptyHint: '在会话列表里归档的会话会出现在这里。',
      loading: '正在读取归档会话…',
      columnSession: '会话',
      untitled: '未命名',
      columnGroup: '工作目录',
      columnSize: '占用',
      columnStatus: '状态',
      statusReady: '可删除',
      statusRunning: '运行中',
      openHint: '仍在一个界面中打开',
      openHintTitle: '该会话仍被一个界面保留；删除后那个界面可能报错。',
      selection: '已选 {n} 个，合计 {size}',
      confirmTitle: '彻底删除 {n} 个归档会话？',
      confirmBody: '将删除 {size} 的会话日志，并从归档、置顶与工作区成员中移除。此操作不可恢复。',
      openWarning: '其中 {n} 个会话仍在一个标签页中打开；删除后该标签页可能报错。',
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
        open: '仍打开',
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
      subtitle: 'Delete archived session logs and every pointer to them to reclaim disk. Deletion is permanent; attachments are not reclaimed.',
      refresh: 'Refresh',
      selectAll: 'Select all',
      selectNone: 'Clear selection',
      deleteSelected: 'Delete selected',
      deleteAll: 'Delete all archived',
      restore: 'Restore',
      restoreSelected: 'Restore selected',
      restoredNotice: 'Restored {n} session(s)',
      columnActions: 'Actions',
      empty: 'No archived sessions',
      emptyHint: 'Sessions you archive from the session list appear here.',
      loading: 'Reading archived sessions…',
      columnSession: 'Session',
      untitled: 'Untitled',
      columnGroup: 'Directory',
      columnSize: 'Size',
      columnStatus: 'State',
      statusReady: 'Deletable',
      statusRunning: 'Running',
      openHint: 'Still open in a view',
      openHintTitle: 'A view still retains this session; it may error after deletion.',
      selection: '{n} selected, {size} total',
      confirmTitle: 'Permanently delete {n} archived session(s)?',
      confirmBody: 'This removes {size} of session logs and clears archive, pin and workspace membership entries. It cannot be undone.',
      openWarning: '{n} of them are still open in a tab; that tab may error after deletion.',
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
        open: 'still open',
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
.dshpa-root{display:flex;flex-direction:column;gap:14px;padding:22px;box-sizing:border-box;height:100%;overflow:auto;
  color:var(--dsw-alias-text-primary,#1f2430);font:14px/1.55 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.dshpa-root *{box-sizing:border-box}
.dshpa-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
.dshpa-title{margin:0;font-size:19px;font-weight:650;letter-spacing:-.2px}
.dshpa-sub{margin:6px 0 0;font-size:12px;color:var(--dsw-alias-text-secondary,#6b7280);max-width:720px}
.dshpa-actions{display:flex;gap:8px;flex-wrap:wrap}
.dshpa-btn{appearance:none;border:1px solid var(--dsw-alias-border-default,#dce0e8);background:var(--dsw-alias-bg-primary,#fff);
  color:inherit;border-radius:8px;padding:7px 13px;font:inherit;font-size:13px;cursor:pointer;transition:background .15s,border-color .15s}
.dshpa-btn:hover:not(:disabled){border-color:var(--dsw-alias-border-strong,#b9c0cc)}
.dshpa-btn:disabled{opacity:.45;cursor:default}
.dshpa-btn.primary{background:#2563eb;border-color:#2563eb;color:#fff}
.dshpa-btn.primary:hover:not(:disabled){background:#1d4fd7}
.dshpa-btn.danger{background:#dc2626;border-color:#dc2626;color:#fff}
.dshpa-btn.danger:hover:not(:disabled){background:#b91c1c}
.dshpa-linkbtn{appearance:none;border:0;background:none;color:#2563eb;font:inherit;font-size:12.5px;cursor:pointer;padding:3px 6px;border-radius:6px}
.dshpa-linkbtn:hover:not(:disabled){background:#eef3ff}
.dshpa-linkbtn:disabled{opacity:.45;cursor:default}
.dshpa-card{border:1px solid var(--dsw-alias-border-default,#e3e7ee);border-radius:12px;background:var(--dsw-alias-bg-primary,#fff);overflow:hidden}
.dshpa-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 14px;border-bottom:1px solid var(--dsw-alias-border-default,#eceff4);
  font-size:12px;color:var(--dsw-alias-text-secondary,#6b7280);flex-wrap:wrap}
.dshpa-table{width:100%;border-collapse:collapse;font-size:13px}
.dshpa-table th{text-align:left;font-weight:600;font-size:11px;letter-spacing:.03em;text-transform:uppercase;
  color:var(--dsw-alias-text-tertiary,#8b93a1);padding:9px 14px;border-bottom:1px solid var(--dsw-alias-border-default,#eceff4)}
.dshpa-table td{padding:10px 14px;border-bottom:1px solid var(--dsw-alias-border-subtle,#f2f4f7);vertical-align:middle}
.dshpa-table tr:last-child td{border-bottom:none}
.dshpa-table tr.selected{background:color-mix(in srgb, #2563eb 7%, transparent)}
.dshpa-id{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
.dshpa-cell{display:flex;flex-direction:column;gap:2px;min-width:0}
.dshpa-cell-title{font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshpa-cell-id{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-text-tertiary,#8b93a1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshpa-cell-hint{font-size:11px;color:var(--dsw-alias-text-secondary,#6b7280);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshpa-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;line-height:1.6;white-space:nowrap}
.dshpa-badge.ok{background:#e8f5ec;color:#1a7f45}
.dshpa-badge.warn{background:#fdf0e6;color:#a45b12}
.dshpa-badge.info{background:#eaf1ff;color:#2f5bd0}
.dshpa-empty{padding:52px 20px;text-align:center;color:var(--dsw-alias-text-secondary,#6b7280)}
.dshpa-empty strong{display:block;font-size:14px;color:var(--dsw-alias-text-primary,#1f2430);margin-bottom:6px}
.dshpa-note{padding:10px 14px;font-size:12px;color:var(--dsw-alias-text-secondary,#6b7280);border-top:1px solid var(--dsw-alias-border-default,#eceff4)}
.dshpa-alert{padding:11px 14px;border-radius:10px;font-size:12.5px;border:1px solid #f0d3ae;background:#fdf6ec;color:#8a5a1c}
.dshpa-alert.error{border-color:#f2c2c2;background:#fdf1f1;color:#a12d2d}
.dshpa-alert.ok{border-color:#bfe3cb;background:#effaf3;color:#177a43}
.dshpa-list{margin:6px 0 0;padding-left:16px}
.dshpa-overlay{position:fixed;inset:0;background:rgba(15,20,30,.45);display:grid;place-items:center;z-index:2000;padding:20px}
.dshpa-dialog{width:min(480px,100%);background:var(--dsw-alias-bg-primary,#fff);border-radius:14px;padding:20px 22px;
  box-shadow:0 20px 50px rgba(10,15,25,.3);color:var(--dsw-alias-text-primary,#1f2430)}
.dshpa-dialog h3{margin:0 0 8px;font-size:16px}
.dshpa-dialog p{margin:0 0 14px;font-size:13px;color:var(--dsw-alias-text-secondary,#6b7280)}
.dshpa-dialog .dshpa-alert{margin:0 0 12px}
.dshpa-input{width:100%;padding:8px 11px;border:1px solid var(--dsw-alias-border-default,#dce0e8);border-radius:8px;
  font:inherit;font-size:13px;background:var(--dsw-alias-bg-secondary,#fbfcfe);color:inherit}
.dshpa-dialog-foot{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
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

      const confirmingRows = confirming ? rows.filter((row) => confirming.includes(row.id)) : []
      const openCount = confirmingRows.filter((row) => row.open).length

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
          setNotice(payload.report?.restored?.length ?? 0)
          setSelected(new Set())
          await load()
        } catch (error) {
          if (mounted.current) setActionError(error.message)
        } finally {
          if (mounted.current) setRestoring(false)
        }
      }

      useEffect(() => {
        if (!confirming) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape' && !busy) setConfirming(null)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [confirming, busy])

      const canConfirm = typed.trim().toUpperCase() === L.confirmWord

      return h(
        'div',
        { className: 'dshpa-root' },
        h('style', null, CSS),
        h(
          'header',
          { className: 'dshpa-head' },
          h(
            'div',
            null,
            h('h2', { className: 'dshpa-title' }, t('title')),
            h('p', { className: 'dshpa-sub' }, t('subtitle')),
          ),
          h(
            'div',
            { className: 'dshpa-actions' },
            h('button', { type: 'button', className: 'dshpa-btn', onClick: load, disabled: busy }, t('refresh')),
            h('button', { type: 'button', className: 'dshpa-btn', onClick: selectAll, disabled: busy || selectable.length === 0 },
              t('selectAll')),
            h('button', { type: 'button', className: 'dshpa-btn', onClick: selectNone, disabled: busy || selected.size === 0 },
              t('selectNone')),
            h('button', {
              type: 'button',
              className: 'dshpa-btn',
              disabled: busy || restoring || selected.size === 0,
              onClick: () => restoreIds([...selected]),
            }, `${t('restoreSelected')} (${selected.size})`),
            h('button', {
              type: 'button',
              className: 'dshpa-btn danger',
              disabled: busy || selected.size === 0,
              onClick: () => openConfirm([...selected]),
            }, `${t('deleteSelected')} (${selected.size})`),
          ),
        ),

        result
          ? h(
            'div',
            { className: 'dshpa-alert ok' },
            h('strong', null, t('resultTitle')),
            h(
              'ul',
              { className: 'dshpa-list' },
              h('li', null, t('resultRemoved', { n: result.removed.length, size: formatBytes(result.freedBytes) })),
              result.removedOrphans > 0 ? h('li', null, t('resultOrphans', { n: result.removedOrphans })) : null,
              result.skipped.length > 0
                ? h('li', null, `${t('resultSkipped', { n: result.skipped.length })}：${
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

        actionError ? h('div', { className: 'dshpa-alert error' }, h('strong', null, t('errorTitle')), ` — ${actionError}`) : null,
        notice !== null
          ? h('div', { className: 'dshpa-alert ok' }, t('restoredNotice', { n: notice }))
          : null,

        state.status === 'loading' ? h('div', { className: 'dshpa-empty' }, t('loading')) : null,

        state.status === 'error'
          ? h('div', { className: 'dshpa-alert error' }, h('strong', null, t('errorTitle')), ` — ${state.error}`)
          : null,

        state.status !== 'loading' && state.status !== 'error'
          ? h(
            'section',
            { className: 'dshpa-card' },
            h(
              'div',
              { className: 'dshpa-bar' },
              h('span', null, t('selection', { n: selected.size, size: formatBytes(selectedBytes) })),
              h('span', null, `${rows.length} / ${formatBytes(state.data.totalBytes)}`),
            ),
            rows.length === 0
              ? h(
                'div',
                { className: 'dshpa-empty' },
                h('strong', null, t('empty')),
                h('span', null, t('emptyHint')),
              )
              : h(
                'table',
                { className: 'dshpa-table' },
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    h('th', { style: { width: 34 } }, ''),
                    h('th', null, t('columnSession')),
                    h('th', null, t('columnGroup')),
                    h('th', { style: { width: 96 } }, t('columnSize')),
                    h('th', { style: { width: 110 } }, t('columnStatus')),
                    h('th', { style: { width: 72 } }, t('columnActions')),
                  ),
                ),
                h(
                  'tbody',
                  null,
                  rows.map((row) => h(
                    'tr',
                    { key: row.id, className: selected.has(row.id) ? 'selected' : undefined },
                    h(
                      'td',
                      null,
                      h('input', {
                        type: 'checkbox',
                        checked: selected.has(row.id),
                        disabled: busy || row.live,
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
                        row.open
                          ? h('span', { className: 'dshpa-cell-hint', title: t('openHintTitle') }, t('openHint'))
                          : null,
                      ),
                    ),
                    h('td', null, h('span', { className: 'dshpa-id' }, row.group)),
                    h('td', null, formatBytes(row.sizeBytes)),
                    h(
                      'td',
                      null,
                      h(
                        'span',
                        { className: `dshpa-badge ${row.running ? 'warn' : 'ok'}` },
                        row.running ? t('statusRunning') : t('statusReady'),
                      ),
                    ),
                    h(
                      'td',
                      null,
                      h('button', {
                        type: 'button',
                        className: 'dshpa-linkbtn',
                        disabled: busy || restoring,
                        onClick: () => restoreIds([row.id]),
                      }, t('restore')),
                    ),
                  )),
                ),
              ),
            state.data && state.data.orphans.length > 0
              ? h('div', { className: 'dshpa-note' }, t('orphanNotice', { n: state.data.orphans.length }))
              : null,
            h(
              'div',
              { className: 'dshpa-bar' },
              h('span', null, ''),
              h('button', {
                type: 'button',
                className: 'dshpa-btn danger',
                disabled: busy || rows.length === 0,
                onClick: () => openConfirm(rows.filter((row) => !row.running).map((row) => row.id)),
              }, t('deleteAll')),
            ),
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
              h('p', null, t('confirmBody', { size: formatBytes(selectedBytes || rows.filter((row) => confirming.includes(row.id)).reduce((total, row) => total + row.sizeBytes, 0)) })),
              openCount > 0 ? h('div', { className: 'dshpa-alert' }, t('openWarning', { n: openCount })) : null,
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
