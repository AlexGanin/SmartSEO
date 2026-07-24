import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { RolePolicyService } from './role-policy.service.js';
import { WorkspacesController } from './workspaces.controller.js';
import { WorkspacesRepository } from './workspaces.repository.js';
import { WorkspacesService } from './workspaces.service.js';

@Module({
  imports: [AuthModule],
  controllers: [WorkspacesController],
  providers: [RolePolicyService, WorkspacesRepository, WorkspacesService],
  exports: [RolePolicyService, WorkspacesService],
})
export class WorkspacesModule {}
