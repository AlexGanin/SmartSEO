import { Module, RequestMethod, type MiddlewareConsumer, type NestModule } from '@nestjs/common';

import { AuthModule } from './auth/auth.module.js';
import { CsrfMiddleware } from './auth/csrf.middleware.js';
import { OriginMiddleware } from './common/origin.middleware.js';
import { AppConfigModule } from './config/config.module.js';
import { CrawlRunsModule } from './crawl-runs/crawl-runs.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { PagesModule } from './pages/pages.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { CrawlQueueModule } from './queue/queue.module.js';
import { SitesModule } from './sites/sites.module.js';
import { UsersModule } from './users/users.module.js';
import { WorkspacesModule } from './workspaces/workspaces.module.js';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    CrawlQueueModule,
    AuthModule,
    UsersModule,
    WorkspacesModule,
    ProjectsModule,
    SitesModule,
    CrawlRunsModule,
    PagesModule,
    HealthModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(OriginMiddleware, CsrfMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
