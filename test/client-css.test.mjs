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
    'a bare `.dshpa-dialog input` rule restyles the checkbox and breaks the dialog',
  )
  assert.match(source, /\.dshpa-input\{/)
  assert.match(source, /\.dshpa-check\{/)
})

test('the force checkbox keeps an explicit size', () => {
  const rule = source.match(/\.dshpa-check\{([^}]*)\}/)?.[1] ?? ''
  assert.match(rule, /width:14px/)
  assert.match(rule, /height:14px/)
  assert.match(rule, /flex:0 0 auto/)
})

test('the dialog separates the warning paragraph from the checkbox label', () => {
  assert.match(source, /className: 'dshpa-alert' \}, t\('openWarning'/)
  assert.match(source, /className: 'dshpa-check'/)
  assert.match(source, /className: 'dshpa-input'/)
})

test('copy follows the DSH locale service and keeps a fallback', () => {
  assert.match(source, /ctx\.get\('locale'\)/)
  assert.match(source, /React\.useSyncExternalStore/)
  assert.match(source, /translate\(dictFor\(readLocale\(\)\), 'title'\)/)
})
