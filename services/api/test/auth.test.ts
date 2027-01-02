import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import 'reflect-metadata';
import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { getAuthConfig, type LocalAuthConfig } from '../dist/auth/auth.config.js';
import { AuthService } from '../dist/auth/auth.service.js';
import { type AuthenticatedRequest } from '../dist/auth/auth.types.js';
import { IS_PUBLIC_KEY } from '../dist/auth/decorators/public.decorator.js';
import { AuthGuard } from '../dist/auth/guards/auth.guard.js';
import {
  createLocalDevAccessToken,
  LocalDevAccessTokenVerifier,
  TokenVerificationError,
} from '../dist/auth/token-verifier.js';
import { UserIdentityService } from '../dist/auth/user-identity.service.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-local-test';
const LOCAL_CONFIG: LocalAuthConfig = {
  mode: 'local',
  secret: TEST_SECRET,
  issuer: 'pos-local-dev',
  clientId: 'pos-local-client',
};

function mockExecutionContext(
  request: AuthenticatedRequest,
  isPublic = false,
): { context: ExecutionContext; reflector: Reflector } {
  const handler = () => undefined;
  class DummyController {}
  const reflector = new Reflector();
  reflector.getAllAndOverride = <T>(key: string): T => {
    if (key === IS_PUBLIC_KEY) {
      return isPublic as T;
    }
    return undefined as T;
  };

  const context = {
    getHandler: () => handler,
    getClass: () => DummyController,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;

  return { context, reflector };
}

describe('getAuthConfig', () => {
  it('defaults to cognito mode and computes issuer and jwksUri', () => {
    const config = getAuthConfig({
      COGNITO_REGION: 'ap-south-1',
      COGNITO_USER_POOL_ID: 'ap-south-1_abc123',
      COGNITO_CLIENT_ID: 'client123',
    });

    assert.equal(config.mode, 'cognito');
    if (config.mode === 'cognito') {
      assert.equal(config.issuer, 'https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_abc123');
      assert.equal(
        config.jwksUri,
        'https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_abc123/.well-known/jwks.json',
      );
    }
  });

  it('rejects missing Cognito environment variables', () => {
    assert.throws(() => getAuthConfig({ AUTH_MODE: 'cognito' }), /COGNITO_REGION/);
  });

  it('rejects invalid AUTH_MODE', () => {
    assert.throws(() => getAuthConfig({ AUTH_MODE: 'magic' }), /Invalid AUTH_MODE/);
  });

  it('forbids AUTH_MODE=local in production', () => {
    assert.throws(
      () =>
        getAuthConfig({
          NODE_ENV: 'production',
          AUTH_MODE: 'local',
          LOCAL_JWT_SECRET: TEST_SECRET,
        }),
      /strictly forbidden/,
    );
  });

  it('rejects weak LOCAL_JWT_SECRET', () => {
    assert.throws(
      () =>
        getAuthConfig({
          NODE_ENV: 'test',
          AUTH_MODE: 'local',
          LOCAL_JWT_SECRET: 'too-short',
        }),
      /at least 32 characters/,
    );
  });
});

describe('LocalDevAccessTokenVerifier', () => {
  const verifier = new LocalDevAccessTokenVerifier(LOCAL_CONFIG);

  it('verifies a valid access token and resolves identity without authz fields', async () => {
    const token = createLocalDevAccessToken(LOCAL_CONFIG, {
      sub: 'user-123',
      email: 'alice@example.com',
      username: 'alice',
      scope: 'openid profile pos.api',
      jti: 'tok-1',
    });

    const user = await verifier.verifyAccessToken(token);
    assert.equal(user.subject, 'user-123');
    assert.equal(user.email, 'alice@example.com');
    assert.equal(user.username, 'alice');
    assert.deepEqual(user.scopes, ['openid', 'profile', 'pos.api']);
    assert.equal(user.tokenUse, 'access');
    assert.equal(user.provider, 'local');
    assert.equal(user.tokenId, 'tok-1');
    assert.equal('organizationId' in user, false);
    assert.equal('outletId' in user, false);
    assert.equal('password' in user, false);
    assert.equal('passwordHash' in user, false);
  });

  it('rejects expired tokens', async () => {
    const token = createLocalDevAccessToken(LOCAL_CONFIG, { sub: 'user-123' }, -60);
    await assert.rejects(
      () => verifier.verifyAccessToken(token),
      (err: unknown) => err instanceof TokenVerificationError && err.code === 'EXPIRED',
    );
  });

  it('rejects tokens not yet valid (nbf in future)', async () => {
    const future = Math.floor(Date.now() / 1000) + 600;
    const token = createLocalDevAccessToken(LOCAL_CONFIG, { sub: 'user-123', nbf: future });
    await assert.rejects(
      () => verifier.verifyAccessToken(token),
      (err: unknown) => err instanceof TokenVerificationError && err.code === 'INVALID',
    );
  });

  it('rejects tokens signed with wrong secret', async () => {
    const wrongConfig = { ...LOCAL_CONFIG, secret: 'different-secret-that-is-also-32-chars!!' };
    const token = createLocalDevAccessToken(wrongConfig, { sub: 'user-123' });
    await assert.rejects(
      () => verifier.verifyAccessToken(token),
      (err: unknown) => err instanceof TokenVerificationError && err.code === 'INVALID',
    );
  });

  it('rejects id tokens (token_use !== access)', async () => {
    const token = createLocalDevAccessToken(LOCAL_CONFIG, { sub: 'user-123', token_use: 'id' });
    await assert.rejects(
      () => verifier.verifyAccessToken(token),
      (err: unknown) => err instanceof TokenVerificationError && err.code === 'INVALID',
    );
  });

  it('rejects wrong issuer and wrong client_id', async () => {
    const wrongIss = createLocalDevAccessToken(LOCAL_CONFIG, {
      sub: 'user-123',
      iss: 'other-issuer',
    });
    const wrongClient = createLocalDevAccessToken(LOCAL_CONFIG, {
      sub: 'user-123',
      client_id: 'other-client',
    });

    await assert.rejects(() => verifier.verifyAccessToken(wrongIss), TokenVerificationError);
    await assert.rejects(() => verifier.verifyAccessToken(wrongClient), TokenVerificationError);
  });

  it('rejects alg=none unsigned tokens', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: 'user-123',
        token_use: 'access',
        iss: LOCAL_CONFIG.issuer,
        client_id: LOCAL_CONFIG.clientId,
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    await assert.rejects(
      () => verifier.verifyAccessToken(`${header}.${payload}.sig`),
      (err: unknown) => err instanceof TokenVerificationError && err.code === 'INVALID',
    );
  });

  it('rejects malformed tokens', async () => {
    for (const bad of ['not-a-jwt', 'only.two', 'a.b.c.d', '!!!.@@@.###']) {
      await assert.rejects(
        () => verifier.verifyAccessToken(bad),
        (err: unknown) => err instanceof TokenVerificationError && err.code === 'MALFORMED',
      );
    }
  });
});

