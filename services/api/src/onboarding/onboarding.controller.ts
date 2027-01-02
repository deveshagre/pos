import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Patch, Post } from '@nestjs/common';
import { PERMISSIONS } from '@pos/permissions';
import { type AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { type AuthorizationContext } from '../authorization/authorization.types';
import {
  RequireOrgAccess,
  RequireOutletAccess,
  RequirePermissions,
} from '../authorization/decorators/authorization.decorators';
import { CurrentAuthContext } from '../authorization/decorators/current-auth-context.decorator';
import { OnboardingService } from './onboarding.service';
import {
  type OnboardedOrganizationSummary,
  type OrganizationSummary,
  type OutletSummary,
} from './onboarding.types';

@Controller()
export class OnboardingController {
  constructor(@Inject(OnboardingService) private readonly onboardingService: OnboardingService) {}

  @Post('onboarding/organizations')
  @HttpCode(HttpStatus.CREATED)
  onboardOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ): Promise<OnboardedOrganizationSummary> {
    return this.onboardingService.onboardOrganization(user, body);
  }

  @Patch('organizations/:organizationId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  updateOrganization(
    @CurrentAuthContext() authContext: AuthorizationContext,
    @Body() body: unknown,
  ): Promise<OrganizationSummary> {
    return this.onboardingService.updateOrganization(authContext, body);
  }

  @Post('organizations/:organizationId/outlets')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  createOutlet(
    @CurrentAuthContext() authContext: AuthorizationContext,
    @Body() body: unknown,
  ): Promise<OutletSummary> {
    return this.onboardingService.createOutlet(authContext, body);
  }

  @Patch('organizations/:organizationId/outlets/:outletId')
  @RequireOutletAccess()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  updateOutlet(
    @CurrentAuthContext() authContext: AuthorizationContext,
    @Param('outletId') outletId: string,
    @Body() body: unknown,
  ): Promise<OutletSummary> {
    return this.onboardingService.updateOutlet(authContext, outletId, body);
  }
}
