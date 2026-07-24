import { DomainError } from './domain-error.js';

interface SimpleCursor {
  kind: string;
  timestamp: string;
  id: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function invalidCursor(): never {
  throw new DomainError('CURSOR_INVALID', 'Cursor пагинации недействителен', 400);
}

export function encodeSimpleCursor(kind: string, timestamp: Date, id: string): string {
  return Buffer.from(
    JSON.stringify({ v: 1, kind, timestamp: timestamp.toISOString(), id }),
    'utf8',
  ).toString('base64url');
}

export function decodeSimpleCursor(encoded: string | undefined, kind: string): SimpleCursor | null {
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
    Object.keys(value).length !== 4 ||
    value['v'] !== 1 ||
    value['kind'] !== kind ||
    typeof value['timestamp'] !== 'string' ||
    Number.isNaN(Date.parse(value['timestamp'])) ||
    new Date(value['timestamp']).toISOString() !== value['timestamp'] ||
    typeof value['id'] !== 'string' ||
    !UUID_PATTERN.test(value['id'])
  ) {
    return invalidCursor();
  }
  return { kind, timestamp: value['timestamp'], id: value['id'] };
}
