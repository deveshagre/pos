import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  assignEmployeeRoleSchema,
  inviteEmployeeSchema,
  listEmployeesQuerySchema,
  updateEmployeeStatusSchema,
} from '@pos/validation';
import { isUuid } from '../authorization/authorization.service';
import { type AuthorizationContext } from '../authorization/authorization.types';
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

export const ADMIN_DATA_SOURCE = Symbol('ADMIN_DATA_SOURCE');

function parseOrThrow<T>(
  result: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
): T {
  if (!result.success) {
    const message = result.error.issues.map((i) => i.message).join('; ');
    throw new BadRequestException(message || 'Invalid request input.');
  }
  return result.data;
}

function assertUuidOrNotFound(id: string, label: string): void {
  if (!isUuid(id)) {
    throw new NotFoundException(`${label} not found.`);
  }
}

@Injectable()
export class AdminService {
  constructor(@Inject(ADMIN_DATA_SOURCE) private readonly dataSource: AdminDataSource) {}

  getOrganization(authContext: AuthorizationContext): Promise<OrganizationSummary> {
    return this.dataSource.getOrganization(authContext.organization.id);
  }

  listOutlets(authContext: AuthorizationContext): Promise<OutletSummary[]> {
    return this.dataSource.listOutlets(authContext.organization.id);
  }

  listEmployees(
    authContext: AuthorizationContext,
    rawQuery: unknown,
  ): Promise<PaginatedResult<EmployeeListItem>> {
    const query = parseOrThrow(listEmployeesQuerySchema.safeParse(rawQuery));
    return this.dataSource.listEmployees(authContext.organization.id, query);
  }

  inviteEmployee(authContext: AuthorizationContext, body: unknown): Promise<EmployeeListItem> {
    const input = parseOrThrow(inviteEmployeeSchema.safeParse(body));
    return this.dataSource.inviteEmployee(
      authContext.organization.id,
      authContext.user.id,
      authContext.employee.id,
      input,
    );
  }

  updateEmployeeStatus(
    authContext: AuthorizationContext,
    employeeId: string,
    body: unknown,
  ): Promise<EmployeeListItem> {
    assertUuidOrNotFound(employeeId, 'Employee');
    const input = parseOrThrow(updateEmployeeStatusSchema.safeParse(body));
    return this.dataSource.updateEmployeeStatus(
      authContext.organization.id,
      employeeId,
      authContext.user.id,
      authContext.employee.id,
      input,
    );
  }

  listRoles(authContext: AuthorizationContext): Promise<RoleWithPermissions[]> {
    return this.dataSource.listRoles(authContext.organization.id);
  }

  listPermissions(): Promise<PermissionSummary[]> {
    return this.dataSource.listPermissions();
  }

  assignEmployeeRole(
    authContext: AuthorizationContext,
    employeeId: string,
    body: unknown,
  ): Promise<EmployeeRoleAssignmentSummary> {
    assertUuidOrNotFound(employeeId, 'Employee');
    const input = parseOrThrow(assignEmployeeRoleSchema.safeParse(body));
    return this.dataSource.assignEmployeeRole(
      authContext.organization.id,
      employeeId,
      authContext.user.id,
      authContext.employee.id,
      input,
    );
  }

  revokeEmployeeRole(
    authContext: AuthorizationContext,
    employeeId: string,
    assignmentId: string,
  ): Promise<{ revoked: true; assignmentId: string }> {
    assertUuidOrNotFound(employeeId, 'Employee');
    assertUuidOrNotFound(assignmentId, 'Role assignment');
    return this.dataSource.revokeEmployeeRole(
      authContext.organization.id,
      employeeId,
      assignmentId,
      authContext.user.id,
      authContext.employee.id,
    );
  }

  getDashboardOverview(authContext: AuthorizationContext): Promise<DashboardOverview> {
    return this.dataSource.getDashboardOverview(authContext.organization.id);
  }
}
