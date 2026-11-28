import { createHash } from 'node:crypto';

import { hasZipLocalFileHeader } from '@/shared/works';

import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

/**
 * Caller-defined upload constraints. Works EPUB, future avatars, etc. supply
 * extensions, MIME whitelist, size cap, optional content check, and key strategy.
 */
export type UploadSpec = {
  /** Lower-case file extensions without dot, e.g. ['epub']. */
  allowedExtensions: string[];
  /** Case-insensitive MIME whitelist. Empty string (browser unknown type) is always allowed. */
  allowedMimeTypes: string[];
  maxBytes: number;
  /**
   * Optional content-level check — returns an i18n error code when invalid.
   * When set, uploads with a missing/wrong extension may still pass if content is valid
   * (`allowContentExtensionFallback`, default true).
   */
  validateContent?: (body: Buffer) => string | null;
  /**
   * When true (default) and `validateContent` is set, a missing/wrong extension is
   * tolerated if content validation passes. Callers should normalize the filename.
   */
  allowContentExtensionFallback?: boolean;
  /** Content-addressed key strategy, e.g. `hash => \`epub/${hash}.epub\``. */
  keyBuilder: (contentHash: string) => string;
};

export function fileExtension(fileName: string): string {
  const match = /\.([^.]+)$/.exec(fileName);
  return match ? match[1].toLowerCase() : '';
}

export function hashFileContent(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex');
}

/** ZIP magic bytes — EPUB files are zip archives. */
export function isZipFile(body: Buffer | Uint8Array): boolean {
  return hasZipLocalFileHeader(body instanceof Buffer ? body : new Uint8Array(body));
}

export function isValidContentHash(hash: string): boolean {
  return /^[a-f0-9]{64}$/.test(hash);
}

/** Validate a file against the spec without touching storage. Throws AppError on failure. */
export function validateUploadInput(input: { fileName: string; body: Buffer; contentType: string; spec: UploadSpec }): {
  mimeType: string;
  /** True when the extension was wrong/missing but content validation passed. */
  extensionNormalized: boolean;
} {
  const { fileName, body, contentType, spec } = input;

  const extension = fileExtension(fileName);
  const extensionOk = Boolean(extension && spec.allowedExtensions.includes(extension));
  const allowContentFallback = spec.allowContentExtensionFallback !== false && Boolean(spec.validateContent);

  if (!extensionOk && !allowContentFallback) {
    const labels = spec.allowedExtensions.map((ext) => `.${ext}`).join(' / ');
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.UPLOAD.UNSUPPORTED_FORMAT, { formats: labels });
  }

  const normalizedType = contentType.trim().toLowerCase();
  if (normalizedType && !spec.allowedMimeTypes.includes(normalizedType)) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.UPLOAD.UNSUPPORTED_MIME);
  }

  if (body.length > spec.maxBytes) {
    const mb = Math.floor(spec.maxBytes / (1024 * 1024));
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.UPLOAD.FILE_TOO_LARGE, { maxMb: mb });
  }

  if (spec.validateContent) {
    const contentErrorCode = spec.validateContent(body);
    if (contentErrorCode) {
      throw new AppError(HTTP_STATUS.BAD_REQUEST, contentErrorCode);
    }
  } else if (!extensionOk) {
    const labels = spec.allowedExtensions.map((ext) => `.${ext}`).join(' / ');
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.UPLOAD.UNSUPPORTED_FORMAT, { formats: labels });
  }

  if (!extensionOk && allowContentFallback) {
    // Content passed; extension was wrong/missing — caller should rewrite the name.
    return { mimeType: normalizedType || 'application/octet-stream', extensionNormalized: true };
  }

  return { mimeType: normalizedType || 'application/octet-stream', extensionNormalized: false };
}
