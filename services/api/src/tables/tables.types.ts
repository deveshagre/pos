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

export interface OutletActorContext {
  organizationId: string;
  outletId: string;
  userId: string;
  employeeId: string;
}
