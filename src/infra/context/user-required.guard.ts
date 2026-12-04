import { Injectable, type CanActivate } from '@nestjs/common';
import { RequestContext } from './request-context.js';

/** Rejects a request without X-User-Id with 401 USER_REQUIRED. */
@Injectable()
export class UserRequiredGuard implements CanActivate {
  constructor(private readonly context: RequestContext) {}

  canActivate(): boolean {
    this.context.requireUserId();
    return true;
  }
}
