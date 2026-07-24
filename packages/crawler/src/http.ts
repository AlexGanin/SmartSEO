import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';

import { Agent, request } from 'undici';
import type { Dispatcher } from 'undici';

import { CrawlerError } from './errors.js';
import type { SsrfGuard, ValidatedTarget } from './ssrf.js';
import { isUrlInScope, parseHttpUrl, type CrawlScope } from './url.js';

export interface RedirectHop {
  status: number;
  url: string;
}

export interface CrawlerHttpResponse {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  headers: Readonly<Record<string, string>>;
  body: Buffer;
  redirectChain: readonly RedirectHop[];
  responseTimeMs: number;
}

export interface CrawlerRequestOptions {
  headers?: Readonly<Record<string, string>>;
  signal?: AbortSignal;
  allowedContentTypes?: readonly string[];
  acceptMissingContentType?: boolean;
  overallTimeoutMs?: number;
  redirectScope?: CrawlScope;
  redirectPolicy?: (target: URL) => boolean | Promise<boolean>;
}

export interface CrawlerHttpLimits {
  connectTimeoutMs: number;
  headersTimeoutMs: number;
  bodyTimeoutMs: number;
  overallTimeoutMs: number;
  maxHeaderBytes: number;
  maxBodyBytes: number;
  maxDecompressedBytes: number;
  maxRedirects: number;
}

export interface PinnedRequestInput {
  target: ValidatedTarget;
  headers: Readonly<Record<string, string>>;
  signal: AbortSignal;
  limits: CrawlerHttpLimits;
}

export interface PinnedTransportResponse {
  status: number;
  headers: Readonly<Record<string, string>>;
  body: AsyncIterable<Uint8Array>;
  close: () => Promise<void>;
}

export interface PinnedTransport {
  request(input: PinnedRequestInput): Promise<PinnedTransportResponse>;
}

function flattenHeaders(
  headers: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value === 'string') {
      result[name.toLowerCase()] = value;
    } else if (Array.isArray(value)) {
      result[name.toLowerCase()] = value.join(', ');
    }
  }
  return result;
}

export class UndiciPinnedTransport implements PinnedTransport {
  async request(input: PinnedRequestInput): Promise<PinnedTransportResponse> {
    const { address, family } = input.target.pinnedAddress;
    const dispatcher: Dispatcher = new Agent({
      maxHeaderSize: input.limits.maxHeaderBytes,
      connect: {
        timeout: input.limits.connectTimeoutMs,
        lookup(_hostname, options, callback) {
          if (typeof options === 'object' && options.all === true) {
            callback(null, [{ address, family }]);
          } else {
            callback(null, address, family);
          }
        },
        servername: input.target.url.hostname,
      },
    });
    try {
      const response = await request(input.target.url, {
        dispatcher,
        headers: input.headers,
        headersTimeout: input.limits.headersTimeoutMs,
        bodyTimeout: input.limits.bodyTimeoutMs,
        signal: input.signal,
      });
      response.body.on('error', () => undefined);
      return {
        status: response.statusCode,
        headers: flattenHeaders(response.headers),
        body: response.body,
        close: async () => {
          if (!response.body.destroyed) {
            response.body.destroy();
          }
          await dispatcher.close();
        },
      };
    } catch (error: unknown) {
      await dispatcher.close();
      if (input.signal.aborted) {
        throw new CrawlerError('ABORTED', 'Crawler request was aborted');
      }
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'UND_ERR_HEADERS_OVERFLOW') {
        throw new CrawlerError('HEADER_TOO_LARGE', 'Crawler response headers exceed the limit');
      }
      if (code === 'UND_ERR_CONNECT_TIMEOUT') {
        throw new CrawlerError('CONNECT_TIMEOUT', 'Crawler connection timed out', true);
      }
      if (code.includes('TIMEOUT')) {
        throw new CrawlerError('READ_TIMEOUT', 'Crawler request timed out', true);
      }
      throw new CrawlerError('FETCH_FAILED', 'Crawler network request failed', true);
    }
  }
}

const DEFAULT_LIMITS: CrawlerHttpLimits = {
  connectTimeoutMs: 5_000,
  headersTimeoutMs: 10_000,
  bodyTimeoutMs: 20_000,
  overallTimeoutMs: 30_000,
  maxHeaderBytes: 64 * 1024,
  maxBodyBytes: 5 * 1024 * 1024,
  maxDecompressedBytes: 10 * 1024 * 1024,
  maxRedirects: 10,
};

async function readLimited(
  source: AsyncIterable<Uint8Array>,
  maximumBytes: number,
  signal: AbortSignal,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of source) {
    if (signal.aborted) {
      throw new CrawlerError('ABORTED', 'Crawler request was aborted');
    }
    size += chunk.byteLength;
    if (size > maximumBytes) {
      throw new CrawlerError('BODY_TOO_LARGE', 'Crawler response exceeds the body limit');
    }
    chunks.push(Buffer.from(chunk));
  }
  if (signal.aborted) {
    throw new CrawlerError('ABORTED', 'Crawler request was aborted');
  }
  return Buffer.concat(chunks, size);
}

function decompress(body: Buffer, encoding: string | undefined, maximumBytes: number): Buffer {
  if (encoding === undefined || encoding === '' || encoding === 'identity') {
    return body;
  }
  try {
    const options = { maxOutputLength: maximumBytes };
    if (encoding === 'gzip' || encoding === 'x-gzip') {
      return gunzipSync(body, options);
    }
    if (encoding === 'deflate') {
      return inflateSync(body, options);
    }
    if (encoding === 'br') {
      return brotliDecompressSync(body, options);
    }
  } catch {
    throw new CrawlerError('BODY_TOO_LARGE', 'Decompressed response exceeds its limit');
  }
  throw new CrawlerError('INVALID_CONTENT_ENCODING', 'Unsupported content encoding');
}

