import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, ilike, inArray, or, schema } from '@pos/database';
import {
  type AssignEmployeeRoleInput,
  type InviteEmployeeInput,
  type ListEmployeesQuery,
  type UpdateEmployeeStatusInput,
} from '@pos/validation';
import { DatabaseService } from '../database/database.service';
import { type OrganizationSummary, type OutletSummary } from '../onboarding/onboarding.types';
import {
  type AdminDataSource,
  type DashboardOverview,
  type EmployeeListItem,
  type EmployeeRoleAssignmentSummary,
  type PaginatedResult,
  type PermissionSummary,
  type RoleWithPermissions,
} from './admin.types';

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const pgErr = err as { code?: string; cause?: { code?: string } };
  return pgErr.code === '23505' || pgErr.cause?.code === '23505';
}

function toEmployeeListItem(row: {
  id: string;
  organizationId: string;
  userId: string;
  email: string;
  fullName: string;
  userStatus: 'active' | 'invited' | 'suspended' | 'disabled';
  defaultOutletId: string | null;
  employeeCode: string;
  jobTitle: string | null;
  status: 'active' | 'inactive' | 'terminated';
  hiredAt: Date | null;
  terminatedAt: Date | null;
  createdAt: Date;
}): EmployeeListItem {
  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    email: row.email,
    fullName: row.fullName,
    userStatus: row.userStatus,
    defaultOutletId: row.defaultOutletId,
    employeeCode: row.employeeCode,
    jobTitle: row.jobTitle,
    status: row.status,
    hiredAt: row.hiredAt ? row.hiredAt.toISOString() : null,
    terminatedAt: row.terminatedAt ? row.terminatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class DrizzleAdminRepository implements AdminDataSource {
  constructor(@Inject(DatabaseService) private readonly databaseService: DatabaseService) {}

  async getOrganization(organizationId: string): Promise<OrganizationSummary> {
    const [org] = await this.databaseService.db
      .select({
        id: schema.organizations.id,
        name: schema.organizations.name,
        slug: schema.organizations.slug,
        status: schema.organizations.status,
        timezone: schema.organizations.timezone,
        currency: schema.organizations.currency,
      })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, organizationId))
      .limit(1);

    if (!org) {
      throw new NotFoundException('Organization not found.');
    }
    return org;
  }

  async listOutlets(organizationId: string): Promise<OutletSummary[]> {
    return this.databaseService.db
      .select({
        id: schema.outlets.id,
        organizationId: schema.outlets.organizationId,
        name: schema.outlets.name,
        code: schema.outlets.code,
        status: schema.outlets.status,
        timezone: schema.outlets.timezone,
        address: schema.outlets.address,
        phone: schema.outlets.phone,
      })
      .from(schema.outlets)
      .where(eq(schema.outlets.organizationId, organizationId))
      .orderBy(schema.outlets.name);
  }

  async listEmployees(
    organizationId: string,
    query: ListEmployeesQuery,
  ): Promise<PaginatedResult<EmployeeListItem>> {
    const conditions = [eq(schema.employees.organizationId, organizationId)];

    if (query.status) {
      conditions.push(eq(schema.employees.status, query.status));
    }
    if (query.outletId) {
      conditions.push(eq(schema.employees.defaultOutletId, query.outletId));
    }
    if (query.search && query.search.trim() !== '') {
      const pattern = `%${query.search.trim()}%`;
      const searchFilter = or(
        ilike(schema.employees.employeeCode, pattern),
        ilike(schema.employees.jobTitle, pattern),
        ilike(schema.users.fullName, pattern),
        ilike(schema.users.email, pattern),
      );
      if (searchFilter) {
        conditions.push(searchFilter);
      }
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.pageSize;

    const [totalRow] = await this.databaseService.db
      .select({ total: count() })
      .from(schema.employees)
      .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
      .where(whereClause);

    const rows = await this.databaseService.db
      .select({
        id: schema.employees.id,
        organizationId: schema.employees.organizationId,
        userId: schema.employees.userId,
        email: schema.users.email,
        fullName: schema.users.fullName,
        userStatus: schema.users.status,
        defaultOutletId: schema.employees.defaultOutletId,
        employeeCode: schema.employees.employeeCode,
        jobTitle: schema.employees.jobTitle,
        status: schema.employees.status,
        hiredAt: schema.employees.hiredAt,
        terminatedAt: schema.employees.terminatedAt,
        createdAt: schema.employees.createdAt,
      })
      .from(schema.employees)
      .innerJoin(schema.users, eq(schema.users.id, schema.employees.userId))
      .where(whereClause)
      .orderBy(desc(schema.employees.createdAt))
      .limit(query.pageSize)
      .offset(offset);

    const total = Number(totalRow?.total ?? 0);
    return {
      items: rows.map(toEmployeeListItem),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.pageSize),
    };
  }

  async inviteEmployee(
    organizationId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: InviteEmployeeInput,
  ): Promise<EmployeeListItem> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        if (input.defaultOutletId) {
          const [outlet] = await tx
            .select({ id: schema.outlets.id })
            .from(schema.outlets)
            .where(
              and(
                eq(schema.outlets.id, input.defaultOutletId),
                eq(schema.outlets.organizationId, organizationId),
              ),
            )
            .limit(1);
          if (!outlet) {
            throw new NotFoundException('Default outlet not found in this organization.');
          }
        }

        if (input.outletId) {
          const [roleOutlet] = await tx
            .select({ id: schema.outlets.id })
            .from(schema.outlets)
            .where(
              and(
                eq(schema.outlets.id, input.outletId),
                eq(schema.outlets.organizationId, organizationId),
              ),
            )
            .limit(1);
          if (!roleOutlet) {
            throw new NotFoundException('Target outlet not found in this organization.');
          }
        }

        let [user] = await tx
          .select({
            id: schema.users.id,
            email: schema.users.email,
            fullName: schema.users.fullName,
            status: schema.users.status,
          })
          .from(schema.users)
          .where(eq(schema.users.email, input.email))
          .limit(1);

        if (!user) {
          const [created] = await tx
            .insert(schema.users)
            .values({
              email: input.email,
              fullName: input.fullName,
              phone: input.phone ?? null,
              status: 'invited',
            })
            .returning({
              id: schema.users.id,
              email: schema.users.email,
              fullName: schema.users.fullName,
              status: schema.users.status,
            });
          if (!created) {
            throw new Error('Failed to create invited user.');
          }
          user = created;
        }

        const [employee] = await tx
          .insert(schema.employees)
          .values({
            organizationId,
            userId: user.id,
            defaultOutletId: input.defaultOutletId ?? null,
            employeeCode: input.employeeCode,
            jobTitle: input.jobTitle ?? null,
            status: 'active',
            hiredAt: new Date(),
          })
          .returning({
            id: schema.employees.id,
            organizationId: schema.employees.organizationId,
            userId: schema.employees.userId,
            defaultOutletId: schema.employees.defaultOutletId,
            employeeCode: schema.employees.employeeCode,
            jobTitle: schema.employees.jobTitle,
            status: schema.employees.status,
            hiredAt: schema.employees.hiredAt,
            terminatedAt: schema.employees.terminatedAt,
            createdAt: schema.employees.createdAt,
          });

        if (!employee) {
          throw new Error('Failed to create employee record.');
        }

        const uniqueRoleIds = [...new Set(input.roleIds ?? [])];
        if (uniqueRoleIds.length > 0) {
          const validRoles = await tx
            .select({ id: schema.roles.id })
            .from(schema.roles)
            .where(
              and(
                eq(schema.roles.organizationId, organizationId),
                inArray(schema.roles.id, uniqueRoleIds),
              ),
            );

          if (validRoles.length !== uniqueRoleIds.length) {
            throw new NotFoundException('One or more roles were not found in this organization.');
          }

          await tx.insert(schema.employeeRoles).values(
            uniqueRoleIds.map((roleId) => ({
              organizationId,
              employeeId: employee.id,
              roleId,
              outletId: input.outletId ?? null,
              assignedByEmployeeId: actorEmployeeId,
            })),
          );
        }

        await tx.insert(schema.auditLogs).values({
          organizationId,
          outletId: input.defaultOutletId ?? input.outletId ?? null,
          actorUserId,
          actorEmployeeId,
          action: 'employee.invited',
          entityType: 'employee',
          entityId: employee.id,
          metadata: {
            employeeCode: employee.employeeCode,
            roleIds: uniqueRoleIds,
          },
        });

        return toEmployeeListItem({
          ...employee,
          email: user.email,
          fullName: user.fullName,
          userStatus: user.status,
        });
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(
          'Employee already exists in this organization or employee code is already in use.',
        );
      }
      throw err;
    }
  }

  async updateEmployeeStatus(
    organizationId: string,
    employeeId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: UpdateEmployeeStatusInput,
  ): Promise<EmployeeListItem> {
    return this.databaseService.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: schema.employees.id,
          status: schema.employees.status,
          userId: schema.employees.userId,
        })
        .from(schema.employees)
        .where(
          and(
            eq(schema.employees.id, employeeId),
            eq(schema.employees.organizationId, organizationId),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Employee not found.');
      }

      const [updated] = await tx
        .update(schema.employees)
        .set({
          status: input.status,
          terminatedAt: input.status === 'terminated' ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.employees.id, employeeId),
            eq(schema.employees.organizationId, organizationId),
          ),
        )
        .returning({
          id: schema.employees.id,
          organizationId: schema.employees.organizationId,
          userId: schema.employees.userId,
          defaultOutletId: schema.employees.defaultOutletId,
          employeeCode: schema.employees.employeeCode,
          jobTitle: schema.employees.jobTitle,
          status: schema.employees.status,
          hiredAt: schema.employees.hiredAt,
          terminatedAt: schema.employees.terminatedAt,
          createdAt: schema.employees.createdAt,
        });

      if (!updated) {
        throw new NotFoundException('Employee not found.');
      }

      const [user] = await tx
        .select({
          email: schema.users.email,
          fullName: schema.users.fullName,
          status: schema.users.status,
        })
        .from(schema.users)
        .where(eq(schema.users.id, updated.userId))
        .limit(1);

      await tx.insert(schema.auditLogs).values({
        organizationId,
        actorUserId,
        actorEmployeeId,
        action: 'employee.status_updated',
        entityType: 'employee',
        entityId: employeeId,
        metadata: {
          previousStatus: existing.status,
          newStatus: input.status,
        },
      });

      return toEmployeeListItem({
        ...updated,
        email: user?.email ?? '',
        fullName: user?.fullName ?? '',
        userStatus: user?.status ?? 'active',
      });
    });
  }

  async listRoles(organizationId: string): Promise<RoleWithPermissions[]> {
    const roles = await this.databaseService.db
      .select({
        id: schema.roles.id,
        organizationId: schema.roles.organizationId,
        name: schema.roles.name,
        key: schema.roles.key,
        description: schema.roles.description,
        isSystem: schema.roles.isSystem,
      })
      .from(schema.roles)
      .where(eq(schema.roles.organizationId, organizationId))
      .orderBy(schema.roles.name);

    if (roles.length === 0) {
      return [];
    }

    const roleIds = roles.map((r) => r.id);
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

    return roles.map((role) => ({
      ...role,
      permissions: (permsByRole.get(role.id) ?? []).sort(),
    }));
  }

  async listPermissions(): Promise<PermissionSummary[]> {
    return this.databaseService.db
      .select({
        id: schema.permissions.id,
        key: schema.permissions.key,
        module: schema.permissions.module,
        action: schema.permissions.action,
        description: schema.permissions.description,
        isSystem: schema.permissions.isSystem,
      })
      .from(schema.permissions)
      .orderBy(schema.permissions.module, schema.permissions.action);
  }

  async assignEmployeeRole(
    organizationId: string,
    employeeId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: AssignEmployeeRoleInput,
  ): Promise<EmployeeRoleAssignmentSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [employee] = await tx
          .select({ id: schema.employees.id })
          .from(schema.employees)
          .where(
            and(
              eq(schema.employees.id, employeeId),
              eq(schema.employees.organizationId, organizationId),
            ),
          )
          .limit(1);
        if (!employee) {
          throw new NotFoundException('Employee not found.');
        }

        const [role] = await tx
          .select({ id: schema.roles.id, key: schema.roles.key })
          .from(schema.roles)
          .where(
            and(eq(schema.roles.id, input.roleId), eq(schema.roles.organizationId, organizationId)),
          )
          .limit(1);
        if (!role) {
          throw new NotFoundException('Role not found.');
        }

        if (input.outletId) {
          const [outlet] = await tx
            .select({ id: schema.outlets.id })
            .from(schema.outlets)
            .where(
              and(
                eq(schema.outlets.id, input.outletId),
                eq(schema.outlets.organizationId, organizationId),
              ),
            )
            .limit(1);
          if (!outlet) {
            throw new NotFoundException('Outlet not found.');
          }
        }

        const [assignment] = await tx
          .insert(schema.employeeRoles)
          .values({
            organizationId,
            employeeId,
            roleId: input.roleId,
            outletId: input.outletId ?? null,
            assignedByEmployeeId: actorEmployeeId,
          })
          .returning({
            id: schema.employeeRoles.id,
            organizationId: schema.employeeRoles.organizationId,
            employeeId: schema.employeeRoles.employeeId,
            roleId: schema.employeeRoles.roleId,
            outletId: schema.employeeRoles.outletId,
            createdAt: schema.employeeRoles.createdAt,
          });

        if (!assignment) {
          throw new Error('Failed to assign role.');
        }

        await tx.insert(schema.auditLogs).values({
          organizationId,
          outletId: input.outletId ?? null,
          actorUserId,
          actorEmployeeId,
          action: 'employee_role.assigned',
          entityType: 'employee_role',
          entityId: assignment.id,
          metadata: { employeeId, roleId: input.roleId, roleKey: role.key },
        });

        return {
          ...assignment,
          createdAt: assignment.createdAt.toISOString(),
        };
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('Role is already assigned to this employee for that scope.');
      }
      throw err;
    }
  }

  async revokeEmployeeRole(
    organizationId: string,
    employeeId: string,
    assignmentId: string,
    actorUserId: string,
    actorEmployeeId: string,
  ): Promise<{ revoked: true; assignmentId: string }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(schema.employeeRoles)
        .where(
          and(
            eq(schema.employeeRoles.id, assignmentId),
            eq(schema.employeeRoles.organizationId, organizationId),
            eq(schema.employeeRoles.employeeId, employeeId),
          ),
        )
        .returning({
          id: schema.employeeRoles.id,
          roleId: schema.employeeRoles.roleId,
          outletId: schema.employeeRoles.outletId,
        });

      if (!deleted) {
        throw new NotFoundException('Role assignment not found.');
      }

      await tx.insert(schema.auditLogs).values({
        organizationId,
        outletId: deleted.outletId,
        actorUserId,
        actorEmployeeId,
        action: 'employee_role.revoked',
        entityType: 'employee_role',
        entityId: deleted.id,
        metadata: { employeeId, roleId: deleted.roleId },
      });

      return { revoked: true, assignmentId: deleted.id };
    });
  }

  async getDashboardOverview(organizationId: string): Promise<DashboardOverview> {
    const organization = await this.getOrganization(organizationId);

    const outletRows = await this.databaseService.db
      .select({ status: schema.outlets.status })
      .from(schema.outlets)
      .where(eq(schema.outlets.organizationId, organizationId));

    const employeeRows = await this.databaseService.db
      .select({ status: schema.employees.status })
      .from(schema.employees)
      .where(eq(schema.employees.organizationId, organizationId));

    const [roleCount] = await this.databaseService.db
      .select({ total: count() })
      .from(schema.roles)
      .where(eq(schema.roles.organizationId, organizationId));

    const recentLogs = await this.databaseService.db
      .select({
        id: schema.auditLogs.id,
        action: schema.auditLogs.action,
        entityType: schema.auditLogs.entityType,
        entityId: schema.auditLogs.entityId,
        outletId: schema.auditLogs.outletId,
        actorUserId: schema.auditLogs.actorUserId,
        actorEmployeeId: schema.auditLogs.actorEmployeeId,
        createdAt: schema.auditLogs.createdAt,
      })
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.organizationId, organizationId))
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(10);

    return {
      organization,
      outlets: {
        total: outletRows.length,
        active: outletRows.filter((o) => o.status === 'active').length,
      },
      employees: {
        total: employeeRows.length,
        active: employeeRows.filter((e) => e.status === 'active').length,
        inactive: employeeRows.filter((e) => e.status === 'inactive').length,
        terminated: employeeRows.filter((e) => e.status === 'terminated').length,
      },
      roles: {
        total: Number(roleCount?.total ?? 0),
      },
      recentAuditLogs: recentLogs.map((log) => ({
        ...log,
        createdAt: log.createdAt.toISOString(),
      })),
    };
  }
}
