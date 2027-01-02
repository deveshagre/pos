import { SetMetadata } from '@nestjs/common';

export const REQUIRE_ORG_ACCESS_KEY = 'pos:authz:requireOrgAccess';
export const REQUIRE_OUTLET_ACCESS_KEY = 'pos:authz:requireOutletAccess';
export const REQUIRED_ROLES_KEY = 'pos:authz:requiredRoles';
export const REQUIRED_PERMISSIONS_KEY = 'pos:authz:requiredPermissions';

/** Enforces active user membership in the target organization. */
export const RequireOrgAccess = () => SetMetadata(REQUIRE_ORG_ACCESS_KEY, true);

/** Enforces active user membership and outlet-level access within the organization. */
export const RequireOutletAccess = () => SetMetadata(REQUIRE_OUTLET_ACCESS_KEY, true);

/** Requires the employee to hold at least one of the specified role keys. */
export const RequireRoles = (...roles: string[]) => SetMetadata(REQUIRED_ROLES_KEY, roles);

/** Requires the employee to hold all of the specified permission keys. */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);
