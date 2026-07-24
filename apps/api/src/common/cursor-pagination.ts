import type { ProjectListQuery } from '@smart-seo/contracts';

import { DomainError } from './domain-error.js';

type CursorSort = ProjectListQuery['sort'];
type CursorOrder = ProjectListQuery['order'];

export interface DecodedCursor {
  sort: CursorSort;
  order: CursorOrder;
  key: string;
  id: string;
}

interface CursorRecord {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function invalidCursor(): never {
  throw new DomainError('CURSOR_INVALID', 'Cursor пагинации недействителен', 400);
}

export function encodeCursor(record: CursorRecord, sort: CursorSort, order: CursorOrder): string {
  const key =
    sort === 'name'
      ? record.name
      : sort === 'updatedAt'
        ? record.updatedAt.toISOString()
        : record.createdAt.toISOString();
  return Buffer.from(JSON.stringify({ v: 1, sort, order, key, id: record.id }), 'utf8').toString(
    'base64url',
  );
}

export function decodeCursor(
  encoded: string | undefined,
  expectedSort: CursorSort,
  expectedOrder: CursorOrder,
): DecodedCursor | null {
  if (encoded === undefined) {
    return null;
  }
  if (Buffer.from(encoded, 'base64url').toString('base64url') !== encoded) {
    return invalidCursor();
  }

  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return invalidCursor();
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalidCursor();
  }
  const candidate = value as Record<string, unknown>;
  if (
    Object.keys(candidate).length !== 5 ||
    candidate['v'] !== 1 ||
    candidate['sort'] !== expectedSort ||
    candidate['order'] !== expectedOrder ||
    typeof candidate['key'] !== 'string' ||
    typeof candidate['id'] !== 'string' ||
    !UUID_PATTERN.test(candidate['id'])
  ) {
    return invalidCursor();
  }
  if (
    expectedSort !== 'name' &&
    (Number.isNaN(Date.parse(candidate['key'])) ||
      new Date(candidate['key']).toISOString() !== candidate['key'])
  ) {
    return invalidCursor();
  }
  return {
    sort: expectedSort,
    order: expectedOrder,
    key: candidate['key'],
    id: candidate['id'],
  };
}