describe('AuthGuard', () => {
  const verifier = new LocalDevAccessTokenVerifier(LOCAL_CONFIG);
  const authService = new AuthService(new UserIdentityService(), verifier);

  it('allows @Public() routes without Authorization header', async () => {
    const request: AuthenticatedRequest = { headers: {} };
    const { context, reflector } = mockExecutionContext(request, true);
    const guard = new AuthGuard(reflector, authService);

    assert.equal(await guard.canActivate(context), true);
    assert.equal(request.user, undefined);
  });

  it('rejects missing or malformed Authorization headers', async () => {
    const headersList: Record<string, string | undefined>[] = [
      {},
      { authorization: 'Basic abc123' },
      { authorization: 'Bearer' },
      { authorization: 'Bearer one two' },
    ];

    for (const headers of headersList) {
      const request: AuthenticatedRequest = { headers };
      const { context, reflector } = mockExecutionContext(request, false);
      const guard = new AuthGuard(reflector, authService);

      await assert.rejects(() => guard.canActivate(context), UnauthorizedException);
    }
  });

  it('attaches authenticated user for valid Bearer access token', async () => {
    const token = createLocalDevAccessToken(LOCAL_CONFIG, { sub: 'user-456', username: 'bob' });
    const request: AuthenticatedRequest = { headers: { authorization: `Bearer ${token}` } };
    const { context, reflector } = mockExecutionContext(request, false);
    const guard = new AuthGuard(reflector, authService);

    assert.equal(await guard.canActivate(context), true);
    assert.equal(request.user?.subject, 'user-456');
    assert.equal(request.user?.username, 'bob');
  });
});

describe('HTTP integration (AppModule)', () => {
  it('protects routes by default while keeping health endpoints public', async () => {
    const prevMode = process.env.AUTH_MODE;
    const prevSecret = process.env.LOCAL_JWT_SECRET;
    process.env.AUTH_MODE = 'local';
    process.env.LOCAL_JWT_SECRET = TEST_SECRET;

    const app = await NestFactory.create(AppModule, { logger: false });
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthRes.status, 200);

      const healthDbRes = await fetch(`${baseUrl}/health/db`);
      assert.notEqual(healthDbRes.status, 401);

      const noAuthRes = await fetch(`${baseUrl}/auth/me`);
      assert.equal(noAuthRes.status, 401);

      const expiredToken = createLocalDevAccessToken(LOCAL_CONFIG, { sub: 'user-789' }, -10);
      const expiredRes = await fetch(`${baseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${expiredToken}` },
      });
      assert.equal(expiredRes.status, 401);

      const validToken = createLocalDevAccessToken(LOCAL_CONFIG, {
        sub: 'user-789',
        username: 'charlie',
      });
      const validRes = await fetch(`${baseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${validToken}` },
      });
      assert.equal(validRes.status, 200);
      const body = (await validRes.json()) as { subject: string; username: string };
      assert.equal(body.subject, 'user-789');
      assert.equal(body.username, 'charlie');
    } finally {
      await app.close();
      if (prevMode === undefined) delete process.env.AUTH_MODE;
      else process.env.AUTH_MODE = prevMode;
      if (prevSecret === undefined) delete process.env.LOCAL_JWT_SECRET;
      else process.env.LOCAL_JWT_SECRET = prevSecret;
    }
  });
});
