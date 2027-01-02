import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createDatabaseClient, eq, inArray, schema } from '@pos/database';
import { AppModule } from '../dist/app.module.js';
import { type LocalAuthConfig } from '../dist/auth/auth.config.js';
import { createLocalDevAccessToken } from '../dist/auth/token-verifier.js';
import {
  type DashboardOverview,
  type EmployeeListItem,
  type EmployeeRoleAssignmentSummary,
  type PaginatedResult,
  type PermissionSummary,
  type RoleWithPermissions,
} from '../dist/admin/admin.types.js';
import { type OnboardedOrganizationSummary } from '../dist/onboarding/onboarding.types.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-admin-test!!';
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

describe('Admin Dashboard HTTP + PostgreSQL integration', () => {
  const databaseUrl = loadRootEnvDatabaseUrl();

  it(
    'supports org/outlet listing, employee search/pagination, invite, status changes, role/permission listing, assign/revoke roles, and dashboard stats with audit logs',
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
      const slug = `admin-test-${suffix}`;
      const ownerEmail = `admin-owner-${suffix}@example.com`;
      const staffEmail = `staff-${suffix}@example.com`;

      const dbClient = createDatabaseClient();
      const app = await NestFactory.create(AppModule, { logger: false });
      await app.listen(0);
      const address = app.getHttpServer().address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const baseUrl = `http://127.0.0.1:${port}`;

      const ownerToken = createLocalDevAccessToken(LOCAL_CONFIG, {
        sub: `cognito-admin-owner-${suffix}`,
        email: ownerEmail,
        username: `owner-${suffix}`,
      });
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      };

      let orgId: string | null = null;
      const userIdsToDelete: string[] = [];

      try {
        // Setup: onboard org with owner + initial outlet.
        const onboardRes = await fetch(`${baseUrl}/onboarding/organizations`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            organization: { name: 'Admin Test Cafe', slug, currency: 'USD' },
            outlet: { name: 'Main Cafe', code: 'MAIN' },
            owner: { fullName: 'Admin Owner' },
          }),
        });
        assert.equal(onboardRes.status, 201);
        const onboarded = (await onboardRes.json()) as OnboardedOrganizationSummary;
        orgId = onboarded.organization.id;
        userIdsToDelete.push(onboarded.employee.userId);

        // 1. Organization details & outlet listing.
        const orgRes = await fetch(`${baseUrl}/organizations/${orgId}`, { headers: authHeaders });
        assert.equal(orgRes.status, 200);
        const orgBody = (await orgRes.json()) as { id: string; slug: string };
        assert.equal(orgBody.slug, slug);

        const outletsRes = await fetch(`${baseUrl}/organizations/${orgId}/outlets`, {
          headers: authHeaders,
        });
        assert.equal(outletsRes.status, 200);
        const outlets = (await outletsRes.json()) as { id: string; code: string }[];
        assert.equal(outlets.length, 1);
        assert.equal(outlets[0]?.code, 'MAIN');

        // 2. Role and permission listing.
        const rolesRes = await fetch(`${baseUrl}/organizations/${orgId}/roles`, {
          headers: authHeaders,
        });
        assert.equal(rolesRes.status, 200);
        const roles = (await rolesRes.json()) as RoleWithPermissions[];
        assert.equal(roles.length, 1);
        const ownerRole = roles[0]!;
        assert.equal(ownerRole.key, 'OWNER');
        assert.ok(ownerRole.permissions.includes('staff:manage'));

        const permsRes = await fetch(`${baseUrl}/organizations/${orgId}/permissions`, {
          headers: authHeaders,
        });
        assert.equal(permsRes.status, 200);
        const perms = (await permsRes.json()) as PermissionSummary[];
        assert.ok(perms.length >= 10);

        // 3. Invite staff member (creates invited user + active employee).
        const inviteRes = await fetch(`${baseUrl}/organizations/${orgId}/employees`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            email: staffEmail,
            fullName: 'Jane Barista',
            employeeCode: 'STAFF-001',
            jobTitle: 'Barista',
            defaultOutletId: onboarded.outlet.id,
          }),
        });
        assert.equal(inviteRes.status, 201);
        const invited = (await inviteRes.json()) as EmployeeListItem;
        userIdsToDelete.push(invited.userId);
        assert.equal(invited.userStatus, 'invited');
        assert.equal(invited.employeeCode, 'STAFF-001');

        // Duplicate invite rejected with 409.
        const dupInviteRes = await fetch(`${baseUrl}/organizations/${orgId}/employees`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            email: staffEmail,
            fullName: 'Jane Duplicate',
            employeeCode: 'STAFF-002',
          }),
        });
        assert.equal(dupInviteRes.status, 409);

        // 4. Employee listing with search & pagination.
        const listRes = await fetch(
          `${baseUrl}/organizations/${orgId}/employees?search=barista&page=1&pageSize=10`,
          { headers: authHeaders },
        );
        assert.equal(listRes.status, 200);
        const listBody = (await listRes.json()) as PaginatedResult<EmployeeListItem>;
        assert.equal(listBody.total, 1);
        assert.equal(listBody.items[0]?.id, invited.id);

        // 5. Deactivate and reactivate employee.
        const deactivateRes = await fetch(
          `${baseUrl}/organizations/${orgId}/employees/${invited.id}/status`,
          {
            method: 'PATCH',
            headers: authHeaders,
            body: JSON.stringify({ status: 'inactive' }),
          },
        );
        assert.equal(deactivateRes.status, 200);
        const deactivated = (await deactivateRes.json()) as EmployeeListItem;
        assert.equal(deactivated.status, 'inactive');

        const reactivateRes = await fetch(
          `${baseUrl}/organizations/${orgId}/employees/${invited.id}/status`,
          {
            method: 'PATCH',
            headers: authHeaders,
            body: JSON.stringify({ status: 'active' }),
          },
        );
        assert.equal(reactivateRes.status, 200);
        assert.equal(((await reactivateRes.json()) as EmployeeListItem).status, 'active');

        // 6. Assign and revoke employee role.
        const assignRes = await fetch(
          `${baseUrl}/organizations/${orgId}/employees/${invited.id}/roles`,
          {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({ roleId: ownerRole.id, outletId: onboarded.outlet.id }),
          },
        );
        assert.equal(assignRes.status, 201);
        const assignment = (await assignRes.json()) as EmployeeRoleAssignmentSummary;
        assert.equal(assignment.outletId, onboarded.outlet.id);

        const revokeRes = await fetch(
          `${baseUrl}/organizations/${orgId}/employees/${invited.id}/roles/${assignment.id}`,
          {
            method: 'DELETE',
            headers: authHeaders,
          },
        );
        assert.equal(revokeRes.status, 200);
        const revoked = (await revokeRes.json()) as { revoked: boolean; assignmentId: string };
        assert.equal(revoked.revoked, true);
        assert.equal(revoked.assignmentId, assignment.id);

        // 7. Dashboard overview statistics + audit logs recorded.
        const dashRes = await fetch(`${baseUrl}/organizations/${orgId}/dashboard`, {
          headers: authHeaders,
        });
        assert.equal(dashRes.status, 200);
        const dash = (await dashRes.json()) as DashboardOverview;
        assert.equal(dash.outlets.total, 1);
        assert.equal(dash.outlets.active, 1);
        assert.equal(dash.employees.total, 2);
        assert.equal(dash.employees.active, 2);
        assert.equal(dash.roles.total, 1);
        const actions = dash.recentAuditLogs.map((l) => l.action);
        assert.ok(actions.includes('organization.onboarded'));
        assert.ok(actions.includes('employee.invited'));
        assert.ok(actions.includes('employee.status_updated'));
        assert.ok(actions.includes('employee_role.assigned'));
        assert.ok(actions.includes('employee_role.revoked'));

        // 8. Unauthorized request without token returns 401.
        const unauthRes = await fetch(`${baseUrl}/organizations/${orgId}/dashboard`);
        assert.equal(unauthRes.status, 401);
      } finally {
        await app.close();
        if (orgId) {
          await dbClient.db
            .delete(schema.auditLogs)
            .where(eq(schema.auditLogs.organizationId, orgId));
          await dbClient.db
            .delete(schema.employeeRoles)
            .where(eq(schema.employeeRoles.organizationId, orgId));
          await dbClient.db.delete(schema.roles).where(eq(schema.roles.organizationId, orgId));
          await dbClient.db
            .delete(schema.employees)
            .where(eq(schema.employees.organizationId, orgId));
          await dbClient.db.delete(schema.outlets).where(eq(schema.outlets.organizationId, orgId));
          await dbClient.db.delete(schema.organizations).where(eq(schema.organizations.id, orgId));
        }
        if (userIdsToDelete.length > 0) {
          await dbClient.db.delete(schema.users).where(inArray(schema.users.id, userIdsToDelete));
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
