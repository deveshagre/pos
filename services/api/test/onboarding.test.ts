import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createDatabaseClient, eq, schema } from '@pos/database';
import { getPermissionsForRole } from '@pos/permissions';
import { AppModule } from '../dist/app.module.js';
import { type LocalAuthConfig } from '../dist/auth/auth.config.js';
import { type AuthenticatedUser } from '../dist/auth/auth.types.js';
import { createLocalDevAccessToken } from '../dist/auth/token-verifier.js';
import { OnboardingService } from '../dist/onboarding/onboarding.service.js';
import {
  type OnboardedOrganizationSummary,
  type OnboardingDataSource,
} from '../dist/onboarding/onboarding.types.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-onboard-test';
const LOCAL_CONFIG: LocalAuthConfig = {
  mode: 'local',
  secret: TEST_SECRET,
  issuer: 'pos-local-dev',
  clientId: 'pos-local-client',
};

function loadRootEnvDatabaseUrl(): string | undefined {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const raw = readFileSync(resolve(import.meta.dirname, '../../../.env'), 'utf8');
    const line = raw.split('\n').find((l) => l.startsWith('DATABASE_URL='));
    return line?.slice('DATABASE_URL='.length).trim() || undefined;
  } catch {
    return undefined;
  }
}

function makeAuthUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    subject: randomUUID(),
    email: 'owner@example.com',
    username: 'owner',
    clientId: LOCAL_CONFIG.clientId,
    scopes: ['openid'],
    tokenUse: 'access',
    provider: 'local',
    issuer: LOCAL_CONFIG.issuer,
    issuedAt: 1000,
    expiresAt: 9999999999,
    ...overrides,
  };
}

describe('OnboardingService validation', () => {
  const stubResult: OnboardedOrganizationSummary = {
    organization: {
      id: randomUUID(),
      name: 'Bistro',
      slug: 'bistro',
      status: 'active',
      timezone: 'UTC',
      currency: 'USD',
    },
    outlet: {
      id: randomUUID(),
      organizationId: randomUUID(),
      name: 'Main',
      code: 'MAIN',
      status: 'active',
      timezone: null,
      address: null,
      phone: null,
    },
    employee: {
      id: randomUUID(),
      organizationId: randomUUID(),
      userId: randomUUID(),
      defaultOutletId: randomUUID(),
      employeeCode: 'OWNER-001',
      jobTitle: 'Owner',
      status: 'active',
    },
    role: { id: randomUUID(), key: 'OWNER', permissions: [] },
  };

  const mockDataSource: OnboardingDataSource = {
    async onboardOrganization() {
      return stubResult;
    },
    async updateOrganization() {
      return stubResult.organization;
    },
    async createOutlet() {
      return stubResult.outlet;
    },
    async updateOutlet() {
      return stubResult.outlet;
    },
  };

  const service = new OnboardingService(mockDataSource);

  it('rejects invalid organization slug and empty update payloads', async () => {
    await assert.rejects(
      () =>
        service.onboardOrganization(makeAuthUser(), {
          organization: { name: 'Bad Slug', slug: 'INVALID SLUG!!' },
          outlet: { name: 'Main', code: 'MAIN' },
        }),
      BadRequestException,
    );

    const ctx = {
      user: {
        id: randomUUID(),
        email: 'owner@example.com',
        fullName: 'Owner',
        status: 'active' as const,
        isPlatformAdmin: false,
      },
      organization: stubResult.organization,
      outlet: stubResult.outlet,
      employee: {
        id: randomUUID(),
        organizationId: stubResult.organization.id,
        userId: randomUUID(),
        defaultOutletId: stubResult.outlet.id,
        employeeCode: 'OWNER-001',
        status: 'active' as const,
      },
      roleKeys: ['OWNER'],
      permissions: [...getPermissionsForRole('OWNER')],
    };

    await assert.rejects(() => service.updateOrganization(ctx, {}), BadRequestException);
    await assert.rejects(
      () => service.updateOutlet(ctx, stubResult.outlet.id, {}),
      BadRequestException,
    );
  });
});

