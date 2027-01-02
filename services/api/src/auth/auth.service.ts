import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { getAuthConfig } from './auth.config';
import { type AuthenticatedUser, type TokenVerifier } from './auth.types';
import { createTokenVerifier, TokenVerificationError } from './token-verifier';
import { UserIdentityService } from './user-identity.service';

export const TOKEN_VERIFIER = Symbol('TOKEN_VERIFIER');

@Injectable()
export class AuthService {
  private verifier: TokenVerifier | null;

  constructor(
    @Inject(UserIdentityService) private readonly identityService: UserIdentityService,
    @Inject(TOKEN_VERIFIER) verifier: TokenVerifier | null,
  ) {
    this.verifier = verifier;
  }

  private getVerifier(): TokenVerifier {
    if (!this.verifier) {
      this.verifier = createTokenVerifier(getAuthConfig());
    }
    return this.verifier;
  }

  async authenticateToken(token: string): Promise<AuthenticatedUser> {
    if (!token || token.trim() === '') {
      throw new UnauthorizedException('Missing access token.');
    }

    try {
      const verified = await this.getVerifier().verifyAccessToken(token);
      return this.identityService.resolveIdentity(verified);
    } catch (err) {
      if (err instanceof TokenVerificationError) {
        throw new UnauthorizedException(err.message);
      }
      throw new UnauthorizedException('Unable to authenticate access token.');
    }
  }
}
