import {
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { employees, users } from './identity';
import { organizations, outlets } from './organizations';

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    outletId: uuid('outlet_id'),
    actorUserId: uuid('actor_user_id'),
    actorEmployeeId: uuid('actor_employee_id'),
    action: varchar('action', { length: 128 }).notNull(),
    entityType: varchar('entity_type', { length: 64 }).notNull(),
    entityId: uuid('entity_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'audit_logs_organization_id_fk',
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'audit_logs_outlet_org_fk',
      columns: [table.outletId, table.organizationId],
      foreignColumns: [outlets.id, outlets.organizationId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'audit_logs_actor_user_fk',
      columns: [table.actorUserId],
      foreignColumns: [users.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'audit_logs_actor_employee_fk',
      columns: [table.actorEmployeeId],
      foreignColumns: [employees.id],
    }).onDelete('set null'),
    index('audit_logs_org_created_idx').on(table.organizationId, table.createdAt),
    index('audit_logs_org_outlet_created_idx').on(
      table.organizationId,
      table.outletId,
      table.createdAt,
    ),
    index('audit_logs_org_entity_idx').on(table.organizationId, table.entityType, table.entityId),
    index('audit_logs_actor_user_idx').on(table.actorUserId),
    index('audit_logs_actor_employee_idx').on(table.actorEmployeeId),
    index('audit_logs_action_idx').on(table.action),
  ],
);

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
