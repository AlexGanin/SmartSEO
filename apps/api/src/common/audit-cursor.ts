import { createHash } from 'node:crypto';

import { DomainError } from './domain-error.js';

export type AuditCursorKind =
  'crawl-run-change' | 'crawl-run-history' | 'page-audit' | 'page-snapshot-history';

export interface AuditCursor {
  key: string | number | null;
  keyIsNull: boolean;
  id: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function invalidCursor(): never {
  throw new DomainError('CURSOR_INVALID', 'Cursor пагинации недействителен', 400);
}

export function cursorQueryBinding(value: object): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url');
}

export function encodeAuditCursor(
  kind: AuditCursorKind,
  queryBinding: string,
  cursor: AuditCursor,
): string {
  return Buffer.from(
    JSON.stringify({
      v: 1,
      kind,
      query: queryBinding,
      key: cursor.key,
      keyIsNull: cursor.keyIsNull,
      id: cursor.id,
    }),
    'utf8',
  ).toString('base64url');
}

export function decodeAuditCursor(
  encoded: string | undefined,
  kind: AuditCursorKind,
  queryBinding: string,
): AuditCursor | null {
  if (encoded === undefined) {
    return null;
  }
  if (Buffer.from(encoded, 'base64url').toString('base64url') !== encoded) {
    return invalidCursor();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return invalidCursor();
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return invalidCursor();
  }
  const value = parsed as Record<string, unknown>;
  if (
    Object.keys(value).length !== 6 ||
    value['v'] !== 1 ||
    value['kind'] !== kind ||
    value['query'] !== queryBinding ||
    (typeof value['key'] !== 'string' &&
      typeof value['key'] !== 'number' &&
      value['key'] !== null) ||
    typeof value['keyIsNull'] !== 'boolean' ||
    typeof value['id'] !== 'string' ||
    !UUID_PATTERN.test(value['id']) ||
    value['keyIsNull'] !== (value['key'] === null)
  ) {
    return invalidCursor();
  }
  return {
    key: value['key'],
    keyIsNull: value['keyIsNull'],
    id: value['id'],
  };
}
