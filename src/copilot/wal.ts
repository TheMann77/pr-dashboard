/**
 * Folds a SQLite write-ahead log into a copy of its database file, so a read-only snapshot can be opened without the
 * WAL. Only frames up to the last valid commit are applied; torn or stale frames (bad salt or checksum) are ignored.
 * The result is switched to rollback-journal mode so it opens on its own. Neither input is modified.
 */
export function applyWal(db: Uint8Array, wal: Uint8Array | null): Uint8Array {
  const out = new Uint8Array(db)
  if (out.length >= 20) out[18] = out[19] = 1
  if (!wal || wal.length < 32) return out

  const view = new DataView(wal.buffer, wal.byteOffset, wal.byteLength)
  const magic = view.getUint32(0)
  if (magic !== 0x377f0682 && magic !== 0x377f0683) return out
  const bigEndian = magic === 0x377f0683
  const pageSize = view.getUint32(8)
  const salt = [view.getUint32(16), view.getUint32(20)]

  let [s0, s1] = checksum(view, 0, 24, bigEndian, 0, 0)
  if (s0 !== view.getUint32(24) || s1 !== view.getUint32(28)) return out

  const frameSize = 24 + pageSize
  const pending: [number, number][] = []
  const committed = new Map<number, number>()
  let dbPages = 0
  for (let off = 32; off + frameSize <= wal.length; off += frameSize) {
    if (view.getUint32(off + 8) !== salt[0] || view.getUint32(off + 12) !== salt[1]) break
    ;[s0, s1] = checksum(view, off, 8, bigEndian, s0, s1)
    ;[s0, s1] = checksum(view, off + 24, pageSize, bigEndian, s0, s1)
    if (s0 !== view.getUint32(off + 16) || s1 !== view.getUint32(off + 20)) break
    pending.push([view.getUint32(off), off + 24])
    const commitSize = view.getUint32(off + 4)
    if (commitSize > 0) {
      for (const [page, at] of pending) committed.set(page, at)
      pending.length = 0
      dbPages = commitSize
    }
  }
  if (dbPages === 0) return out

  const result = new Uint8Array(dbPages * pageSize)
  result.set(out.subarray(0, Math.min(out.length, result.length)))
  for (const [page, at] of committed) {
    if (page <= dbPages) result.set(wal.subarray(at, at + pageSize), (page - 1) * pageSize)
  }
  result[18] = result[19] = 1
  return result
}

function checksum(view: DataView, start: number, length: number, bigEndian: boolean, s0: number, s1: number): [number, number] {
  for (let i = start; i < start + length; i += 8) {
    s0 = (s0 + view.getUint32(i, !bigEndian) + s1) >>> 0
    s1 = (s1 + view.getUint32(i + 4, !bigEndian) + s0) >>> 0
  }
  return [s0, s1]
}
