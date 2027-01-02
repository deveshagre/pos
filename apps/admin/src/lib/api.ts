import type {
  AssignEmployeeRoleInput,
  AttachItemToCategoryInput,
  AttachModifierGroupInput,
  CreateDiningTableInput,
  CreateFloorInput,
  CreateItemVariantInput,
  CreateMenuCategoryInput,
  CreateMenuInput,
  CreateMenuItemInput,
  CreateModifierGroupInput,
  CreateModifierInput,
  CreateOrderInput,
  CreateOutletInput,
  GenerateKotInput,
  InviteEmployeeInput,
  ListEmployeesQuery,
  ListMenuItemsQuery,
  OnboardOrganizationInput,
  OrderItemInput,
  ReorderInput,
  UpdateDiningTableInput,
  UpdateDiningTableStatusInput,
  UpdateEmployeeStatusInput,
  UpdateFloorInput,
  UpdateItemAvailabilityInput,
  UpdateItemVariantInput,
  UpdateKotItemStatusInput,
  UpdateMenuCategoryInput,
  UpdateMenuInput,
  UpdateMenuItemInput,
  UpdateModifierGroupInput,
  UpdateModifierInput,
  UpdateOrderItemInput,
  UpdateOrderStatusInput,
  UpdateOrganizationInput,
  UpdateOutletInput,
  UpsertOutletItemOverrideInput,
} from '@pos/validation';
import type {
  AuthUser,
  DashboardOverview,
  DiningTableSummary,
  EmployeeListItem,
  EmployeeRoleAssignmentSummary,
  FloorSummary,
  ItemVariantSummary,
  KotSummary,
  MenuDetail,
  MenuItemDetail,
  MenuItemSummary,
  MenuSummary,
  ModifierGroupSummary,
  ModifierSummary,
  OrderDetail,
  OrderSummary,
  OrganizationSummary,
  OutletOverrideSummary,
  OutletSummary,
  PaginatedResult,
  PermissionSummary,
  RoleWithPermissions,
} from './types';

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  '',
);

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    token?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'Unable to reach the POS API server. Please check that it is running.');
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}.`;
    try {
      const payload = (await response.json()) as { message?: string | string[] };
      if (Array.isArray(payload.message)) {
        message = payload.message.join('; ');
      } else if (typeof payload.message === 'string' && payload.message.trim() !== '') {
        message = payload.message;
      }
    } catch {
      // keep default message
    }
    throw new ApiError(response.status, message);
  }

  return (await response.json()) as T;
}

export const adminApi = {
  getMe(token: string) {
    return apiRequest<AuthUser>('/auth/me', { token });
  },

  onboardOrganization(token: string, input: OnboardOrganizationInput) {
    return apiRequest<{ organization: OrganizationSummary; outlet: OutletSummary }>(
      '/onboarding/organizations',
      { method: 'POST', token, body: input },
    );
  },

  getDashboard(token: string, organizationId: string) {
    return apiRequest<DashboardOverview>(`/organizations/${organizationId}/dashboard`, { token });
  },

  getOrganization(token: string, organizationId: string) {
    return apiRequest<OrganizationSummary>(`/organizations/${organizationId}`, { token });
  },

  updateOrganization(token: string, organizationId: string, input: UpdateOrganizationInput) {
    return apiRequest<OrganizationSummary>(`/organizations/${organizationId}`, {
      method: 'PATCH',
      token,
      body: input,
    });
  },

  listOutlets(token: string, organizationId: string) {
    return apiRequest<OutletSummary[]>(`/organizations/${organizationId}/outlets`, { token });
  },

  createOutlet(token: string, organizationId: string, input: CreateOutletInput) {
    return apiRequest<OutletSummary>(`/organizations/${organizationId}/outlets`, {
      method: 'POST',
      token,
      body: input,
    });
  },

  updateOutlet(token: string, organizationId: string, outletId: string, input: UpdateOutletInput) {
    return apiRequest<OutletSummary>(`/organizations/${organizationId}/outlets/${outletId}`, {
      method: 'PATCH',
      token,
      body: input,
    });
  },

  listEmployees(token: string, organizationId: string, query: Partial<ListEmployeesQuery> = {}) {
    const params = new URLSearchParams();
    if (query.page) params.set('page', String(query.page));
    if (query.pageSize) params.set('pageSize', String(query.pageSize));
    if (query.search?.trim()) params.set('search', query.search.trim());
    if (query.status) params.set('status', query.status);
    if (query.outletId) params.set('outletId', query.outletId);
    const qs = params.toString();
    return apiRequest<PaginatedResult<EmployeeListItem>>(
      `/organizations/${organizationId}/employees${qs ? `?${qs}` : ''}`,
      { token },
    );
  },

  inviteEmployee(token: string, organizationId: string, input: InviteEmployeeInput) {
    return apiRequest<EmployeeListItem>(`/organizations/${organizationId}/employees`, {
      method: 'POST',
      token,
      body: input,
    });
  },

  updateEmployeeStatus(
    token: string,
    organizationId: string,
    employeeId: string,
    input: UpdateEmployeeStatusInput,
  ) {
    return apiRequest<EmployeeListItem>(
      `/organizations/${organizationId}/employees/${employeeId}/status`,
      { method: 'PATCH', token, body: input },
    );
  },

  listRoles(token: string, organizationId: string) {
    return apiRequest<RoleWithPermissions[]>(`/organizations/${organizationId}/roles`, { token });
  },

  listPermissions(token: string, organizationId: string) {
    return apiRequest<PermissionSummary[]>(`/organizations/${organizationId}/permissions`, {
      token,
    });
  },

  assignEmployeeRole(
    token: string,
    organizationId: string,
    employeeId: string,
    input: AssignEmployeeRoleInput,
  ) {
    return apiRequest<EmployeeRoleAssignmentSummary>(
      `/organizations/${organizationId}/employees/${employeeId}/roles`,
      { method: 'POST', token, body: input },
    );
  },

  revokeEmployeeRole(
    token: string,
    organizationId: string,
    employeeId: string,
    assignmentId: string,
  ) {
    return apiRequest<{ revoked: true; assignmentId: string }>(
      `/organizations/${organizationId}/employees/${employeeId}/roles/${assignmentId}`,
      { method: 'DELETE', token },
    );
  },

  // ---- Menus ----
  listMenus(token: string, organizationId: string, outletId: string) {
    return apiRequest<MenuSummary[]>(`/organizations/${organizationId}/outlets/${outletId}/menus`, {
      token,
    });
  },

  getMenuDetail(token: string, organizationId: string, outletId: string, menuId: string) {
    return apiRequest<MenuDetail>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}`,
      { token },
    );
  },

  createMenu(token: string, organizationId: string, outletId: string, input: CreateMenuInput) {
    return apiRequest<MenuSummary>(`/organizations/${organizationId}/outlets/${outletId}/menus`, {
      method: 'POST',
      token,
      body: input,
    });
  },

  updateMenu(
    token: string,
    organizationId: string,
    outletId: string,
    menuId: string,
    input: UpdateMenuInput,
  ) {
    return apiRequest<MenuSummary>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}`,
      { method: 'PATCH', token, body: input },
    );
  },

  deleteMenu(token: string, organizationId: string, outletId: string, menuId: string) {
    return apiRequest<{ deleted: true; id: string }>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}`,
      { method: 'DELETE', token },
    );
  },

  reorderMenus(token: string, organizationId: string, outletId: string, input: ReorderInput) {
    return apiRequest<{ updated: number }>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/reorder`,
      { method: 'PATCH', token, body: input },
    );
  },

  // ---- Categories & Placements ----
  createCategory(
    token: string,
    organizationId: string,
    outletId: string,
    menuId: string,
    input: CreateMenuCategoryInput,
  ) {
    return apiRequest<{ id: string }>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}/categories`,
      { method: 'POST', token, body: input },
    );
  },

  updateCategory(
    token: string,
    organizationId: string,
    outletId: string,
    menuId: string,
    categoryId: string,
    input: UpdateMenuCategoryInput,
  ) {
    return apiRequest<{ id: string }>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}/categories/${categoryId}`,
      { method: 'PATCH', token, body: input },
    );
  },

  deleteCategory(
    token: string,
    organizationId: string,
    outletId: string,
    menuId: string,
    categoryId: string,
  ) {
    return apiRequest<{ deleted: true; id: string }>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}/categories/${categoryId}`,
      { method: 'DELETE', token },
    );
  },

  reorderCategories(
    token: string,
    organizationId: string,
    outletId: string,
    menuId: string,
    input: ReorderInput,
  ) {
    return apiRequest<{ updated: number }>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}/categories/reorder`,
      { method: 'PATCH', token, body: input },
    );
  },

  attachItemToCategory(
    token: string,
    organizationId: string,
    outletId: string,
    menuId: string,
    categoryId: string,
    input: AttachItemToCategoryInput,
  ) {
    return apiRequest<{ id: string }>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}/categories/${categoryId}/items`,
      { method: 'POST', token, body: input },
    );
  },

  detachItemFromCategory(
    token: string,
    organizationId: string,
    outletId: string,
    menuId: string,
    categoryId: string,
    menuItemId: string,
  ) {
    return apiRequest<{ removed: true }>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}/categories/${categoryId}/items/${menuItemId}`,
      { method: 'DELETE', token },
    );
  },

  reorderCategoryItems(
    token: string,
    organizationId: string,
    outletId: string,
    menuId: string,
    categoryId: string,
    input: ReorderInput,
  ) {
    return apiRequest<{ updated: number }>(
      `/organizations/${organizationId}/outlets/${outletId}/menus/${menuId}/categories/${categoryId}/items/reorder`,
      { method: 'PATCH', token, body: input },
    );
  },

  // ---- Menu Items ----
  listMenuItems(
    token: string,
    organizationId: string,
    query: { search?: string; isEnabled?: boolean; outletId?: string } = {},
  ) {
    const params = new URLSearchParams();
    if (query.search?.trim()) params.set('search', query.search.trim());
    if (query.isEnabled !== undefined) params.set('isEnabled', String(query.isEnabled));
    if (query.outletId) params.set('outletId', query.outletId);
    const qs = params.toString();
    return apiRequest<MenuItemSummary[]>(
      `/organizations/${organizationId}/menu-items${qs ? `?${qs}` : ''}`,
      { token },
    );
  },

  getMenuItemDetail(token: string, organizationId: string, itemId: string) {
    return apiRequest<MenuItemDetail>(`/organizations/${organizationId}/menu-items/${itemId}`, {
      token,
    });
  },

  createMenuItem(token: string, organizationId: string, input: CreateMenuItemInput) {
    return apiRequest<MenuItemDetail>(`/organizations/${organizationId}/menu-items`, {
      method: 'POST',
      token,
      body: input,
    });
  },

  updateMenuItem(
    token: string,
    organizationId: string,
    itemId: string,
    input: UpdateMenuItemInput,
  ) {
    return apiRequest<MenuItemSummary>(`/organizations/${organizationId}/menu-items/${itemId}`, {
      method: 'PATCH',
      token,
      body: input,
    });
  },

  updateItemAvailability(
    token: string,
    organizationId: string,
    itemId: string,
    input: UpdateItemAvailabilityInput,
  ) {
    return apiRequest<MenuItemSummary>(
      `/organizations/${organizationId}/menu-items/${itemId}/availability`,
      { method: 'PATCH', token, body: input },
    );
  },

  deleteMenuItem(token: string, organizationId: string, itemId: string) {
    return apiRequest<{ deleted: true; id: string }>(
      `/organizations/${organizationId}/menu-items/${itemId}`,
      { method: 'DELETE', token },
    );
  },

  // ---- Outlet Overrides ----
  upsertOutletItemOverride(
    token: string,
    organizationId: string,
    outletId: string,
    itemId: string,
    input: UpsertOutletItemOverrideInput,
  ) {
    return apiRequest<OutletOverrideSummary>(
      `/organizations/${organizationId}/outlets/${outletId}/menu-items/${itemId}/override`,
      { method: 'PUT', token, body: input },
    );
  },

  deleteOutletItemOverride(
    token: string,
    organizationId: string,
    outletId: string,
    itemId: string,
  ) {
    return apiRequest<{ deleted: true }>(
      `/organizations/${organizationId}/outlets/${outletId}/menu-items/${itemId}/override`,
      { method: 'DELETE', token },
    );
  },

  // ---- Variants ----
  createVariant(
    token: string,
    organizationId: string,
    itemId: string,
    input: CreateItemVariantInput,
  ) {
    return apiRequest<ItemVariantSummary>(
      `/organizations/${organizationId}/menu-items/${itemId}/variants`,
      { method: 'POST', token, body: input },
    );
  },

  updateVariant(
    token: string,
    organizationId: string,
    itemId: string,
    variantId: string,
    input: UpdateItemVariantInput,
  ) {
    return apiRequest<ItemVariantSummary>(
      `/organizations/${organizationId}/menu-items/${itemId}/variants/${variantId}`,
      { method: 'PATCH', token, body: input },
    );
  },

  deleteVariant(token: string, organizationId: string, itemId: string, variantId: string) {
    return apiRequest<{ deleted: true; id: string }>(
      `/organizations/${organizationId}/menu-items/${itemId}/variants/${variantId}`,
      { method: 'DELETE', token },
    );
  },

  // ---- Modifier Groups & Modifiers ----
  listModifierGroups(token: string, organizationId: string) {
    return apiRequest<ModifierGroupSummary[]>(`/organizations/${organizationId}/modifier-groups`, {
      token,
    });
  },

  createModifierGroup(token: string, organizationId: string, input: CreateModifierGroupInput) {
    return apiRequest<ModifierGroupSummary>(`/organizations/${organizationId}/modifier-groups`, {
      method: 'POST',
      token,
      body: input,
    });
  },

  updateModifierGroup(
    token: string,
    organizationId: string,
    groupId: string,
    input: UpdateModifierGroupInput,
  ) {
    return apiRequest<Omit<ModifierGroupSummary, 'modifiers'>>(
      `/organizations/${organizationId}/modifier-groups/${groupId}`,
      { method: 'PATCH', token, body: input },
    );
  },

  deleteModifierGroup(token: string, organizationId: string, groupId: string) {
    return apiRequest<{ deleted: true; id: string }>(
      `/organizations/${organizationId}/modifier-groups/${groupId}`,
      { method: 'DELETE', token },
    );
  },

  createModifier(
    token: string,
    organizationId: string,
    groupId: string,
    input: CreateModifierInput,
  ) {
    return apiRequest<ModifierSummary>(
      `/organizations/${organizationId}/modifier-groups/${groupId}/modifiers`,
      { method: 'POST', token, body: input },
    );
  },

  updateModifier(
    token: string,
    organizationId: string,
    groupId: string,
    modifierId: string,
    input: UpdateModifierInput,
  ) {
    return apiRequest<ModifierSummary>(
      `/organizations/${organizationId}/modifier-groups/${groupId}/modifiers/${modifierId}`,
      { method: 'PATCH', token, body: input },
    );
  },

  deleteModifier(token: string, organizationId: string, groupId: string, modifierId: string) {
    return apiRequest<{ deleted: true; id: string }>(
      `/organizations/${organizationId}/modifier-groups/${groupId}/modifiers/${modifierId}`,
      { method: 'DELETE', token },
    );
  },

  attachModifierGroupToItem(
    token: string,
    organizationId: string,
    itemId: string,
    input: AttachModifierGroupInput,
  ) {
    return apiRequest<{ id: string }>(
      `/organizations/${organizationId}/menu-items/${itemId}/modifier-groups`,
      { method: 'POST', token, body: input },
    );
  },

  detachModifierGroupFromItem(
    token: string,
    organizationId: string,
    itemId: string,
    groupId: string,
  ) {
    return apiRequest<{ removed: true }>(
      `/organizations/${organizationId}/menu-items/${itemId}/modifier-groups/${groupId}`,
      { method: 'DELETE', token },
    );
  },

  // ---- Floors & Dining Tables ----
  listFloors(token: string, organizationId: string, outletId: string, includeTables = true) {
    return apiRequest<FloorSummary[]>(
      `/organizations/${organizationId}/outlets/${outletId}/floors?includeTables=${includeTables}`,
      { token },
    );
  },

  createFloor(token: string, organizationId: string, outletId: string, input: CreateFloorInput) {
    return apiRequest<FloorSummary>(`/organizations/${organizationId}/outlets/${outletId}/floors`, {
      method: 'POST',
      token,
      body: input,
    });
  },

  updateFloor(
    token: string,
    organizationId: string,
    outletId: string,
    floorId: string,
    input: UpdateFloorInput,
  ) {
    return apiRequest<FloorSummary>(
      `/organizations/${organizationId}/outlets/${outletId}/floors/${floorId}`,
      { method: 'PATCH', token, body: input },
    );
  },

  deleteFloor(token: string, organizationId: string, outletId: string, floorId: string) {
    return apiRequest<{ deleted: true; id: string }>(
      `/organizations/${organizationId}/outlets/${outletId}/floors/${floorId}`,
      { method: 'DELETE', token },
    );
  },

  reorderFloors(token: string, organizationId: string, outletId: string, input: ReorderInput) {
    return apiRequest<{ updated: number }>(
      `/organizations/${organizationId}/outlets/${outletId}/floors/reorder`,
      { method: 'PATCH', token, body: input },
    );
  },

  listTables(
    token: string,
    organizationId: string,
    outletId: string,
    query: { floorId?: string; status?: string; isActive?: boolean } = {},
  ) {
    const params = new URLSearchParams();
    if (query.floorId) params.set('floorId', query.floorId);
    if (query.status) params.set('status', query.status);
    if (query.isActive !== undefined) params.set('isActive', String(query.isActive));
    const qs = params.toString();
    return apiRequest<DiningTableSummary[]>(
      `/organizations/${organizationId}/outlets/${outletId}/tables${qs ? `?${qs}` : ''}`,
      { token },
    );
  },

  createTable(
    token: string,
    organizationId: string,
    outletId: string,
    input: CreateDiningTableInput,
  ) {
    return apiRequest<DiningTableSummary>(
      `/organizations/${organizationId}/outlets/${outletId}/tables`,
      { method: 'POST', token, body: input },
    );
  },

  updateTable(
    token: string,
    organizationId: string,
    outletId: string,
    tableId: string,
    input: UpdateDiningTableInput,
  ) {
    return apiRequest<DiningTableSummary>(
      `/organizations/${organizationId}/outlets/${outletId}/tables/${tableId}`,
      { method: 'PATCH', token, body: input },
    );
  },

  updateTableStatus(
    token: string,
    organizationId: string,
    outletId: string,
    tableId: string,
    input: UpdateDiningTableStatusInput,
  ) {
    return apiRequest<DiningTableSummary>(
      `/organizations/${organizationId}/outlets/${outletId}/tables/${tableId}/status`,
      { method: 'PATCH', token, body: input },
    );
  },

  deleteTable(token: string, organizationId: string, outletId: string, tableId: string) {
    return apiRequest<{ deleted: true; id: string }>(
      `/organizations/${organizationId}/outlets/${outletId}/tables/${tableId}`,
      { method: 'DELETE', token },
    );
  },

  reorderTables(token: string, organizationId: string, outletId: string, input: ReorderInput) {
    return apiRequest<{ updated: number }>(
      `/organizations/${organizationId}/outlets/${outletId}/tables/reorder`,
      { method: 'PATCH', token, body: input },
    );
  },

  // ---- Orders & KOT ----
  listOrders(
    token: string,
    organizationId: string,
    outletId: string,
    query: { status?: string; orderType?: string; tableId?: string } = {},
  ) {
    const params = new URLSearchParams();
    if (query.status) params.set('status', query.status);
    if (query.orderType) params.set('orderType', query.orderType);
    if (query.tableId) params.set('tableId', query.tableId);
    const qs = params.toString();
    return apiRequest<OrderSummary[]>(
      `/organizations/${organizationId}/outlets/${outletId}/orders${qs ? `?${qs}` : ''}`,
      { token },
    );
  },

  getOrderDetail(token: string, organizationId: string, outletId: string, orderId: string) {
    return apiRequest<OrderDetail>(
      `/organizations/${organizationId}/outlets/${outletId}/orders/${orderId}`,
      { token },
    );
  },

  createOrder(token: string, organizationId: string, outletId: string, input: CreateOrderInput) {
    return apiRequest<OrderDetail>(`/organizations/${organizationId}/outlets/${outletId}/orders`, {
      method: 'POST',
      token,
      body: input,
    });
  },

  addOrderItem(
    token: string,
    organizationId: string,
    outletId: string,
    orderId: string,
    input: OrderItemInput,
  ) {
    return apiRequest<OrderDetail>(
      `/organizations/${organizationId}/outlets/${outletId}/orders/${orderId}/items`,
      { method: 'POST', token, body: input },
    );
  },

  updateOrderItem(
    token: string,
    organizationId: string,
    outletId: string,
    orderId: string,
    itemId: string,
    input: UpdateOrderItemInput,
  ) {
    return apiRequest<OrderDetail>(
      `/organizations/${organizationId}/outlets/${outletId}/orders/${orderId}/items/${itemId}`,
      { method: 'PATCH', token, body: input },
    );
  },

  removeOrderItem(
    token: string,
    organizationId: string,
    outletId: string,
    orderId: string,
    itemId: string,
  ) {
    return apiRequest<OrderDetail>(
      `/organizations/${organizationId}/outlets/${outletId}/orders/${orderId}/items/${itemId}`,
      { method: 'DELETE', token },
    );
  },

  updateOrderStatus(
    token: string,
    organizationId: string,
    outletId: string,
    orderId: string,
    input: UpdateOrderStatusInput,
  ) {
    return apiRequest<OrderDetail>(
      `/organizations/${organizationId}/outlets/${outletId}/orders/${orderId}/status`,
      { method: 'PATCH', token, body: input },
    );
  },

  generateKot(
    token: string,
    organizationId: string,
    outletId: string,
    orderId: string,
    input: GenerateKotInput,
  ) {
    return apiRequest<KotSummary>(
      `/organizations/${organizationId}/outlets/${outletId}/orders/${orderId}/kots`,
      { method: 'POST', token, body: input },
    );
  },

  listOutletKots(token: string, organizationId: string, outletId: string, status?: string) {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return apiRequest<KotSummary[]>(
      `/organizations/${organizationId}/outlets/${outletId}/kots${qs}`,
      { token },
    );
  },

  updateKotItemStatus(
    token: string,
    organizationId: string,
    outletId: string,
    orderId: string,
    kotId: string,
    kotItemId: string,
    input: UpdateKotItemStatusInput,
  ) {
    return apiRequest<KotSummary>(
      `/organizations/${organizationId}/outlets/${outletId}/orders/${orderId}/kots/${kotId}/items/${kotItemId}/status`,
      { method: 'PATCH', token, body: input },
    );
  },
};

export type { ListMenuItemsQuery };
