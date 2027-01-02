import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray, schema } from '@pos/database';
import { getPermissionsForRole, PERMISSIONS } from '@pos/permissions';
import {
  type CreateOutletInput,
  type OnboardOrganizationInput,
  type UpdateOrganizationInput,
  type UpdateOutletInput,
} from '@pos/validation';
import { isUuid } from '../authorization/authorization.service';
import { DatabaseService } from '../database/database.service';
import {
  type OnboardedOrganizationSummary,
  type OnboardingDataSource,
  type OnboardingUserInfo,
  type OrganizationSummary,
  type OutletSummary,
} from './onboarding.types';

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const pgErr = err as { code?: string; cause?: { code?: string } };
  return pgErr.code === '23505' || pgErr.cause?.code === '23505';
}

function parsePermissionParts(key: string): { module: string; action: string } {
  const [module = 'general', action = key] = key.split(':');
  return { module, action };
}

@Injectable()
export class DrizzleOnboardingRepository implements OnboardingDataSource {
  constructor(@Inject(DatabaseService) private readonly databaseService: DatabaseService) {}

  async onboardOrganization(
    authUser: OnboardingUserInfo,
    input: OnboardOrganizationInput,
  ): Promise<OnboardedOrganizationSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        // 1. Resolve or register the authenticated user in `users`.
        let dbUser: { id: string; status: string } | undefined;

        if (isUuid(authUser.subject)) {
          const [foundById] = await tx
            .select({ id: schema.users.id, status: schema.users.status })
            .from(schema.users)
            .where(eq(schema.users.id, authUser.subject))
            .limit(1);
          dbUser = foundById;
        }

        if (!dbUser && authUser.email) {
          const [foundByEmail] = await tx
            .select({ id: schema.users.id, status: schema.users.status })
            .from(schema.users)
            .where(eq(schema.users.email, authUser.email.toLowerCase()))
            .limit(1);
          dbUser = foundByEmail;
        }

        if (!dbUser) {
          if (!authUser.email) {
            throw new BadRequestException(
              'Authenticated user email is required for organization onboarding.',
            );
          }

          const [createdUser] = await tx
            .insert(schema.users)
            .values({
              email: authUser.email.toLowerCase(),
              fullName: input.owner.fullName ?? authUser.fullName,
              status: 'active',
            })
            .returning({ id: schema.users.id, status: schema.users.status });

          if (!createdUser) {
            throw new Error('Failed to create owner user record.');
          }
          dbUser = createdUser;
        } else if (dbUser.status !== 'active') {
          throw new ForbiddenException('User account is not active.');
        }

        // 2. Ensure organization slug does not already exist (unique constraint also enforces).
        const [existingOrg] = await tx
          .select({ id: schema.organizations.id })
          .from(schema.organizations)
          .where(eq(schema.organizations.slug, input.organization.slug))
          .limit(1);

        if (existingOrg) {
          throw new ConflictException(
            `Organization with slug "${input.organization.slug}" already exists.`,
          );
        }

        const [organization] = await tx
          .insert(schema.organizations)
          .values({
            name: input.organization.name,
            slug: input.organization.slug,
            timezone: input.organization.timezone,
            currency: input.organization.currency,
            status: 'active',
          })
          .returning({
            id: schema.organizations.id,
            name: schema.organizations.name,
            slug: schema.organizations.slug,
            status: schema.organizations.status,
            timezone: schema.organizations.timezone,
            currency: schema.organizations.currency,
          });

        if (!organization) {
          throw new Error('Failed to create organization.');
        }

        // 3. Create first outlet.
        const [outlet] = await tx
          .insert(schema.outlets)
          .values({
            organizationId: organization.id,
            name: input.outlet.name,
            code: input.outlet.code,
            timezone: input.outlet.timezone ?? null,
            address: input.outlet.address ?? null,
            phone: input.outlet.phone ?? null,
            status: 'active',
          })
          .returning({
            id: schema.outlets.id,
            organizationId: schema.outlets.organizationId,
            name: schema.outlets.name,
            code: schema.outlets.code,
            status: schema.outlets.status,
            timezone: schema.outlets.timezone,
            address: schema.outlets.address,
            phone: schema.outlets.phone,
          });

        if (!outlet) {
          throw new Error('Failed to create initial outlet.');
        }

        // 4. Register authenticated user as organization owner employee.
        const [employee] = await tx
          .insert(schema.employees)
          .values({
            organizationId: organization.id,
            userId: dbUser.id,
            defaultOutletId: outlet.id,
            employeeCode: input.owner.employeeCode,
            jobTitle: input.owner.jobTitle,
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
          });

        if (!employee) {
          throw new Error('Failed to register owner employee.');
        }

        // 5. Ensure canonical permissions exist in `permissions`.
        const allPermissionKeys = Object.values(PERMISSIONS);
        await tx
          .insert(schema.permissions)
          .values(
            allPermissionKeys.map((key) => {
              const { module, action } = parsePermissionParts(key);
              return { key, module, action, isSystem: true };
            }),
          )
          .onConflictDoNothing({ target: schema.permissions.key });

