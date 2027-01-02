import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import 'reflect-metadata';
import {
  type ExecutionContext,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type AuthenticatedUser } from '../dist/auth/auth.types.js';
import { AuthorizationService } from '../dist/authorization/authorization.service.js';
import {
  type AuthorizationDataSource,
  type AuthorizationRequest,
  type DbEmployeeRecord,
  type DbOrganizationRecord,
  type DbOutletRecord,
  type DbUserRecord,
  type RoleAssignmentRecord,
} from '../dist/authorization/authorization.types.js';
import {
  REQUIRE_ORG_ACCESS_KEY,
  REQUIRE_OUTLET_ACCESS_KEY,
  REQUIRED_PERMISSIONS_KEY,
  REQUIRED_ROLES_KEY,
} from '../dist/authorization/decorators/authorization.decorators.js';
import { AuthorizationGuard } from '../dist/authorization/guards/authorization.guard.js';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const OUTLET_A1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const OUTLET_A2_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const OUTLET_B1_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const USER_ALICE_ID = '33333333-3333-4333-8333-333333333333';
const USER_SUSPENDED_ID = '44444444-4444-4444-8444-444444444444';
const USER_UNKNOWN_ID = '55555555-5555-4555-8555-555555555555';
const EMP_ALICE_ORG_A = '66666666-6666-4666-8666-666666666666';

function makeAuthUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    subject: USER_ALICE_ID,
    email: 'alice@org-a.com',
    username: 'alice',
    clientId: 'pos-local-client',
    scopes: ['openid'],
    tokenUse: 'access',
    provider: 'local',
    issuer: 'pos-local-dev',
    issuedAt: 1000,
    expiresAt: 9999999999,
    ...overrides,
  };
}

function createInMemoryDataSource(options?: {
  orgAStatus?: DbOrganizationRecord['status'];
  employeeStatus?: DbEmployeeRecord['status'];
  outletA1Status?: DbOutletRecord['status'];
  assignments?: RoleAssignmentRecord[];
}): AuthorizationDataSource {
  const users: DbUserRecord[] = [
    {
      id: USER_ALICE_ID,
      email: 'alice@org-a.com',
      fullName: 'Alice Owner',
      status: 'active',
      isPlatformAdmin: false,
    },
    {
      id: USER_SUSPENDED_ID,
      email: 'suspended@org-a.com',
      fullName: 'Suspended User',
      status: 'suspended',
      isPlatformAdmin: false,
    },
  ];

  const orgs: DbOrganizationRecord[] = [
    { id: ORG_A_ID, name: 'Org A', slug: 'org-a', status: options?.orgAStatus ?? 'active' },
    { id: ORG_B_ID, name: 'Org B', slug: 'org-b', status: 'active' },
  ];

  const outlets: DbOutletRecord[] = [
    {
      id: OUTLET_A1_ID,
      organizationId: ORG_A_ID,
      name: 'Outlet A1',
      code: 'A1',
      status: options?.outletA1Status ?? 'active',
    },
    {
      id: OUTLET_A2_ID,
      organizationId: ORG_A_ID,
      name: 'Outlet A2',
      code: 'A2',
      status: 'active',
    },
    {
      id: OUTLET_B1_ID,
      organizationId: ORG_B_ID,
      name: 'Outlet B1',
      code: 'B1',
      status: 'active',
    },
  ];

  const employees: DbEmployeeRecord[] = [
    {
      id: EMP_ALICE_ORG_A,
      organizationId: ORG_A_ID,
      userId: USER_ALICE_ID,
      defaultOutletId: OUTLET_A1_ID,
      employeeCode: 'E001',
      status: options?.employeeStatus ?? 'active',
    },
  ];

  const assignments: RoleAssignmentRecord[] = options?.assignments ?? [
    {
      roleId: 'r-manager',
      roleKey: 'MANAGER',
      outletId: OUTLET_A1_ID,
      permissionKeys: ['orders:create', 'orders:void'],
    },
  ];

  return {
    async findUserById(id) {
      return users.find((u) => u.id === id) ?? null;
    },
    async findUserByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async findOrganizationById(id) {
      return orgs.find((o) => o.id === id) ?? null;
    },
    async findOutletInOrganization(orgId, outletId) {
      return outlets.find((o) => o.organizationId === orgId && o.id === outletId) ?? null;
    },
    async findEmployee(orgId, userId) {
      return employees.find((e) => e.organizationId === orgId && e.userId === userId) ?? null;
    },
    async findEmployeeRoleAssignments(_orgId, employeeId, outletId) {
      if (employeeId !== EMP_ALICE_ORG_A) return [];
      return assignments.filter((a) =>
        outletId ? a.outletId === null || a.outletId === outletId : a.outletId === null,
      );
    },
  };
}

