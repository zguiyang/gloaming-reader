import { describe, expect, it } from 'vitest';

import { ensureEpubFileName, hasEpubExtension, hasZipLocalFileHeader, looksLikeEpubContainer } from './epub-sniff.ts';

function bytes(...values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

describe('epub-sniff', () => {
  it('detects ZIP local file header magic', () => {
    expect(hasZipLocalFileHeader(bytes(0x50, 0x4b, 0x03, 0x04, 0x00))).toBe(true);
    expect(hasZipLocalFileHeader(bytes(0x50, 0x4b, 0x05, 0x06))).toBe(false);
    expect(hasZipLocalFileHeader(bytes(0x00))).toBe(false);
  });

  it('requires EPUB mimetype marker inside the sniff window', () => {
    const prefix = bytes(0x50, 0x4b, 0x03, 0x04);
    const marker = new TextEncoder().encode('mimetypeapplication/epub+zip');
    const good = new Uint8Array(prefix.length + marker.length);
    good.set(prefix);
    good.set(marker, prefix.length);
    expect(looksLikeEpubContainer(good)).toBe(true);

    const zipOnly = new Uint8Array(64);
    zipOnly.set(prefix);
    expect(looksLikeEpubContainer(zipOnly)).toBe(false);
  });

  it('normalizes filenames to .epub', () => {
    expect(hasEpubExtension('Book.EPUB')).toBe(true);
    expect(ensureEpubFileName('')).toBe('upload.epub');
    expect(ensureEpubFileName('Novel')).toBe('Novel.epub');
    expect(ensureEpubFileName('Novel.zip')).toBe('Novel.epub');
    expect(ensureEpubFileName('path/Novel.epub')).toBe('Novel.epub');
  });
});
