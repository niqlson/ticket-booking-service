import { Module } from '@nestjs/common';
import { RequestContext } from './request-context.js';
import { UserRequiredGuard } from './user-required.guard.js';

@Module({
  providers: [RequestContext, UserRequiredGuard],
  exports: [RequestContext, UserRequiredGuard],
})
export class ContextModule {}
