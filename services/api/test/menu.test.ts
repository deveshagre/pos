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
import type {
  MenuDetail,
  MenuItemDetail,
  MenuItemSummary,
  MenuSummary,
  ModifierGroupSummary,
} from '../dist/menu/menu.types.js';
import type { OnboardedOrganizationSummary } from '../dist/onboarding/onboarding.types.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-menu-test!!!';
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

describe('Menu Management HTTP + PostgreSQL integration', () => {
  const databaseUrl = loadRootEnvDatabaseUrl();

  it(
    'supports multi-menu outlets, categories/subcategories, items, variants, modifiers, outlet pricing, availability, reordering, isolation, and audit logs',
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
        sub: `menu-owner-a-${suffix}`,
        email: `menu-owner-a-${suffix}@example.com`,
        username: `menu-owner-a-${suffix}`,
      });
      const ownerBToken = createLocalDevAccessToken(LOCAL_CONFIG, {
        sub: `menu-owner-b-${suffix}`,
        email: `menu-owner-b-${suffix}@example.com`,
        username: `menu-owner-b-${suffix}`,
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
        // Onboard Org A (with outlet A1) and Org B (for cross-org isolation).
        const onboardARes = await fetch(`${baseUrl}/onboarding/organizations`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({
            organization: { name: 'Pizza House A', slug: `pizza-a-${suffix}`, currency: 'USD' },
            outlet: { name: 'Downtown', code: 'A1' },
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
            organization: { name: 'Burger House B', slug: `burger-b-${suffix}`, currency: 'USD' },
            outlet: { name: 'Uptown', code: 'B1' },
          }),
        });
        assert.equal(onboardBRes.status, 201);
        const orgB = (await onboardBRes.json()) as OnboardedOrganizationSummary;
        orgIdsToClean.push(orgB.organization.id);
        userIdsToClean.push(orgB.employee.userId);

        // Create second outlet A2 in Org A for outlet-specific pricing & isolation tests.
        const outletA2Res = await fetch(
          `${baseUrl}/organizations/${orgA.organization.id}/outlets`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Airport', code: 'A2' }),
          },
        );
        assert.equal(outletA2Res.status, 201);
        const outletA2 = (await outletA2Res.json()) as { id: string };

        const orgAId = orgA.organization.id;
        const outletA1Id = orgA.outlet.id;
        const outletA2Id = outletA2.id;

        // 1. Multiple menus per outlet + reordering.
        const dinnerMenuRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/menus`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Dinner Menu', slug: 'dinner', displayOrder: 0 }),
          },
        );
        assert.equal(dinnerMenuRes.status, 201);
        const dinnerMenu = (await dinnerMenuRes.json()) as MenuSummary;

        const lunchMenuRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/menus`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Lunch Menu', slug: 'lunch', displayOrder: 1 }),
          },
        );
        assert.equal(lunchMenuRes.status, 201);
        const lunchMenu = (await lunchMenuRes.json()) as MenuSummary;

        const reorderMenusRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/menus/reorder`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({
              items: [
                { id: lunchMenu.id, displayOrder: 0 },
                { id: dinnerMenu.id, displayOrder: 1 },
              ],
            }),
          },
        );
        assert.equal(reorderMenusRes.status, 200);

        const listMenusRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/menus`,
          { headers: headersA },
        );
        assert.equal(listMenusRes.status, 200);
        const menus = (await listMenusRes.json()) as MenuSummary[];
        assert.deepEqual(
          menus.map((m) => m.slug),
          ['lunch', 'dinner'],
        );

        // 2. Categories & subcategories + circular hierarchy prevention.
        const mainsCatRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/menus/${lunchMenu.id}/categories`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Mains', slug: 'mains', displayOrder: 0 }),
          },
        );
        assert.equal(mainsCatRes.status, 201);
        const mainsCat = (await mainsCatRes.json()) as { id: string };

        const pizzaSubCatRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/menus/${lunchMenu.id}/categories`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({
              name: 'Wood-Fired Pizzas',
              slug: 'wood-fired-pizzas',
              parentCategoryId: mainsCat.id,
              displayOrder: 0,
            }),
          },
        );
        assert.equal(pizzaSubCatRes.status, 201);
        const pizzaSubCat = (await pizzaSubCatRes.json()) as { id: string };

        const cycleRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/menus/${lunchMenu.id}/categories/${mainsCat.id}`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({ parentCategoryId: pizzaSubCat.id }),
          },
        );
        assert.equal(cycleRes.status, 400);

        // 3. Modifier group + modifiers (add-ons).
        const toppingsGroupRes = await fetch(`${baseUrl}/organizations/${orgAId}/modifier-groups`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({
            name: 'Extra Toppings',
            minSelect: 0,
            maxSelect: 3,
            isRequired: false,
          }),
        });
        assert.equal(toppingsGroupRes.status, 201);
        const toppingsGroup = (await toppingsGroupRes.json()) as ModifierGroupSummary;

        const cheeseModRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/modifier-groups/${toppingsGroup.id}/modifiers`,
          {
            method: 'POST',
            headers: headersA,
            body: JSON.stringify({ name: 'Extra Mozzarella', priceMinor: 250 }),
          },
        );
        assert.equal(cheeseModRes.status, 201);

        // Invalid min > max rejected by Zod.
        const invalidGroupRes = await fetch(`${baseUrl}/organizations/${orgAId}/modifier-groups`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({ name: 'Bad Group', minSelect: 3, maxSelect: 1 }),
        });
        assert.equal(invalidGroupRes.status, 400);

        // 4. Create menu item with variants, modifier group, image URL, and subcategory placement in one tx.
        const createItemRes = await fetch(`${baseUrl}/organizations/${orgAId}/menu-items`, {
          method: 'POST',
          headers: headersA,
          body: JSON.stringify({
            name: 'Margherita Pizza',
            slug: 'margherita-pizza',
            description: 'San Marzano tomato, fresh mozzarella, basil',
            imageUrl: 'https://cdn.example.com/images/margherita.jpg',
            basePriceMinor: 1200,
            currency: 'USD',
            taxRateBps: 500,
            variants: [
              { name: 'Regular (10")', priceMinor: 1200, isDefault: true, displayOrder: 0 },
              { name: 'Large (14")', priceMinor: 1600, isDefault: false, displayOrder: 1 },
            ],
            modifierGroupIds: [toppingsGroup.id],
            categoryPlacement: {
              outletId: outletA1Id,
              categoryId: pizzaSubCat.id,
              displayOrder: 0,
            },
          }),
        });
        assert.equal(createItemRes.status, 201);
        const item = (await createItemRes.json()) as MenuItemDetail;
        assert.equal(item.variants.length, 2);
        assert.equal(item.modifierGroups.length, 1);
        assert.equal(item.modifierGroups[0]?.modifiers.length, 1);

        // 5. Switch default variant atomically (single default constraint respected).
        const largeVariant = item.variants.find((v) => v.name.startsWith('Large'))!;
        const switchDefaultRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/menu-items/${item.id}/variants/${largeVariant.id}`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({ isDefault: true }),
          },
        );
        assert.equal(switchDefaultRes.status, 200);

        // 6. Outlet-specific pricing & sold-out status on Outlet A2.
        const overrideRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA2Id}/menu-items/${item.id}/override`,
          {
            method: 'PUT',
            headers: headersA,
            body: JSON.stringify({ priceMinor: 1550, isSoldOut: true }),
          },
        );
        assert.equal(overrideRes.status, 200);

        const listItemsA2Res = await fetch(
          `${baseUrl}/organizations/${orgAId}/menu-items?outletId=${outletA2Id}`,
          { headers: headersA },
        );
        assert.equal(listItemsA2Res.status, 200);
        const itemsA2 = (await listItemsA2Res.json()) as MenuItemSummary[];
        assert.equal(itemsA2[0]?.basePriceMinor, 1200);
        assert.equal(itemsA2[0]?.effective?.priceMinor, 1550);
        assert.equal(itemsA2[0]?.effective?.isSoldOut, true);
        assert.equal(itemsA2[0]?.effective?.hasOutletOverride, true);

        // 7. Toggle item enabled/disabled status.
        const disableRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/menu-items/${item.id}/availability`,
          {
            method: 'PATCH',
            headers: headersA,
            body: JSON.stringify({ isEnabled: false }),
          },
        );
        assert.equal(disableRes.status, 200);
        assert.equal(((await disableRes.json()) as MenuItemSummary).isEnabled, false);

        // 8. Fetch nested menu tree for Lunch Menu.
        const menuDetailRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/menus/${lunchMenu.id}`,
          { headers: headersA },
        );
        assert.equal(menuDetailRes.status, 200);
        const menuDetail = (await menuDetailRes.json()) as MenuDetail;
        assert.equal(menuDetail.categories.length, 1);
        assert.equal(menuDetail.categories[0]?.subcategories.length, 1);
        assert.equal(
          menuDetail.categories[0]?.subcategories[0]?.items[0]?.name,
          'Margherita Pizza',
        );
        assert.equal(menuDetail.categories[0]?.subcategories[0]?.items[0]?.variants.length, 2);

        // 9. Cross-outlet & cross-org isolation.
        const crossOutletRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA2Id}/menus/${lunchMenu.id}`,
          { headers: headersA },
        );
        assert.equal(crossOutletRes.status, 404);

        const crossOrgRes = await fetch(
          `${baseUrl}/organizations/${orgAId}/outlets/${outletA1Id}/menus`,
          { headers: headersB },
        );
        assert.equal(crossOrgRes.status, 403);

        // 10. Audit logs recorded for menu mutations.
        const auditRows = await dbClient.db
          .select({ action: schema.auditLogs.action })
          .from(schema.auditLogs)
          .where(eq(schema.auditLogs.organizationId, orgAId));
        const actions = new Set(auditRows.map((r) => r.action));
        assert.ok(actions.has('menu.created'));
        assert.ok(actions.has('menus.reordered'));
        assert.ok(actions.has('menu_category.created'));
        assert.ok(actions.has('menu_item.created'));
        assert.ok(actions.has('menu_item_outlet_override.upserted'));
        assert.ok(actions.has('menu_item.availability_updated'));
      } finally {
        await app.close();
        for (const oid of orgIdsToClean) {
          await dbClient.db
            .delete(schema.menuItemOutletOverrides)
            .where(eq(schema.menuItemOutletOverrides.organizationId, oid));
          await dbClient.db
            .delete(schema.menuCategoryItems)
            .where(eq(schema.menuCategoryItems.organizationId, oid));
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
            .delete(schema.menuCategories)
            .where(eq(schema.menuCategories.organizationId, oid));
          await dbClient.db.delete(schema.menus).where(eq(schema.menus.organizationId, oid));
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
