export interface AuthUser {
  subject: string;
  email?: string;
  username?: string;
  clientId?: string;
  scopes: string[];
  tokenUse: 'access';
  provider: 'cognito' | 'local';
  issuer: string;
  issuedAt: number;
  expiresAt: number;
  tokenId?: string;
}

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

export interface EmployeeListItem {
  id: string;
  organizationId: string;
  userId: string;
  email: string;
  fullName: string;
  userStatus: 'active' | 'invited' | 'suspended' | 'disabled';
  defaultOutletId: string | null;
  employeeCode: string;
  jobTitle: string | null;
  status: 'active' | 'inactive' | 'terminated';
  hiredAt: string | null;
  terminatedAt: string | null;
  createdAt: string;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface RoleWithPermissions {
  id: string;
  organizationId: string;
  name: string;
  key: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
}

export interface PermissionSummary {
  id: string;
  key: string;
  module: string;
  action: string;
  description: string | null;
  isSystem: boolean;
}

export interface EmployeeRoleAssignmentSummary {
  id: string;
  organizationId: string;
  employeeId: string;
  roleId: string;
  outletId: string | null;
  createdAt: string;
}

export interface AuditLogSummary {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  outletId: string | null;
  actorUserId: string | null;
  actorEmployeeId: string | null;
  createdAt: string;
}

export interface DashboardOverview {
  organization: OrganizationSummary;
  outlets: {
    total: number;
    active: number;
  };
  employees: {
    total: number;
    active: number;
    inactive: number;
    terminated: number;
  };
  roles: {
    total: number;
  };
  recentAuditLogs: AuditLogSummary[];
}

export interface MenuSummary {
  id: string;
  organizationId: string;
  outletId: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  displayOrder: number;
}

export interface ItemVariantSummary {
  id: string;
  menuItemId: string;
  name: string;
  sku: string | null;
  priceMinor: number;
  isDefault: boolean;
  isAvailable: boolean;
  isSoldOut: boolean;
  displayOrder: number;
}

export interface ModifierSummary {
  id: string;
  modifierGroupId: string;
  name: string;
  priceMinor: number;
  isAvailable: boolean;
  isSoldOut: boolean;
  displayOrder: number;
}

export interface ModifierGroupSummary {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  minSelect: number;
  maxSelect: number | null;
  isRequired: boolean;
  isActive: boolean;
  displayOrder: number;
  modifiers: ModifierSummary[];
}

export interface OutletOverrideSummary {
  id: string;
  organizationId: string;
  outletId: string;
  menuItemId: string;
  priceMinor: number | null;
  isEnabled: boolean | null;
  isAvailable: boolean | null;
  isSoldOut: boolean | null;
}

export interface EffectiveItemState {
  priceMinor: number;
  isEnabled: boolean;
  isAvailable: boolean;
  isSoldOut: boolean;
  hasOutletOverride: boolean;
}

export interface MenuItemSummary {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  basePriceMinor: number;
  currency: string;
  taxRateBps: number;
  isEnabled: boolean;
  isAvailable: boolean;
  isSoldOut: boolean;
  displayOrder: number;
  effective?: EffectiveItemState;
}

export interface MenuItemDetail extends MenuItemSummary {
  variants: ItemVariantSummary[];
  modifierGroups: (ModifierGroupSummary & { linkDisplayOrder: number })[];
  outletOverrides: OutletOverrideSummary[];
}

export interface MenuCategoryNode {
  id: string;
  menuId: string;
  parentCategoryId: string | null;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  isActive: boolean;
  displayOrder: number;
  items: (MenuItemSummary & {
    placementDisplayOrder: number;
    variants: ItemVariantSummary[];
    modifierGroups: (ModifierGroupSummary & { linkDisplayOrder: number })[];
  })[];
  subcategories: MenuCategoryNode[];
}

export interface MenuDetail extends MenuSummary {
  categories: MenuCategoryNode[];
}

export type DiningTableStatus = 'available' | 'occupied' | 'reserved' | 'blocked';

export interface DiningTableSummary {
  id: string;
  organizationId: string;
  outletId: string;
  floorId: string;
  tableNumber: string;
  name: string | null;
  capacity: number;
  status: DiningTableStatus;
  description: string | null;
  qrCodeIdentifier: string | null;
  isActive: boolean;
  displayOrder: number;
}

export interface FloorSummary {
  id: string;
  organizationId: string;
  outletId: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  displayOrder: number;
  tables?: DiningTableSummary[];
}

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
export type OrderStatus =
  'draft' | 'placed' | 'preparing' | 'ready' | 'served' | 'completed' | 'cancelled';
export type KotStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type KotItemStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'cancelled';

export interface OrderItemModifierSnapshot {
  id: string;
  modifierId: string | null;
  modifierGroupNameSnapshot: string;
  modifierNameSnapshot: string;
  priceMinorSnapshot: number;
}

export interface OrderItemSummary {
  id: string;
  orderId: string;
  menuItemId: string | null;
  variantId: string | null;
  itemNameSnapshot: string;
  variantNameSnapshot: string | null;
  unitPriceMinor: number;
  modifiersTotalMinor: number;
  taxRateBpsSnapshot: number;
  quantity: number;
  lineSubtotalMinor: number;
  lineTaxMinor: number;
  lineTotalMinor: number;
  specialInstructions: string | null;
  isSentToKitchen: boolean;
  addedByEmployeeId: string;
  createdAt: string;
  modifiers: OrderItemModifierSnapshot[];
}

export interface KotItemSummary {
  id: string;
  kotId: string;
  orderItemId: string;
  quantity: number;
  status: KotItemStatus;
  notes: string | null;
  preparingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  updatedByEmployeeId: string | null;
  itemNameSnapshot?: string;
  variantNameSnapshot?: string | null;
  specialInstructions?: string | null;
}

export interface KotSummary {
  id: string;
  organizationId: string;
  outletId: string;
  orderId: string;
  ticketNumber: number;
  label: string | null;
  status: KotStatus;
  createdByEmployeeId: string;
  preparingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  items: KotItemSummary[];
}

export interface OrderEventSummary {
  id: string;
  orderId: string;
  kotId: string | null;
  eventType: string;
  actorEmployeeId: string | null;
  actorUserId: string | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export interface OrderSummary {
  id: string;
  organizationId: string;
  outletId: string;
  tableId: string | null;
  orderNumber: string;
  orderType: OrderType;
  status: OrderStatus;
  currency: string;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  guestCount: number | null;
  notes: string | null;
  createdByEmployeeId: string;
  placedAt: string | null;
  servedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelledReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetail extends OrderSummary {
  items: OrderItemSummary[];
  kots: KotSummary[];
  events: OrderEventSummary[];
}
