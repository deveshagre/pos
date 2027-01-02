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

export interface ActorContext {
  organizationId: string;
  userId: string;
  employeeId: string;
}

export interface OutletActorContext extends ActorContext {
  outletId: string;
}