function createGuardFixture(
  request: AuthorizationRequest,
  meta: {
    requireOrg?: boolean;
    requireOutlet?: boolean;
    roles?: string[];
    permissions?: string[];
  },
) {
  const reflector = new Reflector();
  reflector.getAllAndOverride = <T>(key: string): T => {
    if (key === REQUIRE_ORG_ACCESS_KEY) return meta.requireOrg as T;
    if (key === REQUIRE_OUTLET_ACCESS_KEY) return meta.requireOutlet as T;
    if (key === REQUIRED_ROLES_KEY) return meta.roles as T;
    if (key === REQUIRED_PERMISSIONS_KEY) return meta.permissions as T;
    return undefined as T;
  };

  const context = {
    getHandler: () => () => undefined,
    getClass: () => class DummyController {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;

  return { reflector, context };
}

describe('AuthorizationService', () => {
  it('resolves user by UUID and fallback by normalized email', async () => {
    const service = new AuthorizationService(createInMemoryDataSource());
    const byId = await service.resolveDbUser(makeAuthUser());
    assert.equal(byId.id, USER_ALICE_ID);

    const byEmail = await service.resolveDbUser(
      makeAuthUser({ subject: 'non-uuid-cognito-sub', email: 'ALICE@ORG-A.COM' }),
    );
    assert.equal(byEmail.id, USER_ALICE_ID);
  });

  it('returns 401 for unregistered user and 403 for suspended user', async () => {
    const service = new AuthorizationService(createInMemoryDataSource());
    await assert.rejects(
      () => service.resolveDbUser(makeAuthUser({ subject: USER_UNKNOWN_ID, email: undefined })),
      UnauthorizedException,
    );
    await assert.rejects(
      () => service.resolveDbUser(makeAuthUser({ subject: USER_SUSPENDED_ID })),
      ForbiddenException,
    );
  });

  it('returns 404 for invalid/missing org and 403 for inactive org', async () => {
    const service = new AuthorizationService(createInMemoryDataSource());
    await assert.rejects(
      () => service.authorize(makeAuthUser(), { organizationId: 'not-a-uuid' }),
      NotFoundException,
    );
    await assert.rejects(
      () =>
        service.authorize(makeAuthUser(), {
          organizationId: '99999999-9999-4999-8999-999999999999',
        }),
      NotFoundException,
    );

    const suspendedOrgService = new AuthorizationService(
      createInMemoryDataSource({ orgAStatus: 'suspended' }),
    );
    await assert.rejects(
      () => suspendedOrgService.authorize(makeAuthUser(), { organizationId: ORG_A_ID }),
      ForbiddenException,
    );
  });

  it('prevents cross-organization access (403) and terminated employees (403)', async () => {
    const service = new AuthorizationService(createInMemoryDataSource());
    await assert.rejects(
      () => service.authorize(makeAuthUser(), { organizationId: ORG_B_ID }),
      ForbiddenException,
    );

    const terminatedService = new AuthorizationService(
      createInMemoryDataSource({ employeeStatus: 'terminated' }),
    );
    await assert.rejects(
      () => terminatedService.authorize(makeAuthUser(), { organizationId: ORG_A_ID }),
      ForbiddenException,
    );
  });

  it('returns 404 when accessing an outlet belonging to another organization', async () => {
    const service = new AuthorizationService(createInMemoryDataSource());
    await assert.rejects(
      () =>
        service.authorize(makeAuthUser(), {
          organizationId: ORG_A_ID,
          outletId: OUTLET_B1_ID,
          requireOutletAccess: true,
        }),
      NotFoundException,
    );
  });

  it('prevents cross-outlet access when employee lacks assignment for target outlet', async () => {
    const service = new AuthorizationService(createInMemoryDataSource());
    await assert.rejects(
      () =>
        service.authorize(makeAuthUser(), {
          organizationId: ORG_A_ID,
          outletId: OUTLET_A2_ID,
          requireOutletAccess: true,
        }),
      ForbiddenException,
    );
  });

  it('allows outlet access for assigned outlet and for org-wide role assignments', async () => {
    const outletScoped = new AuthorizationService(createInMemoryDataSource());
    const ctx1 = await outletScoped.authorize(makeAuthUser(), {
      organizationId: ORG_A_ID,
      outletId: OUTLET_A1_ID,
      requireOutletAccess: true,
      requiredRoles: ['MANAGER'],
      requiredPermissions: ['orders:create', 'orders:void'],
    });
    assert.equal(ctx1.outlet?.id, OUTLET_A1_ID);
    assert.deepEqual(ctx1.roleKeys, ['MANAGER']);
    assert.deepEqual(ctx1.permissions, ['orders:create', 'orders:void']);

    const orgWide = new AuthorizationService(
      createInMemoryDataSource({
        assignments: [
          {
            roleId: 'r-owner',
            roleKey: 'OWNER',
            outletId: null,
            permissionKeys: ['settings:manage'],
          },
        ],
      }),
    );
    const ctx2 = await orgWide.authorize(makeAuthUser(), {
      organizationId: ORG_A_ID,
      outletId: OUTLET_A2_ID,
      requireOutletAccess: true,
      requiredPermissions: ['settings:manage'],
    });
    assert.equal(ctx2.outlet?.id, OUTLET_A2_ID);
    assert.deepEqual(ctx2.roleKeys, ['OWNER']);
  });

  it('returns 403 when missing required roles or permissions', async () => {
    const service = new AuthorizationService(createInMemoryDataSource());
    await assert.rejects(
      () =>
        service.authorize(makeAuthUser(), {
          organizationId: ORG_A_ID,
          outletId: OUTLET_A1_ID,
          requiredRoles: ['OWNER'],
        }),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.authorize(makeAuthUser(), {
          organizationId: ORG_A_ID,
          outletId: OUTLET_A1_ID,
          requiredPermissions: ['orders:create', 'settings:manage'],
        }),
      ForbiddenException,
    );
  });
});

describe('AuthorizationGuard', () => {
  const service = new AuthorizationService(createInMemoryDataSource());

  it('passes through when route has no authorization metadata', async () => {
    const request: AuthorizationRequest = { headers: {} };
    const { reflector, context } = createGuardFixture(request, {});
    const guard = new AuthorizationGuard(reflector, service);
    assert.equal(await guard.canActivate(context), true);
  });

  it('returns 401 when request.user is missing on decorated route', async () => {
    const request: AuthorizationRequest = { headers: {}, params: { organizationId: ORG_A_ID } };
    const { reflector, context } = createGuardFixture(request, { requireOrg: true });
    const guard = new AuthorizationGuard(reflector, service);
    await assert.rejects(() => guard.canActivate(context), UnauthorizedException);
  });

  it('returns 404 when organizationId is missing', async () => {
    const request: AuthorizationRequest = { headers: {}, user: makeAuthUser() };
    const { reflector, context } = createGuardFixture(request, { requireOrg: true });
    const guard = new AuthorizationGuard(reflector, service);
    await assert.rejects(() => guard.canActivate(context), NotFoundException);
  });

  it('attaches AuthorizationContext using route params and headers', async () => {
    const request: AuthorizationRequest = {
      headers: {
        'x-organization-id': ORG_A_ID,
        'x-outlet-id': OUTLET_A1_ID,
      },
      user: makeAuthUser(),
    };
    const { reflector, context } = createGuardFixture(request, {
      requireOutlet: true,
      permissions: ['orders:void'],
    });
    const guard = new AuthorizationGuard(reflector, service);
    assert.equal(await guard.canActivate(context), true);
    assert.equal(request.authContext?.organization.id, ORG_A_ID);
    assert.equal(request.authContext?.outlet?.id, OUTLET_A1_ID);
    assert.ok(request.authContext?.permissions.includes('orders:void'));
  });
});
