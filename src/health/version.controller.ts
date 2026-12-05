import { Controller, Get } from '@nestjs/common';

export interface VersionInfo {
  sha: string;
}

@Controller('version')
export class VersionController {
  // The commit the image was built from: the Dockerfile bakes the GIT_SHA build arg into the
  // environment. Outside a built image it is "unknown" (docs/lab-4/spec.md, Design: Endpoints).
  @Get()
  get(): VersionInfo {
    return { sha: process.env.GIT_SHA || 'unknown' };
  }
}
