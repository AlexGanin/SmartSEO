import { decodeCursor, encodeCursor } from '../../src/common/cursor-pagination.js';

const first = {
  id: 'aa09583c-160d-43a5-a5a8-81dd4013bf21',
  name: 'Same name',
  createdAt: new Date('2026-07-23T10:00:00.000Z'),
  updatedAt: new Date('2026-07-23T11:00:00.000Z'),
};

describe('opaque cursor pagination', () => {
  it('round-trips a sort tuple and id as base64url', () => {
    const encoded = encodeCursor(first, 'name', 'asc');
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/u);
    expect(encoded).not.toContain(first.id);
    expect(decodeCursor(encoded, 'name', 'asc')).toEqual({
      sort: 'name',
      order: 'asc',
      key: first.name,
      id: first.id,
    });
  });

  it.each(['bad***cursor', Buffer.from('{}').toString('base64url')])(
    'rejects malformed cursor %s',
    (cursor) => {
      expect(() => decodeCursor(cursor, 'createdAt', 'desc')).toThrow(
        expect.objectContaining({ code: 'CURSOR_INVALID' }),
      );
    },
  );

  it('rejects reuse with another sort or order', () => {
    const encoded = encodeCursor(first, 'name', 'asc');
    expect(() => decodeCursor(encoded, 'createdAt', 'asc')).toThrow(
      expect.objectContaining({ code: 'CURSOR_INVALID' }),
    );
    expect(() => decodeCursor(encoded, 'name', 'desc')).toThrow(
      expect.objectContaining({ code: 'CURSOR_INVALID' }),
    );
  });
});
