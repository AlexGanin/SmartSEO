import { RolePolicyService } from '../../src/workspaces/role-policy.service.js';

describe('RolePolicyService', () => {
  const policy = new RolePolicyService();

  it.each([
    ['OWNER', true],
    ['ADMIN', true],
    ['MEMBER', false],
    ['VIEWER', false],
  ] as const)('maps %s write permission to %s', (role, expected) => {
    expect(policy.canWrite(role)).toBe(expected);
  });

  it('returns a stable authorization error for read-only roles', () => {
    expect(() => policy.assertWrite('VIEWER')).toThrow(
      expect.objectContaining({ code: 'WORKSPACE_WRITE_FORBIDDEN', status: 403 }),
    );
  });
});
