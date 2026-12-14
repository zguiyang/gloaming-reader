import { describe, expect, it } from 'vitest';

import {
  ensureEpubFileName,
  findZipCentralDirectory,
  hasEpubExtension,
  hasZipLocalFileHeader,
  looksLikeEpubArchive,
  zipCentralDirectoryEntryNames,
} from './epub-sniff.ts';

function bytes(...values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** Minimal ZIP skeleton: local header, central directory, EOCD (contents are not parsed by the sniff). */
function buildZip(entryNames: string[], options: { comment?: string } = {}): { archive: Uint8Array; cdOffset: number } {
  const encoder = new TextEncoder();
  const localHeader = new Uint8Array(30);
  localHeader.set([0x50, 0x4b, 0x03, 0x04]);
  const localName = encoder.encode(entryNames[0] ?? 'entry');

  const cdRecords: Uint8Array[] = [];
  for (const name of entryNames) {
    const nameBytes = encoder.encode(name);
    const record = new Uint8Array(46 + nameBytes.length);
    const view = new DataView(record.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(28, nameBytes.length, true);
    record.set(nameBytes, 46);
    cdRecords.push(record);
  }

  const cdOffset = localHeader.length + localName.length;
  const cdSize = cdRecords.reduce((sum, record) => sum + record.length, 0);
  const comment = encoder.encode(options.comment ?? '');
  const eocd = new Uint8Array(22);
  const view = new DataView(eocd.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, entryNames.length, true);
  view.setUint16(10, entryNames.length, true);
  view.setUint32(12, cdSize, true);
  view.setUint32(16, cdOffset, true);
  view.setUint16(20, comment.length, true);

  return { archive: concat([localHeader, localName, ...cdRecords, eocd, comment]), cdOffset };
}

describe('epub-sniff', () => {
  it('detects ZIP local file header magic', () => {
    expect(hasZipLocalFileHeader(bytes(0x50, 0x4b, 0x03, 0x04, 0x00))).toBe(true);
    expect(hasZipLocalFileHeader(bytes(0x50, 0x4b, 0x05, 0x06))).toBe(false);
    expect(hasZipLocalFileHeader(bytes(0x00))).toBe(false);
  });

  it('accepts a ZIP whose central directory lists the OCF container entry', () => {
    const { archive } = buildZip(['chapter.html', 'META-INF/container.xml', 'mimetype']);
    expect(looksLikeEpubArchive(archive)).toBe(true);
  });

  it('ignores mimetype ordering, compression and archive comments', () => {
    const { archive } = buildZip(['chapter.html', 'toc.ncx', 'mimetype', 'META-INF/Container.xml'], {
      comment: 'repacked by a generic zip tool',
    });
    expect(looksLikeEpubArchive(archive)).toBe(true);
  });

  it('rejects a plain ZIP without the OCF container entry', () => {
    const { archive } = buildZip(['photo.jpg', 'notes.txt']);
    expect(looksLikeEpubArchive(archive)).toBe(false);
  });

  it('rejects non-ZIP and truncated input', () => {
    expect(looksLikeEpubArchive(bytes(0x50, 0x4b, 0x05, 0x06))).toBe(false);
    const { archive } = buildZip(['META-INF/container.xml']);
    expect(looksLikeEpubArchive(archive.subarray(0, archive.length - 30))).toBe(false);
  });

  it('rejects a corrupted central directory', () => {
    const { archive, cdOffset } = buildZip(['META-INF/container.xml']);
    const corrupted = archive.slice();
    corrupted[cdOffset] = 0x00;
    expect(looksLikeEpubArchive(corrupted)).toBe(false);
  });

  it('returns null when the central directory walk is malformed', () => {
    const { archive, cdOffset } = buildZip(['META-INF/container.xml']);
    expect(zipCentralDirectoryEntryNames(archive.subarray(cdOffset, cdOffset + 10))).toBeNull();
    expect(findZipCentralDirectory(bytes(0x00, 0x01, 0x02), 3)).toBeNull();
  });

  it('normalizes filenames to .epub', () => {
    expect(hasEpubExtension('Book.EPUB')).toBe(true);
    expect(ensureEpubFileName('')).toBe('upload.epub');
    expect(ensureEpubFileName('Novel')).toBe('Novel.epub');
    expect(ensureEpubFileName('Novel.zip')).toBe('Novel.epub');
    expect(ensureEpubFileName('path/Novel.epub')).toBe('Novel.epub');
  });
});
