import { Global, Module } from '@nestjs/common';

import { WorkerDatabaseService } from './database.service.js';

@Global()
@Module({
  providers: [WorkerDatabaseService],
  exports: [WorkerDatabaseService],
})
export class WorkerDatabaseModule {}
