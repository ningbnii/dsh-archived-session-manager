import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync } from 'node:zlib'
import { openZip, crc32, assertSafeName, ZipError, ZIP_LIMITS } from '../lib/zip.js'

/** Build a ZIP from literal entries; `method: 8` deflates, anything else stores. */
function buildZip(files) {
  const chunks = []
  const central = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8')
    const data = Buffer.from(file.data)
    const method = file.method === 8 ? 8 : 0
    const body = method === 8 ? deflateRawSync(data) : data
    const checksum = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    chunks.push(local, name, body)

    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(20, 4)
    entry.writeUInt16LE(20, 6)
    entry.writeUInt16LE(method, 10)
    entry.writeUInt32LE(checksum, 16)
    entry.writeUInt32LE(body.length, 20)
    entry.writeUInt32LE(data.length, 24)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(offset, 42)
    central.push(entry, name)
    offset += local.length + name.length + body.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...chunks, directory, end])
}

test('reads stored and deflated entries', () => {
  const zip = openZip(buildZip([
    { name: 'session.v4.jsonl', data: '{"a":1}\n{"b":2}\n', method: 8 },
    { name: 'media/abc.png', data: 'PNGDATA', method: 0 },
  ]))
  assert.deepEqual(zip.entries.map((entry) => entry.name), ['session.v4.jsonl', 'media/abc.png'])
  assert.equal(zip.read('session.v4.jsonl').toString('utf8'), '{"a":1}\n{"b":2}\n')
  assert.equal(zip.read('media/abc.png').toString('utf8'), 'PNGDATA')
  assert.equal(zip.has('missing'), false)
})

test('rejects traversing and absolute names', () => {
  const evil = buildZip([{ name: '../escape.txt', data: 'x' }])
  assert.throws(() => openZip(evil), (error) => error instanceof ZipError && error.code === 'unsafe-entry')
  const absolute = buildZip([{ name: '/etc/passwd', data: 'x' }])
  assert.throws(() => openZip(absolute), (error) => error.code === 'unsafe-entry')
  assert.throws(() => assertSafeName('a\\b'), (error) => error.code === 'unsafe-entry')
  assert.throws(() => assertSafeName('C:/x'), (error) => error.code === 'unsafe-entry')
  assert.equal(assertSafeName('subagents/id/session.jsonl'), 'subagents/id/session.jsonl')
})

test('rejects a tampered payload', () => {
  const zip = buildZip([{ name: 'a.txt', data: 'hello world' }])
  const copy = Buffer.from(zip)
  const payload = copy.indexOf(Buffer.from('hello world'))
  copy[payload] = 'H'.charCodeAt(0)
  const opened = openZip(copy)
  assert.throws(() => opened.read('a.txt'), (error) => error.code === 'corrupt-entry')
})

test('rejects bytes that are not a zip', () => {
  assert.throws(() => openZip(Buffer.from('not a zip at all')), (error) => error.code === 'not-a-zip')
})

test('enforces the entry cap', () => {
  const zip = buildZip([
    { name: 'a', data: '1' },
    { name: 'b', data: '2' },
  ])
  assert.throws(() => openZip(zip, { ...ZIP_LIMITS, maxEntries: 1 }), (error) => error.code === 'too-many-entries')
})

test('rejects duplicate names', () => {
  const zip = buildZip([
    { name: 'a', data: '1' },
    { name: 'a', data: '2' },
  ])
  assert.throws(() => openZip(zip), (error) => error.code === 'duplicate-entry')
})
