import argon2 from 'argon2';

import { PasswordService } from '../../src/auth/password.service.js';

describe('PasswordService', () => {
  const passwords = new PasswordService();

  it('hashes with Argon2id and verifies the original password', async () => {
    const hash = await passwords.hash('correct horse battery staple');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,p=1,t=3\$/u);
    expect(
      argon2.needsRehash(hash, {
        memoryCost: 65_536,
        timeCost: 3,
        parallelism: 1,
      }),
    ).toBe(false);
    expect(Buffer.from(hash.split('$').at(-1) ?? '', 'base64')).toHaveLength(32);
    await expect(passwords.verify(hash, 'correct horse battery staple')).resolves.toBe(true);
    await expect(passwords.verify(hash, 'incorrect password')).resolves.toBe(false);
  });
});
