import {
  type AssignEmployeeRoleInput,
  type InviteEmployeeInput,
  type ListEmployeesQuery,
  type UpdateEmployeeStatusInput,
} from '@pos/validation';
import { type OrganizationSummary, type OutletSummary } from '../onboarding/onboarding.types';

export interface EmployeeListItem {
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
  hiredAt: string | null;
  terminatedAt: string | null;
  createdAt: string;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface RoleWithPermissions {
  id: string;
  organizationId: string;
  name: string;
  key: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
}

export interface PermissionSummary {
  id: string;
  key: string;
  module: string;
  action: string;
  description: string | null;
  isSystem: boolean;
}

export interface EmployeeRoleAssignmentSummary {
  id: string;
  organizationId: string;
  employeeId: string;
  roleId: string;
  outletId: string | null;
  createdAt: string;
}

export interface AuditLogSummary {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  outletId: string | null;
  actorUserId: string | null;
  actorEmployeeId: string | null;
  createdAt: string;
}

export interface DashboardOverview {
  organization: OrganizationSummary;
  outlets: {
    total: number;
    active: number;
  };
  employees: {
    total: number;
    active: number;
    inactive: number;
    terminated: number;
  };
  roles: {
    total: number;
  };
  recentAuditLogs: AuditLogSummary[];
}

export interface AdminDataSource {
  getOrganization(organizationId: string): Promise<OrganizationSummary>;
  listOutlets(organizationId: string): Promise<OutletSummary[]>;
  listEmployees(
    organizationId: string,
    query: ListEmployeesQuery,
  ): Promise<PaginatedResult<EmployeeListItem>>;
  inviteEmployee(
    organizationId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: InviteEmployeeInput,
  ): Promise<EmployeeListItem>;
  updateEmployeeStatus(
    organizationId: string,
    employeeId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: UpdateEmployeeStatusInput,
  ): Promise<EmployeeListItem>;
  listRoles(organizationId: string): Promise<RoleWithPermissions[]>;
  listPermissions(): Promise<PermissionSummary[]>;
  assignEmployeeRole(
    organizationId: string,
    employeeId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: AssignEmployeeRoleInput,
  ): Promise<EmployeeRoleAssignmentSummary>;
  revokeEmployeeRole(
    organizationId: string,
    employeeId: string,
    assignmentId: string,
    actorUserId: string,
    actorEmployeeId: string,
  ): Promise<{ revoked: true; assignmentId: string }>;
  getDashboardOverview(organizationId: string): Promise<DashboardOverview>;
}
