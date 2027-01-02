import { type AuthenticatedUser } from '../auth/auth.types';

export interface DbUserRecord {
  id: string;
  email: string;
  fullName: string;
  status: 'active' | 'invited' | 'suspended' | 'disabled';
  isPlatformAdmin: boolean;
}

export interface DbOrganizationRecord {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended' | 'inactive';
}

export interface DbOutletRecord {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  status: 'active' | 'inactive' | 'closed';
}

export interface DbEmployeeRecord {
  id: string;
  organizationId: string;
  userId: string;
  defaultOutletId: string | null;
  employeeCode: string;
  status: 'active' | 'inactive' | 'terminated';
}

export interface RoleAssignmentRecord {
  roleId: string;
  roleKey: string;
  outletId: string | null;
  permissionKeys: string[];
}

export interface AuthorizationContext {
  user: DbUserRecord;
  organization: DbOrganizationRecord;
  outlet: DbOutletRecord | null;
  employee: DbEmployeeRecord;
  roleKeys: string[];
  permissions: string[];
}

export interface AuthorizationRequest {
  headers: Record<string, string | string[] | undefined>;
  params?: Record<string, string | undefined>;
  user?: AuthenticatedUser;
  authContext?: AuthorizationContext;
}

export interface AuthorizationDataSource {
  findUserById(id: string): Promise<DbUserRecord | null>;
  findUserByEmail(email: string): Promise<DbUserRecord | null>;
  findOrganizationById(organizationId: string): Promise<DbOrganizationRecord | null>;
  findOutletInOrganization(
    organizationId: string,
    outletId: string,
  ): Promise<DbOutletRecord | null>;
  findEmployee(organizationId: string, userId: string): Promise<DbEmployeeRecord | null>;
  findEmployeeRoleAssignments(
    organizationId: string,
    employeeId: string,
    outletId: string | null,
  ): Promise<RoleAssignmentRecord[]>;
}
