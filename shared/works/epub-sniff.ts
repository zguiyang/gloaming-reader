/** Bytes to read for ZIP/EPUB container sniffing (covers local header + mimetype entry). */
export const EPUB_SNIFF_WINDOW_BYTES = 512 as const;

/** ZIP local file header magic (`PK\x03\x04`). */
export function hasZipLocalFileHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * EPUB is a ZIP whose first stored entry is normally an uncompressed `mimetype`
 * file with contents `application/epub+zip` (OCF). Checking the leading window
 * rejects arbitrary ZIPs while accepting typical EPUB downloads.
 */
export function looksLikeEpubContainer(bytes: Uint8Array): boolean {
  if (!hasZipLocalFileHeader(bytes)) {
    return false;
  }
  const window = bytes.subarray(0, Math.min(bytes.length, EPUB_SNIFF_WINDOW_BYTES));
  const text = new TextDecoder('latin1').decode(window);
  return text.includes('mimetype') && text.includes('application/epub+zip');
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
