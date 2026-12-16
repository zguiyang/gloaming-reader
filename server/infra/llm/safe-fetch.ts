import { lookup as dnsLookup } from 'node:dns';
import type { LookupFunction } from 'node:net';

import { Agent, fetch as undiciFetch } from 'undici';

import { assertSafeOutboundUrl, isBlockedIp } from '@/server/infra/llm/outbound-url';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

/**
 * DNS lookup hook that rejects private/internal resolutions at connection
 * time. The connector dials exactly the addresses returned here, so a public
 * hostname that resolves to a private address (including short-TTL DNS
 * rebinding between check and connect) cannot be reached.
 */
const validatingLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, options, (err, address, family) => {
    if (err) {
      callback(err, address, family);
      return;
    }
    const resolved = Array.isArray(address) ? address : [{ address, family: family ?? 4 }];
    if (resolved.some((entry) => isBlockedIp(entry.address))) {
      const blocked = new Error('outbound target resolved to a blocked private address') as NodeJS.ErrnoException;
      blocked.code = 'EACCES';
      callback(blocked, address, family);
      return;
    }
    callback(null, address, family);
  });
};

/** Shared direct-outbound agent: connection pooling plus the validating lookup. */
const safeOutboundAgent = new Agent({ connect: { lookup: validatingLookup } });

const directSafeFetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  undiciFetch(
    input as Parameters<typeof undiciFetch>[0],
    {
      ...init,
      dispatcher: safeOutboundAgent,
    } as Parameters<typeof undiciFetch>[1],
  )) as unknown as typeof fetch;

/**
 * Wrap an outbound fetch so the destination is re-checked at request time and
 * redirects are never followed blindly.
 *
 * `assertSafeOutboundUrl` runs when a provider or endpoint is saved, but the
 * response to that request could still be a 3xx pointing at a private address.
 * Redirects are refused rather than replayed: the request body may be a
 * one-shot stream, and a 301/302 would also change the method.
 *
 * Without an injected `inner`, requests dial through an undici agent whose DNS
 * hook blocks private resolutions (DNS-rebinding defense). An injected `inner`
 * (explicit proxy or test double) keeps its own transport: with an explicit
 * proxy the target resolves on the proxy side, and the proxy URL itself is
 * validated when saved.
 */
export function createSafeOutboundFetch(inner?: typeof fetch): typeof fetch {
  const baseFetch = inner ?? directSafeFetch;
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    assertSafeOutboundUrl(requestUrl(input), 'URL');
    const response = await baseFetch(input as RequestInfo, { ...init, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.OUTBOUND_URL.REDIRECT);
    }
    return response;
  }) as typeof fetch;
}
