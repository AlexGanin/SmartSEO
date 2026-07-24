import { pageAuditListQuerySchema } from '@smart-seo/contracts';

import {
  cursorQueryBinding,
  decodeAuditCursor,
  encodeAuditCursor,
} from '../../src/common/audit-cursor.js';

const id = 'aa09583c-160d-43a5-a5a8-81dd4013bf21';

describe('audit cursor pagination', () => {
  it('round-trips a nullable stable sort tuple', () => {
    const binding = cursorQueryBinding({
      sort: 'lastCheckedAt',
      order: 'desc',
      hasError: true,
    });
    const encoded = encodeAuditCursor('page-audit', binding, {
      key: null,
      keyIsNull: true,
      id,
    });
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/u);
    expect(decodeAuditCursor(encoded, 'page-audit', binding)).toEqual({
      key: null,
      keyIsNull: true,
      id,
    });
  });

  it('rejects cursor reuse after a filter changes', () => {
    const original = cursorQueryBinding({ search: 'one', sort: 'url', order: 'asc' });
    const changed = cursorQueryBinding({ search: 'two', sort: 'url', order: 'asc' });
    const encoded = encodeAuditCursor('page-audit', original, {
      key: 'https://example.test/',
      keyIsNull: false,
      id,
    });
    expect(() => decodeAuditCursor(encoded, 'page-audit', changed)).toThrow(
      expect.objectContaining({ code: 'CURSOR_INVALID' }),
    );
  });

  it('rejects a cursor with an inconsistent null marker', () => {
    const binding = cursorQueryBinding({ code: null });
    const encoded = Buffer.from(
      JSON.stringify({
        v: 1,
        kind: 'crawl-run-change',
        query: binding,
        key: null,
        keyIsNull: false,
        id,
      }),
      'utf8',
    ).toString('base64url');
    expect(() => decodeAuditCursor(encoded, 'crawl-run-change', binding)).toThrow(
      expect.objectContaining({ code: 'CURSOR_INVALID' }),
    );
  });

  it('validates sort, boolean filters, status and server limit at runtime', () => {
    expect(
      pageAuditListQuerySchema.parse({
        sort: 'httpStatus',
        order: 'asc',
        isIndexable: 'false',
        httpStatus: '404',
        limit: '100',
      }),
    ).toMatchObject({
      sort: 'httpStatus',
      order: 'asc',
      isIndexable: false,
      httpStatus: 404,
      limit: 100,
    });
    expect(() => pageAuditListQuerySchema.parse({ sort: 'unsupported', limit: '101' })).toThrow();
  });
});
