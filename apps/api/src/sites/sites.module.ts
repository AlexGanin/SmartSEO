import { Module } from '@nestjs/common';

import { ProjectsModule } from '../projects/projects.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { SiteUrlService } from './site-url.service.js';
import { SitesController } from './sites.controller.js';
import { SitesRepository } from './sites.repository.js';
import { SitesService } from './sites.service.js';

@Module({
  imports: [ProjectsModule, WorkspacesModule],
  controllers: [SitesController],
  providers: [SiteUrlService, SitesRepository, SitesService],
})
export class SitesModule {}