        const ownerPermissionKeys = [...getPermissionsForRole('OWNER')];
        const permissionRows = await tx
          .select({ id: schema.permissions.id, key: schema.permissions.key })
          .from(schema.permissions)
          .where(inArray(schema.permissions.key, ownerPermissionKeys));

        // 6. Create org-scoped OWNER role.
        const [ownerRole] = await tx
          .insert(schema.roles)
          .values({
            organizationId: organization.id,
            name: 'Owner',
            key: 'OWNER',
            description: 'Organization owner with full administrative permissions.',
            isSystem: true,
          })
          .returning({ id: schema.roles.id, key: schema.roles.key });

        if (!ownerRole) {
          throw new Error('Failed to create OWNER role.');
        }

        // 7. Grant all OWNER permissions to OWNER role.
        if (permissionRows.length > 0) {
          await tx.insert(schema.rolePermissions).values(
            permissionRows.map((perm) => ({
              roleId: ownerRole.id,
              permissionId: perm.id,
              grantedByEmployeeId: employee.id,
            })),
          );
        }

        // 8. Assign OWNER role org-wide (outletId = null).
        await tx.insert(schema.employeeRoles).values({
          organizationId: organization.id,
          employeeId: employee.id,
          roleId: ownerRole.id,
          outletId: null,
          assignedByEmployeeId: employee.id,
        });

        // 9. Audit log entry.
        await tx.insert(schema.auditLogs).values({
          organizationId: organization.id,
          outletId: outlet.id,
          actorUserId: dbUser.id,
          actorEmployeeId: employee.id,
          action: 'organization.onboarded',
          entityType: 'organization',
          entityId: organization.id,
          metadata: {
            slug: organization.slug,
            initialOutletCode: outlet.code,
          },
        });

        return {
          organization,
          outlet,
          employee,
          role: {
            id: ownerRole.id,
            key: ownerRole.key,
            permissions: permissionRows.map((p) => p.key).sort(),
          },
        };
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(
          'An organization or outlet with the provided unique identifier already exists.',
        );
      }
      throw err;
    }
  }

  async updateOrganization(
    organizationId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: UpdateOrganizationInput,
  ): Promise<OrganizationSummary> {
    return this.databaseService.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(schema.organizations)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.organizations.id, organizationId))
        .returning({
          id: schema.organizations.id,
          name: schema.organizations.name,
          slug: schema.organizations.slug,
          status: schema.organizations.status,
          timezone: schema.organizations.timezone,
          currency: schema.organizations.currency,
        });

      if (!updated) {
        throw new NotFoundException('Organization not found.');
      }

      await tx.insert(schema.auditLogs).values({
        organizationId,
        actorUserId,
        actorEmployeeId,
        action: 'organization.updated',
        entityType: 'organization',
        entityId: organizationId,
        metadata: { updatedFields: Object.keys(input) },
      });

      return updated;
    });
  }

  async createOutlet(
    organizationId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: CreateOutletInput,
  ): Promise<OutletSummary> {
    try {
      return await this.databaseService.db.transaction(async (tx) => {
        const [outlet] = await tx
          .insert(schema.outlets)
          .values({
            organizationId,
            name: input.name,
            code: input.code,
            timezone: input.timezone ?? null,
            address: input.address ?? null,
            phone: input.phone ?? null,
            status: 'active',
          })
          .returning({
            id: schema.outlets.id,
            organizationId: schema.outlets.organizationId,
            name: schema.outlets.name,
            code: schema.outlets.code,
            status: schema.outlets.status,
            timezone: schema.outlets.timezone,
            address: schema.outlets.address,
            phone: schema.outlets.phone,
          });

        if (!outlet) {
          throw new Error('Failed to create outlet.');
        }

        await tx.insert(schema.auditLogs).values({
          organizationId,
          outletId: outlet.id,
          actorUserId,
          actorEmployeeId,
          action: 'outlet.created',
          entityType: 'outlet',
          entityId: outlet.id,
          metadata: { code: outlet.code },
        });

        return outlet;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(
          `Outlet with code "${input.code}" already exists in this organization.`,
        );
      }
      throw err;
    }
  }

  async updateOutlet(
    organizationId: string,
    outletId: string,
    actorUserId: string,
    actorEmployeeId: string,
    input: UpdateOutletInput,
  ): Promise<OutletSummary> {
    return this.databaseService.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(schema.outlets)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(eq(schema.outlets.id, outletId), eq(schema.outlets.organizationId, organizationId)),
        )
        .returning({
          id: schema.outlets.id,
          organizationId: schema.outlets.organizationId,
          name: schema.outlets.name,
          code: schema.outlets.code,
          status: schema.outlets.status,
          timezone: schema.outlets.timezone,
          address: schema.outlets.address,
          phone: schema.outlets.phone,
        });

      if (!updated) {
        throw new NotFoundException('Outlet not found.');
      }

      await tx.insert(schema.auditLogs).values({
        organizationId,
        outletId,
        actorUserId,
        actorEmployeeId,
        action: 'outlet.updated',
        entityType: 'outlet',
        entityId: outletId,
        metadata: { updatedFields: Object.keys(input) },
      });

      return updated;
    });
  }
}