function isRedirect(status: number): boolean {
  return status >= 300 && status <= 399;
}

function contentTypeAllowed(
  contentType: string | undefined,
  allowed: readonly string[] | undefined,
  acceptMissing: boolean,
): boolean {
  if (allowed === undefined) {
    return true;
  }
  if (contentType === undefined) {
    return acceptMissing;
  }
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return allowed.some((candidate) => mediaType === candidate.toLowerCase());
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted ?? false;
}

function withAbort<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new CrawlerError('ABORTED', 'Crawler request was aborted'));
  }
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => {
      reject(new CrawlerError('ABORTED', 'Crawler request was aborted'));
    };
    signal.addEventListener('abort', abort, { once: true });
    void operation.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', abort);
    });
  });
}

export class SafeHttpClient {
  private readonly limits: CrawlerHttpLimits;

  constructor(
    private readonly guard: SsrfGuard,
    private readonly transport: PinnedTransport = new UndiciPinnedTransport(),
    limits: Partial<CrawlerHttpLimits> = {},
  ) {
    this.limits = { ...DEFAULT_LIMITS, ...limits };
  }

  async get(
    input: string | URL,
    options: CrawlerRequestOptions = {},
  ): Promise<CrawlerHttpResponse> {
    if (isAborted(options.signal)) {
      throw new CrawlerError('ABORTED', 'Crawler request was aborted');
    }
    const startedAt = Date.now();
    const requestTimeoutMs = Math.min(
      this.limits.overallTimeoutMs,
      Math.max(1, options.overallTimeoutMs ?? this.limits.overallTimeoutMs),
    );
    const deadline = startedAt + requestTimeoutMs;
    const redirects: RedirectHop[] = [];
    let current = parseHttpUrl(input);
    const safeHeaders: Record<string, string> = {};
    for (const [name, value] of Object.entries(options.headers ?? {})) {
      const normalizedName = name.toLowerCase();
      if (normalizedName !== 'authorization' && normalizedName !== 'cookie') {
        safeHeaders[normalizedName] = value;
      }
    }
    safeHeaders['accept-encoding'] ??= 'gzip, deflate, br';

    for (let hop = 0; hop <= this.limits.maxRedirects; hop += 1) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        throw new CrawlerError(
          'RESPONSE_TIMEOUT',
          'Crawler request exceeded its overall timeout',
          true,
        );
      }
      const controller = new AbortController();
      const abort = (): void => controller.abort();
      options.signal?.addEventListener('abort', abort, { once: true });
      if (isAborted(options.signal)) {
        options.signal?.removeEventListener('abort', abort);
        throw new CrawlerError('ABORTED', 'Crawler request was aborted');
      }
      const timeout = setTimeout(abort, remainingMs);
      let response: PinnedTransportResponse | undefined;
      try {
        const target = await withAbort(this.guard.validate(current), controller.signal);
        response = await this.transport.request({
          target,
          headers: safeHeaders,
          signal: controller.signal,
          limits: this.limits,
        });
        if (isRedirect(response.status)) {
          const location = response.headers['location'];
          if (location === undefined) {
            throw new CrawlerError('INVALID_REDIRECT', 'Redirect response has no Location');
          }
          if (hop === this.limits.maxRedirects) {
            throw new CrawlerError('REDIRECT_LIMIT_EXCEEDED', 'Crawler redirect limit exceeded');
          }
          const next = parseHttpUrl(location, current);
          if (options.redirectScope !== undefined && !isUrlInScope(next, options.redirectScope)) {
            throw new CrawlerError(
              'REDIRECT_FORBIDDEN',
              'Redirect target is outside the permitted crawl scope',
            );
          }
          if (options.redirectPolicy !== undefined && !(await options.redirectPolicy(next))) {
            throw new CrawlerError(
              'REDIRECT_FORBIDDEN',
              'Redirect target is forbidden by crawler policy',
            );
          }
          redirects.push({ status: response.status, url: next.href });
          if (next.host !== current.host) {
            Reflect.deleteProperty(safeHeaders, 'authorization');
            Reflect.deleteProperty(safeHeaders, 'cookie');
          }
          current = next;
          continue;
        }
        if (
          !contentTypeAllowed(
            response.headers['content-type'],
            options.allowedContentTypes,
            options.acceptMissingContentType ?? false,
          )
        ) {
          throw new CrawlerError(
            'UNSUPPORTED_CONTENT_TYPE',
            'Crawler response content type is unsupported',
            false,
            response.status,
          );
        }
        const compressed = await readLimited(
          response.body,
          this.limits.maxBodyBytes,
          controller.signal,
        );
        const body = decompress(
          compressed,
          response.headers['content-encoding']?.toLowerCase(),
          this.limits.maxDecompressedBytes,
        );
        return {
          requestedUrl: input.toString(),
          finalUrl: current.href,
          status: response.status,
          headers: response.headers,
          body,
          redirectChain: redirects,
          responseTimeMs: Date.now() - startedAt,
        };
      } catch (error: unknown) {
        if (controller.signal.aborted && !isAborted(options.signal)) {
          throw new CrawlerError(
            'RESPONSE_TIMEOUT',
            'Crawler request exceeded its overall timeout',
            true,
          );
        }
        throw error;
      } finally {
        clearTimeout(timeout);
        options.signal?.removeEventListener('abort', abort);
        await response?.close();
      }
    }
    throw new CrawlerError('REDIRECT_LIMIT_EXCEEDED', 'Crawler redirect limit exceeded');
  }
}
