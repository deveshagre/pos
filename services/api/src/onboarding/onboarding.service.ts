import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  createOutletSchema,
  onboardOrganizationSchema,
  updateOrganizationSchema,
  updateOutletSchema,
} from '@pos/validation';
import { type AuthenticatedUser } from '../auth/auth.types';
import { type AuthorizationContext } from '../authorization/authorization.types';
import {
  type OnboardedOrganizationSummary,
  type OnboardingDataSource,
  type OrganizationSummary,
  type OutletSummary,
} from './onboarding.types';

export const ONBOARDING_DATA_SOURCE = Symbol('ONBOARDING_DATA_SOURCE');

function parseOrThrow<T>(
  result: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
): T {
  if (!result.success) {
    const message = result.error.issues.map((i) => i.message).join('; ');
    throw new BadRequestException(message || 'Invalid request payload.');
  }
  return result.data;
}

@Injectable()
export class OnboardingService {
  constructor(
    @Inject(ONBOARDING_DATA_SOURCE)
    private readonly dataSource: OnboardingDataSource,
  ) {}

  async onboardOrganization(
    authUser: AuthenticatedUser,
    body: unknown,
  ): Promise<OnboardedOrganizationSummary> {
    const input = parseOrThrow(onboardOrganizationSchema.safeParse(body));
    const fullName =
      input.owner.fullName ??
      authUser.username ??
      authUser.email?.split('@')[0] ??
      'Organization Owner';

    return this.dataSource.onboardOrganization(
      {
        subject: authUser.subject,
        email: authUser.email,
        fullName,
      },
      input,
    );
  }

  async updateOrganization(
    authContext: AuthorizationContext,
    body: unknown,
  ): Promise<OrganizationSummary> {
    const input = parseOrThrow(updateOrganizationSchema.safeParse(body));
    return this.dataSource.updateOrganization(
      authContext.organization.id,
      authContext.user.id,
      authContext.employee.id,
      input,
    );
  }

  async createOutlet(authContext: AuthorizationContext, body: unknown): Promise<OutletSummary> {
    const input = parseOrThrow(createOutletSchema.safeParse(body));
    return this.dataSource.createOutlet(
      authContext.organization.id,
      authContext.user.id,
      authContext.employee.id,
      input,
    );
  }

  async updateOutlet(
    authContext: AuthorizationContext,
    outletId: string,
    body: unknown,
  ): Promise<OutletSummary> {
    const input = parseOrThrow(updateOutletSchema.safeParse(body));
    return this.dataSource.updateOutlet(
      authContext.organization.id,
      outletId,
      authContext.user.id,
      authContext.employee.id,
      input,
    );
  }
}
