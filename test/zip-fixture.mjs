/** Test fixture: build a ZIP byte-for-byte without any archive dependency. */

import { deflateRawSync } from 'node:zlib'
import { crc32 } from '../lib/zip.js'

/**
 * @param files - entries as `{ name, data, method? }`; `method: 8` deflates.
 * @returns the archive bytes.
 */
export function buildZip(files) {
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

/**
 * @param overrides - header fields to replace.
 * @returns one canonical log body with a header line and two events.
 */
export function sessionLog(overrides = {}) {
  const { attachmentIds = [], ...fields } = overrides
  const header = {
    version: 4,
    id: 'session-11111111-2222-3333-4444-555555555555',
    createdAt: 1_700_000_000_000,
    cwd: '/home/someone/project',
    isSeeded: false,
    ...fields,
  }
  const events = [
    JSON.stringify({ type: 'session/title', title: 'hello' }),
    JSON.stringify({ type: 'message', text: 'hi', attachmentIds }),
  ]
  return `${JSON.stringify(header)}\n${events.join('\n')}\n`
}
