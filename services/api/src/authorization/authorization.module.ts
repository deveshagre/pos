import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DrizzleAuthorizationRepository } from './authorization.repository';
import { AUTHORIZATION_DATA_SOURCE, AuthorizationService } from './authorization.service';
import { AuthorizationGuard } from './guards/authorization.guard';

@Global()
@Module({
  providers: [
    DrizzleAuthorizationRepository,
    {
      provide: AUTHORIZATION_DATA_SOURCE,
      useExisting: DrizzleAuthorizationRepository,
    },
    AuthorizationService,
    {
      provide: APP_GUARD,
      useClass: AuthorizationGuard,
    },
  ],
  exports: [AuthorizationService],
})
export class AuthorizationModule {}
