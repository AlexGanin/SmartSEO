import { Injectable } from '@nestjs/common';
import type { WorkspaceRole } from '@smart-seo/contracts';

import { DomainError } from '../common/domain-error.js';

@Injectable()
export class RolePolicyService {
  canWrite(role: WorkspaceRole): boolean {
    return role === 'OWNER' || role === 'ADMIN';
  }

  assertWrite(role: WorkspaceRole): void {
    if (!this.canWrite(role)) {
      throw new DomainError('WORKSPACE_WRITE_FORBIDDEN', 'Недостаточно прав для изменения', 403);
    }
  }
}
