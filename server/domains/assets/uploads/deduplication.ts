import { randomUUID } from 'node:crypto';

import {
  findUploadedObjectByHash,
  incrementUploadedObjectRef,
  registerUploadedObject,
  type UploadedFileMeta,
  UPLOAD_DEDUPE_LOCK_PREFIX,
} from '@/server/domains/assets/uploads/registry';
import { storeValidatedUpload } from '@/server/domains/assets/uploads/storage';
import {
  hashFileContent,
  isValidContentHash,
  type UploadSpec,
  validateUploadInput,
} from '@/server/domains/assets/uploads/validation';
import { acquireLockWithWait, releaseLock, startLockRenewal } from '@/server/infra/cache/lock';
import { createLogger } from '@/server/infra/logging/logger';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

export type AcquireUploadedObjectInput = {
  kind: 'file';
  fileName: string;
  body: Buffer;
  contentType: string;
  spec: UploadSpec;
};

export type AcquireUploadedObjectResult = {
  meta: UploadedFileMeta;
  /** True when the object already existed — caller may skip upload / show instant completion. */
  duplicated: boolean;
};

const uploadLogger = createLogger('Uploads');
const UPLOAD_DEDUPE_LOCK_TTL_SECONDS = 5 * 60;
const UPLOAD_DEDUPE_LOCK_MAX_WAIT_MS = 30_000;

/**
 * Dedupe-aware upload: validate + hash + dedupe. An existing object is reused
 * (ref +1); otherwise the bytes are stored and registered. Returns
 * `duplicated: true` when the object already existed.
 *
 * A byte-less "instant upload" path (reuse by client-supplied hash alone) was
 * removed: it would claim cross-tenant objects without any ownership check.
 */
export async function acquireUploadedObject(input: AcquireUploadedObjectInput): Promise<AcquireUploadedObjectResult> {
  const { fileName, spec } = input;

  const contentHash = hashFileContent(input.body);
  if (!isValidContentHash(contentHash)) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.UPLOAD.INVALID_HASH);
  }

  const lockKey = `${UPLOAD_DEDUPE_LOCK_PREFIX}${contentHash}`;
  const lockToken = randomUUID();
  const locked = await acquireLockWithWait(lockKey, lockToken, UPLOAD_DEDUPE_LOCK_TTL_SECONDS, {
    maxWaitMs: UPLOAD_DEDUPE_LOCK_MAX_WAIT_MS,
  });
  if (!locked) {
    throw new AppError(HTTP_STATUS.SERVICE_UNAVAILABLE, ERROR_CODES.OSS.UNAVAILABLE);
  }

  const lockRenewal = startLockRenewal(lockKey, lockToken, UPLOAD_DEDUPE_LOCK_TTL_SECONDS, {
    maxDurationMs: 15 * 60 * 1_000,
  });

  try {
    // Re-check under the hash lock so concurrent uploads converge on one row.
    const existing = await findUploadedObjectByHash(contentHash);
    if (existing) {
      await incrementUploadedObjectRef(contentHash);
      return { meta: existing, duplicated: true };
    }

    const { mimeType } = validateUploadInput({ fileName, body: input.body, contentType: input.contentType, spec });
    const storageKey = spec.keyBuilder(contentHash);

    try {
      await storeValidatedUpload({ storageKey, body: input.body, mimeType });
    } catch (error) {
      uploadLogger.error({ err: error, storageKey }, 'Object store put failed');
      throw error;
    }

    const registered = await registerUploadedObject({ contentHash, storageKey, mimeType, size: input.body.length });
    if (!registered) {
      // The lock should prevent this, but an older writer or a recovered lock
      // may still win the unique constraint. Never delete a possibly shared key.
      const canonical = await findUploadedObjectByHash(contentHash);
      if (canonical) {
        await incrementUploadedObjectRef(contentHash);
        return { meta: canonical, duplicated: true };
      }
      throw new Error(`Uploaded object registration did not create a canonical row for ${contentHash}`);
    }

    return {
      meta: { storageKey, mimeType, contentHash, size: input.body.length },
      duplicated: false,
    };
  } finally {
    lockRenewal.stop();
    try {
      await releaseLock(lockKey, lockToken);
    } catch (error) {
      // The lock has a finite TTL; do not turn a committed upload into a
      // failed request merely because lock cleanup is temporarily unavailable.
      uploadLogger.warn({ err: error, lockKey }, 'Failed to release upload dedupe lock');
    }
  }
}
