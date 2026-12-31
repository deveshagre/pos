import type { StaffRole } from '@pos/types';

export const PERMISSIONS = {
  ORDERS_CREATE: 'orders:create',
  ORDERS_VOID: 'orders:void',
  ORDERS_DISCOUNT: 'orders:discount',
  MENU_MANAGE: 'menu:manage',
  KOT_UPDATE: 'kot:update',
  TABLES_MANAGE: 'tables:manage',
  INVENTORY_MANAGE: 'inventory:manage',
  REPORTS_VIEW: 'reports:view',
  STAFF_MANAGE: 'staff:manage',
  SETTINGS_MANAGE: 'settings:manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  OWNER: Object.values(PERMISSIONS),
  MANAGER: [
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.ORDERS_VOID,
    PERMISSIONS.ORDERS_DISCOUNT,
    PERMISSIONS.MENU_MANAGE,
    PERMISSIONS.KOT_UPDATE,
    PERMISSIONS.TABLES_MANAGE,
    PERMISSIONS.INVENTORY_MANAGE,
    PERMISSIONS.REPORTS_VIEW,
    PERMISSIONS.STAFF_MANAGE,
  ],
  CASHIER: [PERMISSIONS.ORDERS_CREATE, PERMISSIONS.ORDERS_DISCOUNT, PERMISSIONS.TABLES_MANAGE],
  WAITER: [PERMISSIONS.ORDERS_CREATE, PERMISSIONS.TABLES_MANAGE],
  KITCHEN: [PERMISSIONS.KOT_UPDATE],
};

export function hasPermission(role: StaffRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function getPermissionsForRole(role: StaffRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}
