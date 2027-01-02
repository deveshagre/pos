import { Injectable } from '@nestjs/common';
import { type AuthenticatedUser } from './auth.types';

/**
 * Resolves the authenticated user identity from a verified access token.
 * Intentionally keeps organization/outlet scoping and RBAC authorization separate.
 */
@Injectable()
export class UserIdentityService {
  resolveIdentity(verifiedUser: AuthenticatedUser): AuthenticatedUser {
    return {
      subject: verifiedUser.subject,
      email: verifiedUser.email,
      username: verifiedUser.username,
      clientId: verifiedUser.clientId,
      scopes: [...verifiedUser.scopes],
      tokenUse: 'access',
      provider: verifiedUser.provider,
      issuer: verifiedUser.issuer,
      issuedAt: verifiedUser.issuedAt,
      expiresAt: verifiedUser.expiresAt,
      tokenId: verifiedUser.tokenId,
    };
  }
}
