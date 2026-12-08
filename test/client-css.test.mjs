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
