import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PERMISSIONS } from '@pos/permissions';
import { type AuthorizationContext } from '../authorization/authorization.types';
import {
  RequireOrgAccess,
  RequirePermissions,
} from '../authorization/decorators/authorization.decorators';
import { CurrentAuthContext } from '../authorization/decorators/current-auth-context.decorator';
import { type OrganizationSummary, type OutletSummary } from '../onboarding/onboarding.types';
import { AdminService } from './admin.service';
import {
  type DashboardOverview,
  type EmployeeListItem,
  type EmployeeRoleAssignmentSummary,
  type PaginatedResult,
  type PermissionSummary,
  type RoleWithPermissions,
} from './admin.types';

@Controller('organizations/:organizationId')
export class AdminController {
  constructor(@Inject(AdminService) private readonly adminService: AdminService) {}

  @Get()
  @RequireOrgAccess()
  getOrganization(
    @CurrentAuthContext() authContext: AuthorizationContext,
  ): Promise<OrganizationSummary> {
    return this.adminService.getOrganization(authContext);
  }

  @Get('outlets')
  @RequireOrgAccess()
  listOutlets(@CurrentAuthContext() authContext: AuthorizationContext): Promise<OutletSummary[]> {
    return this.adminService.listOutlets(authContext);
  }

  @Get('employees')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.STAFF_MANAGE)
  listEmployees(
    @CurrentAuthContext() authContext: AuthorizationContext,
    @Query() query: Record<string, unknown>,
  ): Promise<PaginatedResult<EmployeeListItem>> {
    return this.adminService.listEmployees(authContext, query);
  }

  @Post('employees')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.STAFF_MANAGE)
  inviteEmployee(
    @CurrentAuthContext() authContext: AuthorizationContext,
    @Body() body: unknown,
  ): Promise<EmployeeListItem> {
    return this.adminService.inviteEmployee(authContext, body);
  }

  @Patch('employees/:employeeId/status')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.STAFF_MANAGE)
  updateEmployeeStatus(
    @CurrentAuthContext() authContext: AuthorizationContext,
    @Param('employeeId') employeeId: string,
    @Body() body: unknown,
  ): Promise<EmployeeListItem> {
    return this.adminService.updateEmployeeStatus(authContext, employeeId, body);
  }

  @Get('roles')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.STAFF_MANAGE)
  listRoles(
    @CurrentAuthContext() authContext: AuthorizationContext,
  ): Promise<RoleWithPermissions[]> {
    return this.adminService.listRoles(authContext);
  }

  @Get('permissions')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.STAFF_MANAGE)
  listPermissions(): Promise<PermissionSummary[]> {
    return this.adminService.listPermissions();
  }

  @Post('employees/:employeeId/roles')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.STAFF_MANAGE)
  assignEmployeeRole(
    @CurrentAuthContext() authContext: AuthorizationContext,
    @Param('employeeId') employeeId: string,
    @Body() body: unknown,
  ): Promise<EmployeeRoleAssignmentSummary> {
    return this.adminService.assignEmployeeRole(authContext, employeeId, body);
  }

  @Delete('employees/:employeeId/roles/:assignmentId')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.STAFF_MANAGE)
  revokeEmployeeRole(
    @CurrentAuthContext() authContext: AuthorizationContext,
    @Param('employeeId') employeeId: string,
    @Param('assignmentId') assignmentId: string,
  ): Promise<{ revoked: true; assignmentId: string }> {
    return this.adminService.revokeEmployeeRole(authContext, employeeId, assignmentId);
  }

  @Get('dashboard')
  @RequireOrgAccess()
  @RequirePermissions(PERMISSIONS.REPORTS_VIEW)
  getDashboardOverview(
    @CurrentAuthContext() authContext: AuthorizationContext,
  ): Promise<DashboardOverview> {
    return this.adminService.getDashboardOverview(authContext);
  }
}
