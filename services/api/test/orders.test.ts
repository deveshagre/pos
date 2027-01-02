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
import type { MenuItemDetail, ModifierGroupSummary } from '../dist/menu/menu.types.js';
import type { OnboardedOrganizationSummary } from '../dist/onboarding/onboarding.types.js';
import { OrderEventsService } from '../dist/orders/order-events.service.js';
import type { KotSummary, OrderDetail, OrderRealtimeEvent } from '../dist/orders/orders.types.js';
import type { DiningTableSummary, FloorSummary } from '../dist/tables/tables.types.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-orders-test!';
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

describe('Orders & KOT HTTP + PostgreSQL integration', () => {
  const databaseUrl = loadRootEnvDatabaseUrl();

  it(
    'enforces snapshots, paise totals, idempotency, KOT splitting/rollup, table occupancy, realtime events, history, and isolation',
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
      const emittedEvents: OrderRealtimeEvent[] = [];
      const eventsService = app.get(OrderEventsService);
      const subscription = eventsService.events$.subscribe((ev) => emittedEvents.push(ev));

      await app.listen(0);
      const address = app.getHttpServer().address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const baseUrl = `http://127.0.0.1:${port}`;

      const ownerAToken = createLocalDevAccessToken(LOCAL_CONFIG, {
        sub: `ord-owner-a-${suffix}`,
        email: `ord-owner-a-${suffix}@example.com`,
        username: `ord-owner-a-${suffix}`,
      });
      const ownerBToken = createLocalDevAccessToken(LOCAL_CONFIG, {
        sub: `ord-owner-b-${suffix}`,
        email: `ord-owner-b-${suffix}@example.com`,
        username: `ord-owner-b-${suffix}`,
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
        // Setup Org A (INR), Outlet A1, Outlet A2, and Org B.
        const orgARes = await fetch(`${baseUrl}/onboarding/organizations`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({
            organization: { name: 'Spice Garden', slug: `spice-${suffix}`, currency: 'INR' },
            outlet: { name: 'Indiranagar', code: 'IND' },
          }),
        });
        assert.equal(orgARes.status, 201);
        const orgA = (await orgARes.json()) as OnboardedOrganizationSummary;
        orgIdsToClean.push(orgA.organization.id);
        userIdsToClean.push(orgA.employee.userId);

        const orgBRes = await fetch(`${baseUrl}/onboarding/organizations`, {
          method: 'POST',
          headers: headersB,
          body: JSON.stringify({
            organization: { name: 'Other Cafe', slug: `other-${suffix}`, currency: 'INR' },
            outlet: { name: 'Other', code: 'OTH' },
          }),
        });
        assert.equal(orgBRes.status, 201);
        const orgB = (await orgBRes.json()) as OnboardedOrganizationSummary;
        orgIdsToClean.push(orgB.organization.id);
        userIdsToClean.push(orgB.employee.userId);

        const orgAId = orgA.organization.id;
        const outletA1Id = orgA.outlet.id;

        const outletA2Res = await fetch(`${baseUrl}/organizations/${orgAId}/outlets`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({ name: 'Koramangala', code: 'KOR' }),
        });
        assert.equal(outletA2Res.status, 201);
        const outletA2 = (await outletA2Res.json()) as { id: string };

        // Setup floor & table T1.
        const floorRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/floors`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Main Hall', slug: 'main-hall' }),
          },
        );
        const floor = (await floorRes.json()) as FloorSummary;

        const tableRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ floorId: floor.id, tableNumber: 'T1', capacity: 4 }),
          },
        );
        const table = (await tableRes.json()) as DiningTableSummary;
        assert.equal(table.status, 'available');

        // Setup modifier group & menu items (paise pricing, 5% GST = 500 bps).
        const modGroupRes = await fetch(`${baseUrl}/organizations/${orgAId}/modifier-groups`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({ name: 'Add-ons' }),
        });
        const modGroup = (await modGroupRes.json()) as ModifierGroupSummary;

        const butterModRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/modifier-groups/${modGroup.id}/modifiers`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Extra Butter', priceMinor: 4000 }), // ₹40.00
          },
        );
        const butterMod = (await butterModRes.json()) as { id: string };

        const paneerRes = await fetch(`${baseUrl}/organizations/${orgAId}/menu-items`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({
            name: 'Paneer Butter Masala',
            slug: 'paneer-butter-masala',
            basePriceMinor: 32000, // ₹320.00
            currency: 'INR',
            taxRateBps: 500, // 5%
            variants: [
              { name: 'Half', priceMinor: 20000, isDefault: false, displayOrder: 0 },
              { name: 'Full', priceMinor: 32000, isDefault: true, displayOrder: 1 },
            ],
            modifierGroupIds: [modGroup.id],
          }),
        });
        const paneer = (await paneerRes.json()) as MenuItemDetail;
        const halfVariant = paneer.variants.find((v) => v.name === 'Half')!;

        const lassiRes = await fetch(`${baseUrl}/organizations/${orgAId}/menu-items`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({
            name: 'Mango Lassi',
            slug: 'mango-lassi',
            basePriceMinor: 12000, // ₹120.00
            currency: 'INR',
            taxRateBps: 500,
          }),
        });
        const lassi = (await lassiRes.json()) as MenuItemDetail;

        // 1. Create dine-in order with idempotency key & place immediately + generate KOT #1.
        const idemKey = `order-idem-${suffix}`;
        const createOrderRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({
              orderType: 'dine_in',
              tableId: table.id,
              guestCount: 3,
              idempotencyKey: idemKey,
              placeImmediately: true,
              generateKot: true,
              items: [
                {
                  menuItemId: paneer.id,
                  variantId: halfVariant.id,
                  modifierIds: [butterMod.id],
                  quantity: 2,
                  specialInstructions: 'Less spicy',
                },
              ],
            }),
          },
        );
        assert.equal(createOrderRes.status, 201);
        const order = (await createOrderRes.json()) as OrderDetail;
        assert.equal(order.status, 'placed');
        assert.equal(order.tableId, table.id);
        // Unit (20000) + modifier (4000) = 24000 * 2 = 48000 subtotal; 5% tax = 2400; total = 50400 paise.
        assert.equal(order.subtotalMinor, 48000);
        assert.equal(order.taxMinor, 2400);
        assert.equal(order.totalMinor, 50400);
        assert.equal(order.kots.length, 1);
        assert.equal(order.kots[0]?.ticketNumber, 1);

        // Idempotent duplicate order creation returns the exact same order.
        const dupOrderRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({
              orderType: 'dine_in',
              tableId: table.id,
              idempotencyKey: idemKey,
              items: [],
            }),
          },
        );
        assert.equal(dupOrderRes.status, 201);
        assert.equal(((await dupOrderRes.json()) as OrderDetail).id, order.id);

        // Table is now occupied.
        const tableCheck1 = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables/${table.id}`,
          { headers: headersA },
        );
        assert.equal(((await tableCheck1.json()) as DiningTableSummary).status, 'occupied');

        // 2. Duplicate KOT generation with no unsent items fails (409).
        const dupKotRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}/kots`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({}),
          },
        );
        assert.equal(dupKotRes.status, 409);

        // Cannot modify an item already sent to kitchen (409).
        const editSentRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}/items/${order.items[0]!.id}`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({ quantity: 5 }),
          },
        );
        assert.equal(editSentRes.status, 409);

        // 3. Edit menu item name & price — existing order snapshot MUST remain unchanged!
        await fetch(`${baseUrl}/organizations/${orgAId}/menu-items/${paneer.id}`, {
          method: 'PATCH',
          headers: headersA,
          body: JSON.stringify({ name: 'Renamed Dish', basePriceMinor: 99900 }),
        });

        const afterMenuEditRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}`,
          { headers: headersA },
        );
        const afterMenuEdit = (await afterMenuEditRes.json()) as OrderDetail;
        assert.equal(afterMenuEdit.items[0]?.itemNameSnapshot, 'Paneer Butter Masala');
        assert.equal(afterMenuEdit.items[0]?.variantNameSnapshot, 'Half');
        assert.equal(afterMenuEdit.items[0]?.unitPriceMinor, 20000);
        assert.equal(afterMenuEdit.items[0]?.modifiers[0]?.modifierNameSnapshot, 'Extra Butter');
        assert.equal(afterMenuEdit.items[0]?.modifiers[0]?.priceMinorSnapshot, 4000);

        // 4. Add a new item (draft unsent), update quantity, split into KOT #2 with label & idempotency.
        const addRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}/items`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ menuItemId: lassi.id, quantity: 1 }),
          },
        );
        assert.equal(addRes.status, 201);
        const withLassi = (await addRes.json()) as OrderDetail;
        const lassiItem = withLassi.items.find((i) => i.menuItemId === lassi.id)!;

        const updateQtyRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}/items/${lassiItem.id}`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({ quantity: 2, specialInstructions: 'No ice' }),
          },
        );
        assert.equal(updateQtyRes.status, 200);

        const kotIdemKey = `kot-bar-${suffix}`;
        const kot2Res = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}/kots`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({
              orderItemIds: [lassiItem.id],
              label: 'Bar',
              idempotencyKey: kotIdemKey,
            }),
          },
        );
        assert.equal(kot2Res.status, 201);
        const kot2 = (await kot2Res.json()) as KotSummary;
        assert.equal(kot2.ticketNumber, 2);
        assert.equal(kot2.label, 'Bar');

        // Idempotent KOT retry returns exact same ticket.
        const kot2DupRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}/kots`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ idempotencyKey: kotIdemKey }),
          },
        );
        assert.equal(kot2DupRes.status, 201);
        assert.equal(((await kot2DupRes.json()) as KotSummary).id, kot2.id);

        // 5. KOT item status transitions roll up to parent KOT status.
        const ki2 = kot2.items[0]!;
        for (const st of ['preparing', 'ready', 'served'] as const) {
          const kiRes = await fetch(
            `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}/kots/${kot2.id}/items/${ki2.id}/status`,
            {
              method: 'PATCH',
              headers: headersA,
              body: JSON.stringify({ status: st }),
            },
          );
          assert.equal(kiRes.status, 200);
          assert.equal(((await kiRes.json()) as KotSummary).status, st);
        }

        // 6. Takeaway & Delivery orders without tables.
        const takeawayRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ orderType: 'takeaway', items: [] }),
          },
        );
        assert.equal(takeawayRes.status, 201);
        assert.equal(((await takeawayRes.json()) as OrderDetail).orderType, 'takeaway');

        const deliveryRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ orderType: 'delivery', items: [] }),
          },
        );
        assert.equal(deliveryRes.status, 201);
        assert.equal(((await deliveryRes.json()) as OrderDetail).orderType, 'delivery');

        // 7. Invalid order transition rejected (400), valid lifecycle completes order & releases table.
        const invalidTransRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}/status`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({ status: 'completed' }),
          },
        );
        assert.equal(invalidTransRes.status, 400);

        for (const nextStatus of ['preparing', 'ready', 'served', 'completed'] as const) {
          const stRes = await fetch(
            `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}/status`,
            {
              method: 'PATCH',
              headers: headersA,
              body: JSON.stringify({ status: nextStatus }),
            },
          );
          assert.equal(stRes.status, 200);
          assert.equal(((await stRes.json()) as OrderDetail).status, nextStatus);
        }

        // Table automatically released to available!
        const tableCheck2 = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/tables/${table.id}`,
          { headers: headersA },
        );
        assert.equal(((await tableCheck2.json()) as DiningTableSummary).status, 'available');

        // 8. Cross-outlet (404) & cross-org (403) isolation.
        const crossOutletRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA2.id}/orders/${order.id}`,
          { headers: headersA },
        );
        assert.equal(crossOutletRes.status, 404);

        const crossOrgRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/orders/${order.id}`,
          { headers: headersB },
        );
        assert.equal(crossOrgRes.status, 403);

        // 9. Realtime events emitted after commits.
        const emittedTypes = new Set(emittedEvents.map((e) => e.type));
        assert.ok(emittedTypes.has('order.created'));
        assert.ok(emittedTypes.has('kot.created'));
        assert.ok(emittedTypes.has('order.item_added'));
        assert.ok(emittedTypes.has('kot_item.status_updated'));
        assert.ok(emittedTypes.has('order.status_updated'));
      } finally {
        subscription.unsubscribe();
        await app.close();
        for (const oid of orgIdsToClean) {
          await dbClient.db
            .delete(schema.orderEvents)
            .where(eq(schema.orderEvents.organizationId, oid));
          await dbClient.db.delete(schema.kotItems).where(eq(schema.kotItems.organizationId, oid));
          await dbClient.db
            .delete(schema.kitchenOrderTickets)
            .where(eq(schema.kitchenOrderTickets.organizationId, oid));
          await dbClient.db
            .delete(schema.orderItemModifiers)
            .where(eq(schema.orderItemModifiers.organizationId, oid));
          await dbClient.db
            .delete(schema.orderItems)
            .where(eq(schema.orderItems.organizationId, oid));
          await dbClient.db.delete(schema.orders).where(eq(schema.orders.organizationId, oid));
          await dbClient.db
            .delete(schema.diningTables)
            .where(eq(schema.diningTables.organizationId, oid));
          await dbClient.db.delete(schema.floors).where(eq(schema.floors.organizationId, oid));
          await dbClient.db
            .delete(schema.menuItemModifierGroups)
            .where(eq(schema.menuItemModifierGroups.organizationId, oid));
          await dbClient.db
            .delete(schema.modifiers)
            .where(eq(schema.modifiers.organizationId, oid));
          await dbClient.db
            .delete(schema.modifierGroups)
            .where(eq(schema.modifierGroups.organizationId, oid));
          await dbClient.db
            .delete(schema.menuItemVariants)
            .where(eq(schema.menuItemVariants.organizationId, oid));
          await dbClient.db
            .delete(schema.menuItems)
            .where(eq(schema.menuItems.organizationId, oid));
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
