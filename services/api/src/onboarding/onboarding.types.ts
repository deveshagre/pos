import {
  type CreateOutletInput,
  type OnboardOrganizationInput,
  type UpdateOrganizationInput,
  type UpdateOutletInput,
} from '@pos/validation';

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended' | 'inactive';
  timezone: string;
  currency: string;
}

export interface OutletSummary {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  status: 'active' | 'inactive' | 'closed';
  timezone: string | null;
  address: string | null;
  phone: string | null;
}

export interface EmployeeSummary {
  id: string;
  organizationId: string;
  userId: string;
  defaultOutletId: string | null;
  employeeCode: string;
  jobTitle: string | null;
  status: 'active' | 'inactive' | 'terminated';
}

export interface OnboardedOrganizationSummary {
  organization: OrganizationSummary;
  outlet: OutletSummary;
  employee: EmployeeSummary;
  role: {
    id: string;
    key: string;
    permissions: string[];
  };
}

export interface OnboardingUserInfo {
  subject: string;
  email?: string;
  fullName: string;
}

export interface OnboardingDataSource {
  onboardOrganization(
    authUser: OnboardingUserInfo,
    input: OnboardOrganizationInput,
  ): Promise<OnboardedOrganizationSummary>;

  updateOrganization(
    organizationId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: UpdateOrganizationInput,
  ): Promise<OrganizationSummary>;

  createOutlet(
    organizationId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: CreateOutletInput,
  ): Promise<OutletSummary>;

  updateOutlet(
    organizationId: string,
    outletId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: UpdateOutletInput,
  ): Promise<OutletSummary>;
}
