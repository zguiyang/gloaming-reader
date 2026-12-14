/** EOCD record (22 bytes) plus the maximum ZIP archive comment length. */
export const EPUB_SNIFF_TAIL_BYTES = 22 + 0xffff;

/** Lower-cased OCF container entry that every readable EPUB must contain. */
export const EPUB_CONTAINER_ENTRY_NAME = 'meta-inf/container.xml';

const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CENTRAL_HEADER_SIGNATURE = 0x02014b50;

/** ZIP local file header magic (`PK\x03\x04`). */
export function hasZipLocalFileHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * Locate the central directory through the EOCD in the archive tail.
 * `tail` must be the final `min(archiveSize, EPUB_SNIFF_TAIL_BYTES)` bytes.
 * Offsets are absolute within the archive.
 */
export function findZipCentralDirectory(
  tail: Uint8Array,
  archiveSize: number,
): { cdOffset: number; cdSize: number } | null {
  if (tail.length < 22 || tail.length > archiveSize) {
    return null;
  }
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  for (let offset = tail.length - 22; offset >= 0; offset -= 1) {
    if (view.getUint32(offset, true) !== ZIP_EOCD_SIGNATURE) continue;
    // The EOCD is the last structure; the comment runs to end-of-file.
    if (offset + 22 + view.getUint16(offset + 20, true) !== tail.length) continue;
    if (view.getUint16(offset + 4, true) !== 0 || view.getUint16(offset + 6, true) !== 0) continue;
    const cdSize = view.getUint32(offset + 12, true);
    const cdOffset = view.getUint32(offset + 16, true);
    if (cdOffset + cdSize > archiveSize) continue;
    return { cdOffset, cdSize };
  }
  return null;
}

/** Lower-cased entry names from raw central-directory bytes; null when the records are malformed. */
export function zipCentralDirectoryEntryNames(cdBytes: Uint8Array): Set<string> | null {
  const view = new DataView(cdBytes.buffer, cdBytes.byteOffset, cdBytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const names = new Set<string>();
  let offset = 0;
  while (offset + 46 <= cdBytes.length) {
    if (view.getUint32(offset, true) !== ZIP_CENTRAL_HEADER_SIGNATURE) return null;
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > cdBytes.length) return null;
    names.add(decoder.decode(cdBytes.subarray(nameStart, nameEnd)).replaceAll('\\', '/').toLowerCase());
    offset = nameEnd + extraLength + commentLength;
  }
  return offset === cdBytes.length ? names : null;
}

/**
 * EPUB upload gate over a whole archive buffer: a readable ZIP whose central
 * directory lists the OCF container entry. Entry order and compression of
 * `mimetype` are irrelevant, so repacked EPUBs are accepted.
 */
export function looksLikeEpubArchive(bytes: Uint8Array): boolean {
  if (!hasZipLocalFileHeader(bytes) || bytes.length < 22) {
    return false;
  }
  const tailLength = Math.min(bytes.length, EPUB_SNIFF_TAIL_BYTES);
  const tail = bytes.subarray(bytes.length - tailLength);
  const directory = findZipCentralDirectory(tail, bytes.length);
  if (!directory) {
    return false;
  }
  const names = zipCentralDirectoryEntryNames(
    bytes.subarray(directory.cdOffset, directory.cdOffset + directory.cdSize),
  );
  return names?.has(EPUB_CONTAINER_ENTRY_NAME) ?? false;
}

/** True when the leaf name already ends with `.epub` (case-insensitive). */
export function hasEpubExtension(fileName: string): boolean {
  return /\.epub$/i.test(fileName.trim());
}

/**
 * Ensure a client/original filename ends with `.epub` without inventing a path.
 * Empty input becomes `upload.epub`.
 */
export function ensureEpubFileName(fileName: string): string {
  const leaf = fileName.trim().replaceAll('\\', '/').split('/').pop()?.trim() ?? '';
  if (!leaf) {
    return 'upload.epub';
  }
  if (hasEpubExtension(leaf)) {
    return leaf;
  }
  if (!leaf.includes('.')) {
    return `${leaf}.epub`;
  }
  const base = leaf.replace(/\.[^.]+$/, '') || leaf;
  return `${base}.epub`;
}
