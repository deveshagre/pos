import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthService, TOKEN_VERIFIER } from './auth.service';
import { AuthGuard } from './guards/auth.guard';
import { UserIdentityService } from './user-identity.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    UserIdentityService,
    {
      provide: TOKEN_VERIFIER,
      useValue: null,
    },
    AuthService,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
  exports: [AuthService, UserIdentityService],
})
export class AuthModule {}
