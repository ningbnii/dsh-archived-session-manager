/**
 * Minimal ZIP reader for the archives this plugin exports.
 *
 * Node ships no ZIP API and a plugin may not import host packages, so this
 * reads the central directory itself: stored and deflate entries, no zip64, no
 * encryption, no multi-disk. Anti-zip-slip path checks and byte caps live here
 * rather than at the call site, because every consumer must apply them.
 *
 * @module dsh-purge-archived/lib/zip
 */

import { inflateRawSync } from 'node:zlib'

const EOCD_SIGNATURE = 0x06054b50
const EOCD_MIN_BYTES = 22
const EOCD_MAX_COMMENT = 0xffff
const CENTRAL_SIGNATURE = 0x02014b50
const CENTRAL_BYTES = 46
const LOCAL_SIGNATURE = 0x04034b50
const LOCAL_BYTES = 30
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50

/** Default ceilings; a caller may lower them, never raise them past these. */
export const ZIP_LIMITS = Object.freeze({
  maxEntries: 20000,
  maxEntryBytes: 256 * 1024 * 1024,
  maxTotalBytes: 512 * 1024 * 1024,
})

/** A rejected archive carries a stable code the route can report. */
export class ZipError extends Error {
  /**
   * @param code - machine-readable failure reason.
   * @param message - human-readable explanation.
   */
  constructor(code, message) {
    super(message)
    this.name = 'ZipError'
    this.code = code
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

/**
 * @param bytes - buffer to checksum.
 * @returns the ZIP CRC-32 of the bytes.
 */
export function crc32(bytes) {
  let value = 0xffffffff
  for (const byte of bytes) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

/**
 * Reject any entry name that could escape the archive root.
 *
 * Nothing is extracted to disk today, but names still become paths in callers
 * and in future versions, and a rejected name is the only safe default.
 *
 * @param name - raw central-directory name.
 * @returns the name, unchanged, when it is safe.
 * @throws {ZipError} `unsafe-entry` for absolute, traversing, or malformed names.
 */
export function assertSafeName(name) {
  if (typeof name !== 'string' || name.length === 0) throw new ZipError('unsafe-entry', 'empty entry name')
  if (name.includes('\0')) throw new ZipError('unsafe-entry', `entry name contains NUL: ${name}`)
  if (name.includes('\\')) throw new ZipError('unsafe-entry', `entry name contains a backslash: ${name}`)
  if (name.startsWith('/')) throw new ZipError('unsafe-entry', `absolute entry name: ${name}`)
  if (/^[A-Za-z]:/.test(name)) throw new ZipError('unsafe-entry', `drive-qualified entry name: ${name}`)
  for (const segment of name.split('/')) {
    if (segment === '..') throw new ZipError('unsafe-entry', `traversing entry name: ${name}`)
  }
  return name
}

/**
 * Locate the end-of-central-directory record.
 * @param buffer - whole archive.
 * @returns the record offset.
 * @throws {ZipError} `not-a-zip` when no record is present.
 */
function findEndRecord(buffer) {
  const last = buffer.length - EOCD_MIN_BYTES
  const first = Math.max(0, last - EOCD_MAX_COMMENT)
  for (let offset = last; offset >= first; offset -= 1) {
    if (buffer.readUInt32LE(offset) !== EOCD_SIGNATURE) continue
    const commentLength = buffer.readUInt16LE(offset + 20)
    if (offset + EOCD_MIN_BYTES + commentLength === buffer.length) return offset
  }
  throw new ZipError('not-a-zip', 'no end-of-central-directory record')
}

/**
 * Read one archive's directory table without inflating any entry.
 *
 * @param buffer - whole archive bytes.
 * @param limits - optional ceilings; entries above them reject the archive.
 * @returns an opened archive exposing its entry list and per-entry reads.
 * @throws {ZipError} for archives this reader does not accept.
 */
export function openZip(buffer, limits = ZIP_LIMITS) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer)
  const end = findEndRecord(buffer)
  if (end >= 12 && buffer.readUInt32LE(end - 12) === ZIP64_LOCATOR_SIGNATURE) {
    throw new ZipError('zip64-unsupported', 'zip64 archives are not supported')
  }
  const diskNumber = buffer.readUInt16LE(end + 4)
  const directoryDisk = buffer.readUInt16LE(end + 6)
  const count = buffer.readUInt16LE(end + 10)
  const directoryBytes = buffer.readUInt32LE(end + 12)
  const directoryOffset = buffer.readUInt32LE(end + 16)
  if (diskNumber !== 0 || directoryDisk !== 0) {
    throw new ZipError('multi-disk-unsupported', 'multi-disk archives are not supported')
  }
  if (count > limits.maxEntries) throw new ZipError('too-many-entries', `entry count ${count} exceeds ${limits.maxEntries}`)
  if (directoryOffset + directoryBytes > buffer.length) {
    throw new ZipError('not-a-zip', 'central directory runs past the archive end')
  }

  const entries = []
  const byName = new Map()
  let cursor = directoryOffset
  let totalBytes = 0
  for (let index = 0; index < count; index += 1) {
    const headerStart = cursor
    if (headerStart + CENTRAL_BYTES > buffer.length || buffer.readUInt32LE(headerStart) !== CENTRAL_SIGNATURE) {
      throw new ZipError('not-a-zip', 'central directory entry is truncated')
    }
    const flags = buffer.readUInt16LE(headerStart + 8)
    const method = buffer.readUInt16LE(headerStart + 10)
    const crc = buffer.readUInt32LE(headerStart + 16)
    const compressedSize = buffer.readUInt32LE(headerStart + 20)
    const size = buffer.readUInt32LE(headerStart + 24)
    const nameLength = buffer.readUInt16LE(headerStart + 28)
    const extraLength = buffer.readUInt16LE(headerStart + 30)
    const commentLength = buffer.readUInt16LE(headerStart + 32)
    const localOffset = buffer.readUInt32LE(headerStart + 42)
    const nameStart = cursor + CENTRAL_BYTES
    const name = buffer.toString('utf8', nameStart, nameStart + nameLength)
    cursor = nameStart + nameLength + extraLength + commentLength

    if ((flags & 0x0001) !== 0) throw new ZipError('encrypted-unsupported', `encrypted entry: ${name}`)
    if (method !== 0 && method !== 8) throw new ZipError('method-unsupported', `compression method ${method}: ${name}`)
    if (size > limits.maxEntryBytes) throw new ZipError('too-large', `entry ${name} is ${size} bytes`)
    totalBytes += size
    if (totalBytes > limits.maxTotalBytes) throw new ZipError('too-large', 'archive expands past the limit')
    assertSafeName(name)

    const entry = { name, method, compressedSize, size, localOffset, crc }
    entries.push(entry)
    if (byName.has(name)) throw new ZipError('duplicate-entry', `duplicate entry: ${name}`)
    byName.set(name, entry)
  }

  /**
   * Inflate one entry and verify its length and checksum.
   * @param name - entry name from {@link openZip}.
   * @returns the entry bytes.
   * @throws {ZipError} when the entry is missing or damaged.
   */
  function read(name) {
    const entry = byName.get(name)
    if (entry === undefined) throw new ZipError('missing-entry', `no entry named ${name}`)
    const offset = entry.localOffset
    if (offset + LOCAL_BYTES > buffer.length || buffer.readUInt32LE(offset) !== LOCAL_SIGNATURE) {
      throw new ZipError('not-a-zip', `local header is damaged: ${name}`)
    }
    const nameLength = buffer.readUInt16LE(offset + 26)
    const extraLength = buffer.readUInt16LE(offset + 28)
    const start = offset + LOCAL_BYTES + nameLength + extraLength
    const end0 = start + entry.compressedSize
    if (end0 > buffer.length) throw new ZipError('not-a-zip', `entry data runs past the archive: ${name}`)
    const raw = buffer.subarray(start, end0)
    let bytes
    if (entry.method === 0) {
      bytes = raw
    } else {
      try {
        bytes = inflateRawSync(raw)
      } catch {
        throw new ZipError('corrupt-entry', `entry failed to inflate: ${name}`)
      }
    }
    if (bytes.length !== entry.size) throw new ZipError('corrupt-entry', `entry length mismatch: ${name}`)
    if (crc32(bytes) !== entry.crc) throw new ZipError('corrupt-entry', `entry checksum mismatch: ${name}`)
    return bytes
  }

  return { entries, read, has: (name) => byName.has(name) }
}
