import { createHmac, timingSafeEqual } from 'node:crypto';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { JwtExpiredError, JwtInvalidSignatureError } from 'aws-jwt-verify/error';
import { type AuthConfig, type CognitoAuthConfig, type LocalAuthConfig } from './auth.config';
import { type AuthenticatedUser, type TokenVerifier } from './auth.types';

export type TokenVerificationErrorCode = 'EXPIRED' | 'INVALID' | 'MALFORMED';

export class TokenVerificationError extends Error {
  constructor(
    public readonly code: TokenVerificationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'TokenVerificationError';
  }
}

function parseScopes(raw: unknown): string[] {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return [];
  }
  return raw
    .trim()
    .split(/\s+/)
    .filter((s) => s.length > 0);
}

function decodeBase64UrlJson(segment: string, label: string): Record<string, unknown> {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new TokenVerificationError('MALFORMED', `Malformed JWT ${label} encoding.`);
  }
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new TokenVerificationError('MALFORMED', `JWT ${label} must be a JSON object.`);
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof TokenVerificationError) {
      throw err;
    }
    throw new TokenVerificationError('MALFORMED', `Malformed JWT ${label}.`);
  }
}

function signHs256(signingInput: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(signingInput).digest();
}

export class CognitoAccessTokenVerifier implements TokenVerifier {
  private readonly verifier: ReturnType<typeof CognitoJwtVerifier.create>;

  constructor(private readonly config: CognitoAuthConfig) {
    this.verifier = CognitoJwtVerifier.create({
      userPoolId: config.userPoolId,
      tokenUse: 'access',
      clientId: config.clientId,
    });
  }

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    if (token.split('.').length !== 3) {
      throw new TokenVerificationError('MALFORMED', 'Malformed JWT access token.');
    }

    try {
      const payload = await this.verifier.verify(token);
      if (payload.token_use !== 'access') {
        throw new TokenVerificationError('INVALID', 'Only access tokens are accepted.');
      }

      return {
        subject: payload.sub,
        username: typeof payload.username === 'string' ? payload.username : undefined,
        clientId: typeof payload.client_id === 'string' ? payload.client_id : undefined,
        scopes: parseScopes(payload.scope),
        tokenUse: 'access',
        provider: 'cognito',
        issuer: payload.iss,
        issuedAt: payload.iat,
        expiresAt: payload.exp,
        tokenId: typeof payload.jti === 'string' ? payload.jti : undefined,
      };
    } catch (err) {
      if (err instanceof TokenVerificationError) {
        throw err;
      }
      if (err instanceof JwtExpiredError) {
        throw new TokenVerificationError('EXPIRED', 'Access token has expired.');
      }
      if (err instanceof JwtInvalidSignatureError) {
        throw new TokenVerificationError('INVALID', 'Invalid access token signature.');
      }
      throw new TokenVerificationError('INVALID', 'Invalid access token.');
    }
  }
}

/**
 * Isolated local-development JWT verifier (HS256).
 * Strictly disabled when NODE_ENV=production via `getAuthConfig()`.
 */
export class LocalDevAccessTokenVerifier implements TokenVerifier {
  constructor(private readonly config: LocalAuthConfig) {}

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new TokenVerificationError('MALFORMED', 'Malformed JWT access token.');
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string];
    const header = decodeBase64UrlJson(encodedHeader, 'header');
    if (header.alg !== 'HS256') {
      throw new TokenVerificationError('INVALID', 'Unsupported JWT signing algorithm.');
    }

    if (!/^[A-Za-z0-9_-]+$/.test(encodedSignature)) {
      throw new TokenVerificationError('MALFORMED', 'Malformed JWT signature encoding.');
    }

    const expectedSig = signHs256(`${encodedHeader}.${encodedPayload}`, this.config.secret);
    const providedSig = Buffer.from(encodedSignature, 'base64url');
    if (expectedSig.length !== providedSig.length || !timingSafeEqual(expectedSig, providedSig)) {
      throw new TokenVerificationError('INVALID', 'Invalid access token signature.');
    }

    const payload = decodeBase64UrlJson(encodedPayload, 'payload');
    const now = Math.floor(Date.now() / 1000);

    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      throw new TokenVerificationError('INVALID', 'Access token missing valid exp claim.');
    }
    if (payload.exp <= now) {
      throw new TokenVerificationError('EXPIRED', 'Access token has expired.');
    }
    if (typeof payload.nbf === 'number' && payload.nbf > now) {
      throw new TokenVerificationError('INVALID', 'Access token is not yet valid.');
    }
    if (payload.token_use !== 'access') {
      throw new TokenVerificationError('INVALID', 'Only access tokens are accepted.');
    }
    if (payload.iss !== this.config.issuer) {
      throw new TokenVerificationError('INVALID', 'Invalid access token issuer.');
    }
    if (payload.client_id !== this.config.clientId) {
      throw new TokenVerificationError('INVALID', 'Invalid access token client_id.');
    }
    if (typeof payload.sub !== 'string' || payload.sub.trim() === '') {
      throw new TokenVerificationError('INVALID', 'Access token missing valid sub claim.');
    }

    return {
      subject: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      username: typeof payload.username === 'string' ? payload.username : undefined,
      clientId: payload.client_id,
      scopes: parseScopes(payload.scope),
      tokenUse: 'access',
      provider: 'local',
      issuer: payload.iss,
      issuedAt: typeof payload.iat === 'number' ? payload.iat : now,
      expiresAt: payload.exp,
      tokenId: typeof payload.jti === 'string' ? payload.jti : undefined,
    };
  }
}

export interface LocalDevTokenClaims {
  sub: string;
  email?: string;
  username?: string;
  scope?: string;
  jti?: string;
  token_use?: string;
  iss?: string;
  client_id?: string;
  iat?: number;
  exp?: number;
  nbf?: number;
}

/**
 * Helper for local development and automated tests only.
 * Refuses to execute when NODE_ENV=production.
 */
export function createLocalDevAccessToken(
  config: LocalAuthConfig,
  claims: LocalDevTokenClaims,
  expiresInSeconds = 3600,
): string {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('createLocalDevAccessToken is forbidden in production.');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      token_use: 'access',
      iss: config.issuer,
      client_id: config.clientId,
      iat: now,
      exp: now + expiresInSeconds,
      ...claims,
    }),
  ).toString('base64url');

  const signature = signHs256(`${header}.${payload}`, config.secret).toString('base64url');
  return `${header}.${payload}.${signature}`;
}

export function createTokenVerifier(config: AuthConfig): TokenVerifier {
  if (config.mode === 'local') {
    return new LocalDevAccessTokenVerifier(config);
  }
  return new CognitoAccessTokenVerifier(config);
}