describe('Onboarding HTTP + PostgreSQL integration', () => {
  const databaseUrl = loadRootEnvDatabaseUrl();

  it(
    'onboards org + outlet + owner atomically, rejects duplicates, supports outlet CRUD & updates, and enforces isolation',
    { skip: !databaseUrl },
    async () => {
      const prevEnv = {
        DATABASE_URL: process.env.DATABASE_URL,
        AUTH_MODE: process.env.AUTH_MODE,
        LOCAL_JWT_SECRET: process.env.LOCAL_JWT_SECRET,
      };
      process.env.DATABASE_URL = databaseUrl;
      process.env.AUTH_MODE = 'local';
      process.env.LOCAL_JWT_SECRET = TEST_SECRET;

      const suffix = randomUUID().slice(0, 8);
      const slug = `test-bistro-${suffix}`;
      const ownerEmail = `owner-${suffix}@example.com`;
      const outsiderEmail = `outsider-${suffix}@example.com`;

      const dbClient = createDatabaseClient();
      const app = await NestFactory.create(AppModule, { logger: false });
      await app.listen(0);
      const address = app.getHttpServer().address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const baseUrl = `http://127.0.0.1:${port}`;

      const ownerToken = createLocalDevAccessToken(LOCAL_CONFIG, {
        sub: `cognito-owner-${suffix}`,
        email: ownerEmail,
        username: `owner-${suffix}`,
      });
      const outsiderToken = createLocalDevAccessToken(LOCAL_CONFIG, {
        sub: `cognito-outsider-${suffix}`,
        email: outsiderEmail,
        username: `outsider-${suffix}`,
      });

      let createdOrgId: string | null = null;
      let createdOwnerUserId: string | null = null;

      try {
        // 1. Unauthenticated onboarding request must fail with 401.
        const unauthRes = await fetch(`${baseUrl}/onboarding/organizations`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            organization: { name: 'Test Bistro', slug },
            outlet: { name: 'Flagship', code: 'MAIN' },
          }),
        });
        assert.equal(unauthRes.status, 401);

        // 2. Authenticated onboarding creates org, first outlet, owner employee, OWNER role + permissions.
        const createRes = await fetch(`${baseUrl}/onboarding/organizations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ownerToken}`,
          },
          body: JSON.stringify({
            organization: {
              name: 'Test Bistro',
              slug,
              timezone: 'Asia/Kolkata',
              currency: 'INR',
            },
            outlet: { name: 'Flagship Outlet', code: 'MAIN', city: 'Ignored' },
            owner: { fullName: 'Test Owner' },
          }),
        });
        assert.equal(createRes.status, 201);
        const onboarded = (await createRes.json()) as OnboardedOrganizationSummary;
        createdOrgId = onboarded.organization.id;
        createdOwnerUserId = onboarded.employee.userId;

        assert.equal(onboarded.organization.slug, slug);
        assert.equal(onboarded.organization.currency, 'INR');
        assert.equal(onboarded.outlet.organizationId, createdOrgId);
        assert.equal(onboarded.outlet.code, 'MAIN');
        assert.equal(onboarded.employee.defaultOutletId, onboarded.outlet.id);
        assert.equal(onboarded.role.key, 'OWNER');
        assert.deepEqual(
          [...onboarded.role.permissions].sort(),
          [...getPermissionsForRole('OWNER')].sort(),
        );

        // 3. Duplicate slug returns 409 Conflict and does not create another org.
        const dupRes = await fetch(`${baseUrl}/onboarding/organizations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ownerToken}`,
          },
          body: JSON.stringify({
            organization: { name: 'Duplicate Bistro', slug },
            outlet: { name: 'Dup Outlet', code: 'DUP' },
          }),
        });
        assert.equal(dupRes.status, 409);

        // 4. Update organization details (owner permitted).
        const updateOrgRes = await fetch(`${baseUrl}/organizations/${createdOrgId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ownerToken}`,
          },
          body: JSON.stringify({ name: 'Test Bistro Updated' }),
        });
        assert.equal(updateOrgRes.status, 200);
        const updatedOrg = (await updateOrgRes.json()) as { name: string };
        assert.equal(updatedOrg.name, 'Test Bistro Updated');

        // 5. Create additional outlet.
        const secondOutletRes = await fetch(`${baseUrl}/organizations/${createdOrgId}/outlets`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ownerToken}`,
          },
          body: JSON.stringify({ name: 'Downtown Branch', code: 'DT-01' }),
        });
        assert.equal(secondOutletRes.status, 201);
        const secondOutlet = (await secondOutletRes.json()) as { id: string; code: string };
        assert.equal(secondOutlet.code, 'DT-01');

        // 6. Duplicate outlet code in same org returns 409.
        const dupOutletRes = await fetch(`${baseUrl}/organizations/${createdOrgId}/outlets`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ownerToken}`,
          },
          body: JSON.stringify({ name: 'Another Downtown', code: 'DT-01' }),
        });
        assert.equal(dupOutletRes.status, 409);

        // 7. Update outlet details.
        const updateOutletRes = await fetch(
          `${baseUrl}/organizations/${createdOrgId}/outlets/${secondOutlet.id}`,
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${ownerToken}`,
            },
            body: JSON.stringify({ name: 'Downtown Flagship', phone: '+91-9999999999' }),
          },
        );
        assert.equal(updateOutletRes.status, 200);
        const updatedOutlet = (await updateOutletRes.json()) as { name: string; phone: string };
        assert.equal(updatedOutlet.name, 'Downtown Flagship');
        assert.equal(updatedOutlet.phone, '+91-9999999999');

        // 8. Cross-organization isolation: outsider (not a member) is rejected.
        const outsiderRes = await fetch(`${baseUrl}/organizations/${createdOrgId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${outsiderToken}`,
          },
          body: JSON.stringify({ name: 'Hacked' }),
        });
        assert.ok(outsiderRes.status === 401 || outsiderRes.status === 403);
      } finally {
        await app.close();
        if (createdOrgId) {
          await dbClient.db
            .delete(schema.auditLogs)
            .where(eq(schema.auditLogs.organizationId, createdOrgId));
          await dbClient.db
            .delete(schema.employeeRoles)
            .where(eq(schema.employeeRoles.organizationId, createdOrgId));
          await dbClient.db
            .delete(schema.roles)
            .where(eq(schema.roles.organizationId, createdOrgId));
          await dbClient.db
            .delete(schema.employees)
            .where(eq(schema.employees.organizationId, createdOrgId));
          await dbClient.db
            .delete(schema.outlets)
            .where(eq(schema.outlets.organizationId, createdOrgId));
          await dbClient.db
            .delete(schema.organizations)
            .where(eq(schema.organizations.id, createdOrgId));
        }
        if (createdOwnerUserId) {
          await dbClient.db.delete(schema.users).where(eq(schema.users.id, createdOwnerUserId));
        }
        await dbClient.disconnect();

        for (const [key, value] of Object.entries(prevEnv)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    },
  );
});
