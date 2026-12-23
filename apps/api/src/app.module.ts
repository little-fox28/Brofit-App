import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './db/database.module.js';
import { InBodyModule } from './inbody/inbody.module.js';
import { SyncModule } from './sync/sync.module.js';

@Module({
  imports: [DatabaseModule, SyncModule, InBodyModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
