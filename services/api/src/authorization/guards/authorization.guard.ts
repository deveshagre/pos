import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthorizationService } from '../authorization.service';
import { type AuthorizationRequest } from '../authorization.types';
import {
  REQUIRE_ORG_ACCESS_KEY,
  REQUIRE_OUTLET_ACCESS_KEY,
  REQUIRED_PERMISSIONS_KEY,
  REQUIRED_ROLES_KEY,
} from '../decorators/authorization.decorators';

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const raw = headers[name.toLowerCase()];
  if (Array.isArray(raw)) {
    return raw[0]?.trim();
  }
  return typeof raw === 'string' ? raw.trim() : undefined;
}

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthorizationService) private readonly authorizationService: AuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];

    const requireOrg = this.reflector.getAllAndOverride<boolean>(REQUIRE_ORG_ACCESS_KEY, targets);
    const requireOutlet = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_OUTLET_ACCESS_KEY,
      targets,
    );
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(REQUIRED_ROLES_KEY, targets);
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      REQUIRED_PERMISSIONS_KEY,
      targets,
    );

    const hasRequirement =
      Boolean(requireOrg) ||
      Boolean(requireOutlet) ||
      (requiredRoles?.length ?? 0) > 0 ||
      (requiredPermissions?.length ?? 0) > 0;

    if (!hasRequirement) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthorizationRequest>();
    if (!request.user) {
      throw new UnauthorizedException('Authentication is required.');
    }

    const organizationId =
      request.params?.organizationId ??
      request.params?.orgId ??
      readHeader(request.headers, 'x-organization-id');

    if (!organizationId) {
      throw new NotFoundException('Organization not found.');
    }

    const outletId = request.params?.outletId ?? readHeader(request.headers, 'x-outlet-id');

    request.authContext = await this.authorizationService.authorize(request.user, {
      organizationId,
      outletId: outletId ?? null,
      requireOutletAccess: Boolean(requireOutlet),
      requiredRoles,
      requiredPermissions,
    });

    return true;
  }
}
