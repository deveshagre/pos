import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { type AuthenticatedUser } from '../auth/auth.types';
import {
  type AuthorizationContext,
  type AuthorizationDataSource,
  type DbUserRecord,
} from './authorization.types';

export const AUTHORIZATION_DATA_SOURCE = Symbol('AUTHORIZATION_DATA_SOURCE');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export interface AuthorizationRequirement {
  organizationId: string;
  outletId?: string | null;
  requireOutletAccess?: boolean;
  requiredRoles?: string[];
  requiredPermissions?: string[];
}

@Injectable()
export class AuthorizationService {
  constructor(
    @Inject(AUTHORIZATION_DATA_SOURCE)
    private readonly dataSource: AuthorizationDataSource,
  ) {}

  async resolveDbUser(authUser: AuthenticatedUser): Promise<DbUserRecord> {
    let dbUser: DbUserRecord | null = null;

    if (isUuid(authUser.subject)) {
      dbUser = await this.dataSource.findUserById(authUser.subject);
    }

    if (!dbUser && authUser.email) {
      dbUser = await this.dataSource.findUserByEmail(authUser.email.trim().toLowerCase());
    }

    if (!dbUser) {
      throw new UnauthorizedException('Authenticated user is not registered.');
    }

    if (dbUser.status !== 'active') {
      throw new ForbiddenException('User account is not active.');
    }

    return dbUser;
  }

  async authorize(
    authUser: AuthenticatedUser,
    requirement: AuthorizationRequirement,
  ): Promise<AuthorizationContext> {
    const user = await this.resolveDbUser(authUser);

    if (!isUuid(requirement.organizationId)) {
      throw new NotFoundException('Organization not found.');
    }

    const organization = await this.dataSource.findOrganizationById(requirement.organizationId);
    if (!organization) {
      throw new NotFoundException('Organization not found.');
    }
    if (organization.status !== 'active') {
      throw new ForbiddenException('Organization is not active.');
    }

    const employee = await this.dataSource.findEmployee(organization.id, user.id);
    if (!employee) {
      throw new ForbiddenException('User is not a member of this organization.');
    }
    if (employee.status !== 'active') {
      throw new ForbiddenException('Employee account is not active in this organization.');
    }

    let outlet = null;
    if (requirement.requireOutletAccess || requirement.outletId) {
      if (!requirement.outletId || !isUuid(requirement.outletId)) {
        throw new NotFoundException('Outlet not found.');
      }

      outlet = await this.dataSource.findOutletInOrganization(
        organization.id,
        requirement.outletId,
      );
      // Returns 404 for both missing outlets and outlets belonging to another organization.
      if (!outlet) {
        throw new NotFoundException('Outlet not found.');
      }
      if (outlet.status !== 'active') {
        throw new ForbiddenException('Outlet is not active.');
      }
    }

    const assignments = await this.dataSource.findEmployeeRoleAssignments(
      organization.id,
      employee.id,
      outlet?.id ?? null,
    );

    if (outlet && assignments.length === 0) {
      throw new ForbiddenException('Employee does not have access to this outlet.');
    }

    const roleKeys = [...new Set(assignments.map((a) => a.roleKey))];
    const permissions = [...new Set(assignments.flatMap((a) => a.permissionKeys))];

    if (requirement.requiredRoles && requirement.requiredRoles.length > 0) {
      const hasAnyRole = requirement.requiredRoles.some((role) => roleKeys.includes(role));
      if (!hasAnyRole) {
        throw new ForbiddenException('Insufficient role for this resource.');
      }
    }

    if (requirement.requiredPermissions && requirement.requiredPermissions.length > 0) {
      const permSet = new Set(permissions);
      const missingPermissions = requirement.requiredPermissions.filter((p) => !permSet.has(p));
      if (missingPermissions.length > 0) {
        throw new ForbiddenException('Missing required permissions for this action.');
      }
    }

    return {
      user,
      organization,
      outlet,
      employee,
      roleKeys,
      permissions,
    };
  }
}
