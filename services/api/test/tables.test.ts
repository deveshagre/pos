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
import type { OnboardedOrganizationSummary } from '../dist/onboarding/onboarding.types.js';
import type { DiningTableSummary, FloorSummary } from '../dist/tables/tables.types.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-tables-test!';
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

describe('Table & Floor Management HTTP + PostgreSQL integration', () => {
  const databaseUrl = loadRootEnvDatabaseUrl();

  it(
    'supports floors/tables CRUD, reordering, statuses, constraints, isolation, and audit logs',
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
      const dbClient = createDatabaseClient();
      const app = await NestFactory.create(AppModule, { logger: false });
      await app.listen(0);
      const address = app.getHttpServer().address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const baseUrl = `http://127.0.0.1:${port}`;

      const ownerAToken = createLocalDevAccessToken(LOCAL_CONFIG, {
        sub: `table-owner-a-${suffix}`,
        email: `table-owner-a-${suffix}@example.com`,
        username: `table-owner-a-${suffix}`,
      });
      const ownerBToken = createLocalDevAccessToken(LOCAL_CONFIG, {
        sub: `table-owner-b-${suffix}`,
        email: `table-owner-b-${suffix}@example.com`,
        username: `table-owner-b-${suffix}`,
      });

      const headersA = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerAToken}`,
      };
      const headersB = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerBToken}`,
      };

      const orgIdsToClean: string[] = [];
      const userIdsToClean: string[] = [];

      try {
        const onboardARes = await fetch(`${baseUrl}/onboarding/organizations`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({
            organization: { name: 'Dining Org A', slug: `dining-a-${suffix}`, currency: 'USD' },
            outlet: { name: 'Main Branch', code: 'A1' },
          }),
        });
        assert.equal(onboardARes.status, 201);
        const orgA = (await onboardARes.json()) as OnboardedOrganizationSummary;
        orgIdsToClean.push(orgA.organization.id);
        userIdsToClean.push(orgA.employee.userId);

        const onboardBRes = await fetch(`${baseUrl}/onboarding/organizations`, {
          method: 'POST',
          headers: headersB,
          body: JSON.stringify({
            organization: { name: 'Dining Org B', slug: `dining-b-${suffix}`, currency: 'USD' },
            outlet: { name: 'Other Branch', code: 'B1' },
          }),
        });
        assert.equal(onboardBRes.status, 201);
        const orgB = (await onboardBRes.json()) as OnboardedOrganizationSummary;
        orgIdsToClean.push(orgB.organization.id);
        userIdsToClean.push(orgB.employee.userId);

        const outletA2Res = await fetch(
          `${baseUrl}/organizations/${orgA.organization.id}/outlets`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Rooftop Branch', code: 'A2' }),
          },
        );
        assert.equal(outletA2Res.status, 201);
        const outletA2 = (await outletA2Res.json()) as { id: string };

        const orgAId = orgA.organization.id;
        const outletA1Id = orgA.outlet.id;
        const outletA2Id = outletA2.id;

        // 1. Create multiple floors + reorder.
        const mainFloorRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/floors`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Main Dining', slug: 'main-dining', displayOrder: 0 }),
          },
        );
        assert.equal(mainFloorRes.status, 201);
        const mainFloor = (await mainFloorRes.json()) as FloorSummary;

        const patioFloorRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/floors`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({
              name: 'Garden Patio',
              slug: 'garden-patio',
              description: 'Outdoor covered seating',
              displayOrder: 1,
            }),
          },
        );
        assert.equal(patioFloorRes.status, 201);
        const patioFloor = (await patioFloorRes.json()) as FloorSummary;

        // Duplicate slug rejected with 409.
        const dupFloorRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/floors`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Duplicate Patio', slug: 'garden-patio' }),
          },
        );
        assert.equal(dupFloorRes.status, 409);

        const reorderFloorsRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/floors/reorder`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({
              items: [
                { id: patioFloor.id, displayOrder: 0 },
                { id: mainFloor.id, displayOrder: 1 },
              ],
            }),
          },
        );
        assert.equal(reorderFloorsRes.status, 200);

        // 2. Create tables with QR identifier, capacity, name & description.
        const qrA1 = `qr-${suffix}-t1`;
        const t1Res = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({
              floorId: mainFloor.id,
              tableNumber: 'T1',
              name: 'Window Booth',
              capacity: 4,
              description: 'Corner table near front window',
              qrCodeIdentifier: qrA1,
              displayOrder: 0,
            }),
          },
        );
        assert.equal(t1Res.status, 201);
        const t1 = (await t1Res.json()) as DiningTableSummary;
        assert.equal(t1.status, 'available');
        assert.equal(t1.qrCodeIdentifier, qrA1);

        const t2Res = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({
              floorId: mainFloor.id,
              tableNumber: 'T2',
              capacity: 6,
              displayOrder: 1,
            }),
          },
        );
        assert.equal(t2Res.status, 201);
        const t2 = (await t2Res.json()) as DiningTableSummary;

        // Invalid capacity rejected (400).
        const badCapRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ floorId: mainFloor.id, tableNumber: 'T99', capacity: 0 }),
          },
        );
        assert.equal(badCapRes.status, 400);

        // Duplicate table number in same outlet rejected (409).
        const dupTableNumRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ floorId: patioFloor.id, tableNumber: 'T1', capacity: 2 }),
          },
        );
        assert.equal(dupTableNumRes.status, 409);

        // 3. Duplicate QR code rejected even on another outlet (409).
        const outletA2FloorRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA2Id}/floors`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Roof Deck', slug: 'roof-deck' }),
          },
        );
        assert.equal(outletA2FloorRes.status, 201);
        const outletA2Floor = (await outletA2FloorRes.json()) as FloorSummary;

        const dupQrRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA2Id}/tables`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({
              floorId: outletA2Floor.id,
              tableNumber: 'R1',
              capacity: 2,
              qrCodeIdentifier: qrA1,
            }),
          },
        );
        assert.equal(dupQrRes.status, 409);

        // 4. Table status transitions: available -> occupied -> reserved -> blocked.
        for (const status of ['occupied', 'reserved', 'blocked', 'available'] as const) {
          const statusRes = await fetch(
            `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables/${t1.id}/status`,
            {
              method: 'PATCH',
              headers: headersA,
              body: JSON.stringify({ status }),
            },
          );
          assert.equal(statusRes.status, 200);
          assert.equal(((await statusRes.json()) as DiningTableSummary).status, status);
        }

        // Invalid status rejected (400).
        const badStatusRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables/${t1.id}/status`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({ status: 'cleaning' }),
          },
        );
        assert.equal(badStatusRes.status, 400);

        // 5. Reorder tables & move table to another floor in same outlet.
        const reorderTablesRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables/reorder`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({
              items: [
                { id: t2.id, displayOrder: 0 },
                { id: t1.id, displayOrder: 1 },
              ],
            }),
          },
        );
        assert.equal(reorderTablesRes.status, 200);

        const moveRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables/${t2.id}`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({ floorId: patioFloor.id, name: 'Patio Center' }),
          },
        );
        assert.equal(moveRes.status, 200);
        assert.equal(((await moveRes.json()) as DiningTableSummary).floorId, patioFloor.id);

        // 6. Floors listing reflects reorder and nested tables.
        const floorsListRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/floors`,
          { headers: headersA },
        );
        assert.equal(floorsListRes.status, 200);
        const floors = (await floorsListRes.json()) as FloorSummary[];
        assert.deepEqual(
          floors.map((f) => f.slug),
          ['garden-patio', 'main-dining'],
        );
        assert.equal(floors[0]?.tables?.length, 1);
        assert.equal(floors[1]?.tables?.length, 1);

        // 7. Prevent deleting a floor while tables exist (409).
        const deleteNonEmptyRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/floors/${mainFloor.id}`,
          { method: 'DELETE', headers: headersA },
        );
        assert.equal(deleteNonEmptyRes.status, 409);

        // 8. Cross-outlet & cross-org isolation.
        const crossOutletCreateRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA2Id}/tables`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ floorId: mainFloor.id, tableNumber: 'X1', capacity: 4 }),
          },
        );
        assert.equal(crossOutletCreateRes.status, 404);

        const crossOutletMoveRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables/${t1.id}`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({ floorId: outletA2Floor.id }),
          },
        );
        assert.equal(crossOutletMoveRes.status, 404);

        const crossOrgRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/floors`,
          { headers: headersB },
        );
        assert.equal(crossOrgRes.status, 403);

        // 9. Delete table and then delete empty floor.
        const delT1Res = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables/${t1.id}`,
          { method: 'DELETE', headers: headersA },
        );
        assert.equal(delT1Res.status, 200);

        const delFloorRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/floors/${mainFloor.id}`,
          { method: 'DELETE', headers: headersA },
        );
        assert.equal(delFloorRes.status, 200);

        // 10. Audit logs recorded.
        const auditRows = await dbClient.db
          .select({ action: schema.auditLogs.action })
          .from(schema.auditLogs)
          .where(eq(schema.auditLogs.organizationId, orgAId));
        const actions = new Set(auditRows.map((r) => r.action));
        assert.ok(actions.has('floor.created'));
        assert.ok(actions.has('floors.reordered'));
        assert.ok(actions.has('table.created'));
        assert.ok(actions.has('table.status_updated'));
        assert.ok(actions.has('tables.reordered'));
        assert.ok(actions.has('table.deleted'));
        assert.ok(actions.has('floor.deleted'));
      } finally {
        await app.close();
        for (const oid of orgIdsToClean) {
          await dbClient.db
            .delete(schema.diningTables)
            .where(eq(schema.diningTables.organizationId, oid));
          await dbClient.db.delete(schema.floors).where(eq(schema.floors.organizationId, oid));
          await dbClient.db
            .delete(schema.auditLogs)
            .where(eq(schema.auditLogs.organizationId, oid));
          await dbClient.db
            .delete(schema.employeeRoles)
            .where(eq(schema.employeeRoles.organizationId, oid));
          await dbClient.db.delete(schema.roles).where(eq(schema.roles.organizationId, oid));
          await dbClient.db
            .delete(schema.employees)
            .where(eq(schema.employees.organizationId, oid));
          await dbClient.db.delete(schema.outlets).where(eq(schema.outlets.organizationId, oid));
          await dbClient.db.delete(schema.organizations).where(eq(schema.organizations.id, oid));
        }
        if (userIdsToClean.length > 0) {
          await dbClient.db.delete(schema.users).where(inArray(schema.users.id, userIdsToClean));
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
