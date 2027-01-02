export type AuthMode = 'cognito' | 'local';

export interface AuthenticatedUser {
  /** Identity provider unique subject identifier (JWT `sub` claim). */
  subject: string;
  email?: string;
  username?: string;
  clientId?: string;
  scopes: string[];
  tokenUse: 'access';
  provider: AuthMode;
  issuer: string;
  issuedAt: number;
  expiresAt: number;
  tokenId?: string;
}

export interface AuthenticatedRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthenticatedUser;
}

export interface TokenVerifier {
  verifyAccessToken(token: string): Promise<AuthenticatedUser>;
}
