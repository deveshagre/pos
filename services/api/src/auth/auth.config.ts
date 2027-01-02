import { type AuthMode } from './auth.types';

export interface CognitoAuthConfig {
  mode: 'cognito';
  region: string;
  userPoolId: string;
  clientId: string;
  issuer: string;
  jwksUri: string;
}

export interface LocalAuthConfig {
  mode: 'local';
  secret: string;
  issuer: string;
  clientId: string;
}

export type AuthConfig = CognitoAuthConfig | LocalAuthConfig;

const MIN_LOCAL_SECRET_LENGTH = 32;
const DEFAULT_LOCAL_ISSUER = 'pos-local-dev';
const DEFAULT_LOCAL_CLIENT_ID = 'pos-local-client';

function requireEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required authentication environment variable: ${name}.`);
  }
  return value;
}

function parseAuthMode(raw: string | undefined): AuthMode {
  const normalized = raw?.trim().toLowerCase();
  if (!normalized || normalized === 'cognito') {
    return 'cognito';
  }
  if (normalized === 'local') {
    return 'local';
  }
  throw new Error(`Invalid AUTH_MODE "${raw}": expected "cognito" or "local".`);
}

export function getAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const mode = parseAuthMode(env.AUTH_MODE);

  if (mode === 'local') {
    if (env.NODE_ENV === 'production') {
      throw new Error('AUTH_MODE=local is strictly forbidden when NODE_ENV=production.');
    }

    const secret = requireEnv(env, 'LOCAL_JWT_SECRET');
    if (secret.length < MIN_LOCAL_SECRET_LENGTH) {
      throw new Error(
        `LOCAL_JWT_SECRET must be at least ${MIN_LOCAL_SECRET_LENGTH} characters long.`,
      );
    }

    return {
      mode: 'local',
      secret,
      issuer: env.LOCAL_JWT_ISSUER?.trim() || DEFAULT_LOCAL_ISSUER,
      clientId: env.LOCAL_JWT_CLIENT_ID?.trim() || DEFAULT_LOCAL_CLIENT_ID,
    };
  }

  const region = requireEnv(env, 'COGNITO_REGION');
  const userPoolId = requireEnv(env, 'COGNITO_USER_POOL_ID');
  const clientId = requireEnv(env, 'COGNITO_CLIENT_ID');
  const issuer =
    env.COGNITO_ISSUER?.trim() || `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
  const jwksUri = env.COGNITO_JWKS_URI?.trim() || `${issuer}/.well-known/jwks.json`;

  return {
    mode: 'cognito',
    region,
    userPoolId,
    clientId,
    issuer,
    jwksUri,
  };
}
