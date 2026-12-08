import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

/**
 * Regression guard for the v0.2.0 dialog bug: a `.dshpa-dialog input` rule
 * matched the force checkbox, whose `width:100%` squeezed the warning text.
 * Controls keep their own classes so no element selector can restyle both.
 */
test('dialog styles are scoped by class rather than by element type', () => {
  assert.equal(
    /\.dshpa-dialog\s+input\s*\{/.test(source),
    false,
    'a bare `.dshpa-dialog input` rule restyles every input in the dialog',
  )
  assert.match(source, /\.dshpa-input\{/)
})

test('the dialog keeps a classed text input and no retention warning', () => {
  assert.match(source, /className: 'dshpa-input'/)
  assert.equal(source.includes('openWarning'), false)
})

test('the force checkbox is gone with the open gate', () => {
  assert.equal(/dshpa-check/.test(source), false)
  assert.equal(/forceLabel/.test(source), false)
  assert.equal(/action: 'purge', ids, force/.test(source), false)
})

test('a session row shows its title above the id', () => {
  assert.match(source, /className: 'dshpa-cell-title'/)
  assert.match(source, /className: 'dshpa-cell-id'/)
  assert.match(source, /untitled: '未命名'/)
  assert.match(source, /row\.title \|\| t\('untitled'\)/)
})

test('the state column only carries actionable states', () => {
  assert.equal(source.includes('statusOpen'), false, 'open must not be a state label')
  assert.equal(source.includes("row.open ? t('statusOpen')"), false)
  assert.equal(source.includes("row.running ? 'warn' : 'ok'"), true, 'the badge follows running only')
})

test('retention is not surfaced in the list or the dialog', () => {
  assert.equal(source.includes('dshpa-cell-hint'), false)
  assert.equal(source.includes('openHint'), false)
  assert.equal(source.includes('openWarning'), false)
  assert.equal(source.includes('openCount'), false)
})

test('copy follows the DSH locale service and keeps a fallback', () => {
  assert.match(source, /ctx\.get\('locale'\)/)
  assert.match(source, /React\.useSyncExternalStore/)
  assert.match(source, /translate\(dictFor\(readLocale\(\)\), 'title'\)/)
})

test('one delete action whose scope follows the selection', () => {
  assert.match(source, /openConfirm\(selected\.size > 0 \? \[\.\.\.selected\] : selectable\)/)
  assert.equal(source.includes("t('deleteScopeSelected'"), true)
  assert.equal(source.includes("t('deleteScopeAll'"), true)
  assert.equal(source.includes('allSelected ? selectNone() : selectAll()'), true)
  assert.equal(source.includes('dshpa-box'), true)
})

test('export downloads the host archive with descendants', () => {
  assert.equal(source.includes("const EXPORT_ENDPOINT = '/api/session.export'"), true)
  assert.equal(source.includes('includeDescendants=true'), true)
  assert.equal(source.includes("credentials: 'same-origin'"), true)
  assert.equal(source.includes('exportSession(row)'), true)
  assert.equal(source.includes('function downloadName('), true)
  assert.equal(source.includes('function saveBlob('), true)
})

test('export failures are classified and never silent', () => {
  for (const key of ['exportAuth', 'exportMissing', 'exportEmpty', 'exportNetwork', 'exportFailed']) {
    assert.equal(source.includes(`t('${key}'`), true, `${key} is not rendered`)
  }
  assert.equal(source.includes("kind: 'exportFailed'"), true)
  assert.equal(source.includes("noticeFailed ? 'error' : 'ok'"), true)
})

test('export is not a gate on deletion', () => {
  const dialog = source.slice(source.indexOf("className: 'dshpa-dialog'"), source.indexOf('dshpa-dialog-foot'))
  assert.equal(/export/i.test(dialog), false, 'the confirmation dialog must stay free of export copy')
})

test('the list carries last activity and lets it sort', () => {
  assert.equal(source.includes("columnActive: '最后活跃'"), true)
  assert.equal(source.includes('formatRelative(row.lastActiveAt, active)'), true)
  assert.equal(source.includes("toggleSort('active')"), true)
  assert.equal(source.includes("toggleSort('size')"), true)
  assert.equal(source.includes('sortedRows.map'), true)
  assert.equal(source.includes('lastActiveAt'), true)
})

test('quick selects cover idle and large sessions', () => {
  assert.equal(source.includes("t('quickOld')"), true)
  assert.equal(source.includes("t('quickLarge')"), true)
  assert.equal(source.includes('30 * 86_400_000'), true)
  assert.equal(source.includes('10 * 1024 * 1024'), true)
  assert.equal(source.includes('addToSelection(idleIds)'), true)
  assert.equal(source.includes('addToSelection(largeIds)'), true)
})

test('the panel can import an exported archive', () => {
  assert.equal(source.includes('${ENDPOINT}/import'), true)
  assert.equal(source.includes("type: 'file'"), true)
  assert.equal(source.includes("accept: '.zip,application/zip'"), true)
  assert.equal(source.includes('importFile(file)'), true)
  assert.equal(source.includes('L.importCodes[code]'), true)
  assert.equal(source.includes("t('importedStats'"), true)
})

test('the panel refreshes itself and re-lists after an import', () => {
  assert.equal(source.includes('setInterval('), false, 'no timer may remain')
  assert.equal(source.includes("addEventListener('visibilitychange'"), true)
  assert.equal(source.includes("document.visibilityState === 'visible'"), true)
  assert.equal(source.includes('sessionsService()'), true)
  assert.equal(source.includes('subscribeArchiveSet('), true)
  assert.equal(source.includes("clientCtx.get('workspaces')"), true)
  assert.equal(source.includes('sessions.refresh()'), true)
  assert.equal(source.includes("clientCtx.get('sessions')"), true)
})

test('notices dismiss themselves and can be closed', () => {
  assert.equal(source.includes('setResult(null), 8000'), true)
  assert.equal(source.includes('setNotice(null), 6000'), true)
  assert.equal(source.includes('setImportResult(null), 8000'), true)
  assert.equal(source.includes('setActionError(null), 15000'), true)
  assert.equal(source.includes('dshpa-alert-close'), true)
  assert.equal(source.includes("t('dismiss')"), true)
})

test('the client bundle id matches the package name', async () => {
  const { readFile } = await import('node:fs/promises')
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(source.includes(`id: '${pkg.name}'`), true, `client.js must register "${pkg.name}"`)
})

test('the panel title matches the plugin metadata', async () => {
  const { readFile } = await import('node:fs/promises')
  for (const [file, locale] of [['../locale/zh.json', 'ZH'], ['../locale/en.json', 'EN']]) {
    const meta = JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'))
    assert.equal(source.includes(`title: '${meta.meta.title}'`), true, `${locale} title drifted from ${file}`)
  }
})
