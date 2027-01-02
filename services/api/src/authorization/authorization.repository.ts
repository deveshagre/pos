import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, or, schema } from '@pos/database';
import { DatabaseService } from '../database/database.service';
import {
  type AuthorizationDataSource,
  type DbEmployeeRecord,
  type DbOrganizationRecord,
  type DbOutletRecord,
  type DbUserRecord,
  type RoleAssignmentRecord,
} from './authorization.types';

@Injectable()
export class DrizzleAuthorizationRepository implements AuthorizationDataSource {
  constructor(@Inject(DatabaseService) private readonly databaseService: DatabaseService) {}

  async findUserById(id: string): Promise<DbUserRecord | null> {
    const [row] = await this.databaseService.db
      .select({
        id: schema.users.id,
        email: schema.users.email,
        fullName: schema.users.fullName,
        status: schema.users.status,
        isPlatformAdmin: schema.users.isPlatformAdmin,
      })
      .from(schema.users)
      .where(eq(schema.users.id, id))
      .limit(1);

    return row ?? null;
  }

  async findUserByEmail(email: string): Promise<DbUserRecord | null> {
    const [row] = await this.databaseService.db
      .select({
        id: schema.users.id,
        email: schema.users.email,
        fullName: schema.users.fullName,
        status: schema.users.status,
        isPlatformAdmin: schema.users.isPlatformAdmin,
      })
      .from(schema.users)
      .where(eq(schema.users.email, email.toLowerCase()))
      .limit(1);

    return row ?? null;
  }

  async findOrganizationById(organizationId: string): Promise<DbOrganizationRecord | null> {
    const [row] = await this.databaseService.db
      .select({
        id: schema.organizations.id,
        name: schema.organizations.name,
        slug: schema.organizations.slug,
        status: schema.organizations.status,
      })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, organizationId))
      .limit(1);

    return row ?? null;
  }

  async findOutletInOrganization(
    organizationId: string,
    outletId: string,
  ): Promise<DbOutletRecord | null> {
    const [row] = await this.databaseService.db
      .select({
        id: schema.outlets.id,
        organizationId: schema.outlets.organizationId,
        name: schema.outlets.name,
        code: schema.outlets.code,
        status: schema.outlets.status,
      })
      .from(schema.outlets)
      .where(
        and(eq(schema.outlets.id, outletId), eq(schema.outlets.organizationId, organizationId)),
      )
      .limit(1);

    return row ?? null;
  }

  async findEmployee(organizationId: string, userId: string): Promise<DbEmployeeRecord | null> {
    const [row] = await this.databaseService.db
      .select({
        id: schema.employees.id,
        organizationId: schema.employees.organizationId,
        userId: schema.employees.userId,
        defaultOutletId: schema.employees.defaultOutletId,
        employeeCode: schema.employees.employeeCode,
        status: schema.employees.status,
      })
      .from(schema.employees)
      .where(
        and(
          eq(schema.employees.organizationId, organizationId),
          eq(schema.employees.userId, userId),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  async findEmployeeRoleAssignments(
    organizationId: string,
    employeeId: string,
    outletId: string | null,
  ): Promise<RoleAssignmentRecord[]> {
    const scopeFilter = outletId
      ? or(isNull(schema.employeeRoles.outletId), eq(schema.employeeRoles.outletId, outletId))
      : isNull(schema.employeeRoles.outletId);

    const assignments = await this.databaseService.db
      .select({
        roleId: schema.roles.id,
        roleKey: schema.roles.key,
        outletId: schema.employeeRoles.outletId,
      })
      .from(schema.employeeRoles)
      .innerJoin(
        schema.roles,
        and(
          eq(schema.roles.id, schema.employeeRoles.roleId),
          eq(schema.roles.organizationId, organizationId),
        ),
      )
      .where(
        and(
          eq(schema.employeeRoles.organizationId, organizationId),
          eq(schema.employeeRoles.employeeId, employeeId),
          scopeFilter,
        ),
      );

    if (assignments.length === 0) {
      return [];
    }

    const roleIds = [...new Set(assignments.map((a) => a.roleId))];
    const permRows = await this.databaseService.db
      .select({
        roleId: schema.rolePermissions.roleId,
        permissionKey: schema.permissions.key,
      })
      .from(schema.rolePermissions)
      .innerJoin(schema.permissions, eq(schema.permissions.id, schema.rolePermissions.permissionId))
      .where(inArray(schema.rolePermissions.roleId, roleIds));

    const permsByRole = new Map<string, string[]>();
    for (const row of permRows) {
      const list = permsByRole.get(row.roleId) ?? [];
      list.push(row.permissionKey);
      permsByRole.set(row.roleId, list);
    }

    return assignments.map((a) => ({
      roleId: a.roleId,
      roleKey: a.roleKey,
      outletId: a.outletId,
      permissionKeys: permsByRole.get(a.roleId) ?? [],
    }));
  }
}
