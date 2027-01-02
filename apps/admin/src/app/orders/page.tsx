'use client';

import { createOrderSchema } from '@pos/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AppShell } from '../../components/AppShell';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../../components/StateViews';
import { adminApi, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatMoney } from '../../lib/format';
import type {
  DiningTableSummary,
  MenuItemDetail,
  MenuItemSummary,
  OrderStatus,
  OrderSummary,
  OrderType,
  OutletSummary,
} from '../../lib/types';

interface DraftOrderItem {
  key: string;
  menuItemId: string;
  itemName: string;
  variantId?: string;
  variantName?: string;
  modifierIds: string[];
  modifierNames: string[];
  unitPriceMinor: number;
  modifiersTotalMinor: number;
  taxRateBps: number;
  currency: string;
  quantity: number;
  specialInstructions: string;
}

const ORDER_STATUSES: OrderStatus[] = [
  'draft',
  'placed',
  'preparing',
  'ready',
  'served',
  'completed',
  'cancelled',
];

function OrdersContent() {
  const { accessToken, organizationId } = useAuth();
  const router = useRouter();

  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [tables, setTables] = useState<DiningTableSummary[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemSummary[]>([]);

  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create order builder state
  const [createOpen, setCreateOpen] = useState(false);
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableId, setTableId] = useState('');
  const [guestCount, setGuestCount] = useState('2');
  const [orderNotes, setOrderNotes] = useState('');
  const [placeImmediately, setPlaceImmediately] = useState(true);
  const [generateKot, setGenerateKot] = useState(true);
  const [draftItems, setDraftItems] = useState<DraftOrderItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string>('');

  // Draft item inline edit state
  const [editingDraftKey, setEditingDraftKey] = useState<string | null>(null);
  const [editDraftQty, setEditDraftQty] = useState('1');
  const [editDraftInstructions, setEditDraftInstructions] = useState('');

  // Menu item browser selection
  const [selectedMenuItemId, setSelectedMenuItemId] = useState('');
  const [selectedItemDetail, setSelectedItemDetail] = useState<MenuItemDetail | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [selectedModifierIds, setSelectedModifierIds] = useState<string[]>([]);
  const [itemQty, setItemQty] = useState('1');
  const [itemInstructions, setItemInstructions] = useState('');

  const loadOutlets = useCallback(async () => {
    if (!accessToken || !organizationId) return;
    try {
      const list = await adminApi.listOutlets(accessToken, organizationId);
      setOutlets(list);
      setSelectedOutletId((prev) =>
        prev && list.some((o) => o.id === prev) ? prev : (list[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load outlets.');
    }
  }, [accessToken, organizationId]);

  const loadOrders = useCallback(async () => {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setLoading(true);
    setError(null);
    try {
      const [orderList, tableList, itemList] = await Promise.all([
        adminApi.listOrders(accessToken, organizationId, selectedOutletId, {
          status: statusFilter || undefined,
          orderType: typeFilter || undefined,
        }),
        adminApi.listTables(accessToken, organizationId, selectedOutletId),
        adminApi.listMenuItems(accessToken, organizationId, {
          isEnabled: true,
          outletId: selectedOutletId,
        }),
      ]);
      setOrders(orderList);
      setTables(tableList);
      setMenuItems(itemList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, organizationId, selectedOutletId, statusFilter, typeFilter]);

  useEffect(() => {
    void loadOutlets();
  }, [loadOutlets]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (!autoRefresh || !selectedOutletId) return;
    const timer = window.setInterval(() => {
      void loadOrders();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, loadOrders, selectedOutletId]);

  useEffect(() => {
    if (!accessToken || !organizationId || !selectedMenuItemId) {
      setSelectedItemDetail(null);
      setSelectedVariantId('');
      setSelectedModifierIds([]);
      return;
    }
    let cancelled = false;
    adminApi
      .getMenuItemDetail(accessToken, organizationId, selectedMenuItemId)
      .then((detail) => {
        if (cancelled) return;
        setSelectedItemDetail(detail);
        const defVariant = detail.variants.find((v) => v.isDefault);
        setSelectedVariantId(defVariant?.id ?? '');
        setSelectedModifierIds([]);
      })
      .catch((err) => {
        if (!cancelled) {
          setSelectedItemDetail(null);
          setError(err instanceof ApiError ? err.message : 'Failed to load menu item details.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, organizationId, selectedMenuItemId]);

  const tableLabelMap = useMemo(
    () =>
      new Map(tables.map((t) => [t.id, t.name ? `${t.tableNumber} (${t.name})` : t.tableNumber])),
    [tables],
  );

  const selectableTables = useMemo(
    () => tables.filter((t) => t.status !== 'blocked' && t.isActive),
    [tables],
  );

  const draftTotals = useMemo(() => {
    let subtotalMinor = 0;
    let taxMinor = 0;
    for (const line of draftItems) {
      const lineSub = (line.unitPriceMinor + line.modifiersTotalMinor) * line.quantity;
      const lineTax = Math.round((lineSub * line.taxRateBps) / 10_000);
      subtotalMinor += lineSub;
      taxMinor += lineTax;
    }
    return {
      subtotalMinor,
      taxMinor,
      totalMinor: subtotalMinor + taxMinor,
      currency: draftItems[0]?.currency ?? 'INR',
    };
  }, [draftItems]);

  const statusCounts = useMemo(() => {
    const counts: Record<OrderStatus, number> = {
      draft: 0,
      placed: 0,
      preparing: 0,
      ready: 0,
      served: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const o of orders) {
      counts[o.status] += 1;
    }
    return counts;
  }, [orders]);

  function openCreator() {
    idempotencyKeyRef.current = crypto.randomUUID();
    setCreateOpen(true);
    setError(null);
    setSuccess(null);
  }

  function handleAddDraftItem() {
    if (!selectedItemDetail) return;

    for (const group of selectedItemDetail.modifierGroups) {
      const availableIds = new Set(
        group.modifiers.filter((m) => m.isAvailable && !m.isSoldOut).map((m) => m.id),
      );
      const selectedCount = selectedModifierIds.filter((id) => availableIds.has(id)).length;
      const minRequired = Math.max(group.minSelect, group.isRequired ? 1 : 0);
      if (selectedCount < minRequired) {
        setError(`"${group.name}" requires at least ${minRequired} selection(s).`);
        return;
      }
      if (group.maxSelect !== null && selectedCount > group.maxSelect) {
        setError(`"${group.name}" allows at most ${group.maxSelect} selection(s).`);
        return;
      }
    }

    const summary = menuItems.find((i) => i.id === selectedItemDetail.id);
    const variant = selectedItemDetail.variants.find((v) => v.id === selectedVariantId);
    const effectivePrice =
      variant?.priceMinor ?? summary?.effective?.priceMinor ?? selectedItemDetail.basePriceMinor;

    const allMods = selectedItemDetail.modifierGroups.flatMap((g) => g.modifiers);
    const chosenMods = allMods.filter((m) => selectedModifierIds.includes(m.id));
    const modifiersTotalMinor = chosenMods.reduce((sum, m) => sum + m.priceMinor, 0);
    const qty = Math.max(1, Number.parseInt(itemQty || '1', 10));

    setError(null);
    setDraftItems((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        menuItemId: selectedItemDetail.id,
        itemName: selectedItemDetail.name,
        variantId: variant?.id,
        variantName: variant?.name,
        modifierIds: chosenMods.map((m) => m.id),
        modifierNames: chosenMods.map((m) => m.name),
        unitPriceMinor: effectivePrice,
        modifiersTotalMinor,
        taxRateBps: selectedItemDetail.taxRateBps,
        currency: selectedItemDetail.currency,
        quantity: qty,
        specialInstructions: itemInstructions.trim(),
      },
    ]);

    setSelectedMenuItemId('');
    setSelectedItemDetail(null);
    setItemQty('1');
    setItemInstructions('');
  }

  function handleSaveDraftItemEdit(key: string) {
    const qty = Number.parseInt(editDraftQty || '', 10);
    if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
      setError('Quantity must be an integer between 1 and 999.');
      return;
    }
    setError(null);
    setDraftItems((prev) =>
      prev.map((d) =>
        d.key === key
          ? {
              ...d,
              quantity: qty,
              specialInstructions: editDraftInstructions.trim(),
            }
          : d,
      ),
    );
    setEditingDraftKey(null);
  }

  async function handleCreateOrder(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId || !selectedOutletId || submitting) return;
    setError(null);
    setSuccess(null);

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }

    const parsed = createOrderSchema.safeParse({
      orderType,
      tableId: orderType === 'dine_in' && tableId ? tableId : undefined,
      guestCount:
        orderType === 'dine_in' && guestCount.trim() ? Number.parseInt(guestCount, 10) : undefined,
      notes: orderNotes.trim() || undefined,
      idempotencyKey: idempotencyKeyRef.current,
      placeImmediately,
      generateKot: placeImmediately && generateKot && draftItems.length > 0,
      items: draftItems.map((d) => ({
        menuItemId: d.menuItemId,
        variantId: d.variantId,
        modifierIds: d.modifierIds.length > 0 ? d.modifierIds : undefined,
        quantity: d.quantity,
        specialInstructions: d.specialInstructions || undefined,
      })),
    });

    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setSubmitting(true);
    try {
      const created = await adminApi.createOrder(
        accessToken,
        organizationId,
        selectedOutletId,
        parsed.data,
      );
      setCreateOpen(false);
      setDraftItems([]);
      setOrderNotes('');
      setTableId('');
      idempotencyKeyRef.current = '';
      setSuccess(`Order ${created.orderNumber} created.`);
      router.push(`/orders/${created.id}?outletId=${selectedOutletId}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create order.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Create dine-in, takeaway, and delivery orders and monitor kitchen progress."
        action={
          <div className="toolbar">
            {outlets.length > 0 ? (
              <select
                className="select"
                style={{ minWidth: 200 }}
                value={selectedOutletId}
                onChange={(e) => setSelectedOutletId(e.target.value)}
                aria-label="Select outlet"
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.code})
                  </option>
                ))}
              </select>
            ) : null}
            {selectedOutletId ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => (createOpen ? setCreateOpen(false) : openCreator())}
              >
                {createOpen ? 'Close Creator' : 'New Order'}
              </button>
            ) : null}
          </div>
        }
      />

      {!organizationId ? (
        <div className="card">
          <EmptyState
            title="No organization selected"
            description="Select an organization on the Overview page to manage orders."
          />
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} onRetry={() => void loadOrders()} /> : null}
      {success ? (
        <div className="banner banner-success" role="status">
          <span>{success}</span>
        </div>
      ) : null}

      {createOpen && selectedOutletId ? (
        <section className="card" style={{ marginBottom: 20 }}>
          <div className="card-header">
            <h2 className="card-title">Create Order</h2>
          </div>
          <div className="card-body">
            <form onSubmit={handleCreateOrder} style={{ display: 'grid', gap: 18 }}>
              <div className="form-grid">
                <div className="field">
                  <label className="label" htmlFor="ord-type">
                    Order Type
                  </label>
                  <select
                    id="ord-type"
                    className="select"
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value as OrderType)}
                  >
                    <option value="dine_in">Dine-in</option>
                    <option value="takeaway">Takeaway</option>
                    <option value="delivery">Delivery</option>
                  </select>
                </div>

                {orderType === 'dine_in' ? (
                  <>
                    <div className="field">
                      <label className="label" htmlFor="ord-table">
                        Table (optional)
                      </label>
                      <select
                        id="ord-table"
                        className="select"
                        value={tableId}
                        onChange={(e) => setTableId(e.target.value)}
                      >
                        <option value="">No table assigned</option>
                        {selectableTables.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.tableNumber}
                            {t.name ? ` — ${t.name}` : ''} ({t.capacity} seats · {t.status})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="ord-guests">
                        Guest Count
                      </label>
                      <input
                        id="ord-guests"
                        className="input"
                        type="number"
                        min="1"
                        max="200"
                        value={guestCount}
                        onChange={(e) => setGuestCount(e.target.value)}
                      />
                    </div>
                  </>
                ) : null}

                <div className="field field-full">
                  <label className="label" htmlFor="ord-notes">
                    Order Notes (optional)
                  </label>
                  <input
                    id="ord-notes"
                    className="input"
                    placeholder="Allergy info, delivery instructions…"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                  />
                </div>
              </div>

              {/* Browse menu items */}
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-sm)',
                  padding: 14,
                  display: 'grid',
                  gap: 12,
                  background: 'var(--bg)',
                }}
              >
                <div style={{ fontWeight: 600 }}>Add Menu Item</div>
                <div className="toolbar">
                  <select
                    className="select"
                    style={{ maxWidth: 320 }}
                    value={selectedMenuItemId}
                    onChange={(e) => setSelectedMenuItemId(e.target.value)}
                  >
                    <option value="">Select menu item…</option>
                    {menuItems
                      .filter((i) => i.effective?.isAvailable ?? i.isAvailable)
                      .filter((i) => !(i.effective?.isSoldOut ?? i.isSoldOut))
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} —{' '}
                          {formatMoney(
                            item.effective?.priceMinor ?? item.basePriceMinor,
                            item.currency,
                          )}
                        </option>
                      ))}
                  </select>
                  <input
                    className="input"
                    type="number"
                    min="1"
                    max="999"
                    style={{ maxWidth: 90 }}
                    value={itemQty}
                    onChange={(e) => setItemQty(e.target.value)}
                    aria-label="Quantity"
                  />
                  <input
                    className="input"
                    style={{ maxWidth: 260 }}
                    placeholder="Special instructions"
                    value={itemInstructions}
                    onChange={(e) => setItemInstructions(e.target.value)}
                  />
                </div>

                {selectedItemDetail ? (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {selectedItemDetail.variants.length > 0 ? (
                      <div>
                        <div className="label" style={{ marginBottom: 4 }}>
                          Variant / Size
                        </div>
                        <select
                          className="select"
                          style={{ maxWidth: 260 }}
                          value={selectedVariantId}
                          onChange={(e) => setSelectedVariantId(e.target.value)}
                        >
                          <option value="">Standard</option>
                          {selectedItemDetail.variants
                            .filter((v) => v.isAvailable && !v.isSoldOut)
                            .map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({formatMoney(v.priceMinor, selectedItemDetail.currency)})
                              </option>
                            ))}
                        </select>
                      </div>
                    ) : null}

                    {selectedItemDetail.modifierGroups.map((group) => {
                      const availableMods = group.modifiers.filter(
                        (m) => m.isAvailable && !m.isSoldOut,
                      );
                      const availableIds = new Set(availableMods.map((m) => m.id));
                      const selectedCount = selectedModifierIds.filter((id) =>
                        availableIds.has(id),
                      ).length;
                      const minRequired = Math.max(group.minSelect, group.isRequired ? 1 : 0);
                      const atMax = group.maxSelect !== null && selectedCount >= group.maxSelect;
                      const constraints: string[] = [];
                      if (group.isRequired) constraints.push('Required');
                      if (minRequired > 0) constraints.push(`Min ${minRequired}`);
                      if (group.maxSelect !== null) constraints.push(`Max ${group.maxSelect}`);

                      return (
                        <div key={group.id}>
                          <div className="label" style={{ marginBottom: 4 }}>
                            {group.name}
                            {constraints.length > 0 ? (
                              <span
                                style={{
                                  marginLeft: 8,
                                  fontSize: 11,
                                  fontWeight: 400,
                                  color:
                                    selectedCount < minRequired
                                      ? 'var(--warning)'
                                      : 'var(--text-muted)',
                                }}
                              >
                                ({constraints.join(' · ')} — {selectedCount} selected)
                              </span>
                            ) : null}
                          </div>
                          <div className="chip-list">
                            {availableMods.map((mod) => {
                              const checked = selectedModifierIds.includes(mod.id);
                              const disabled = !checked && atMax;
                              return (
                                <label
                                  key={mod.id}
                                  className="chip"
                                  style={{
                                    display: 'inline-flex',
                                    gap: 6,
                                    cursor: disabled ? 'not-allowed' : 'pointer',
                                    opacity: disabled ? 0.55 : 1,
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={disabled}
                                    onChange={() =>
                                      setSelectedModifierIds((prev) =>
                                        checked
                                          ? prev.filter((id) => id !== mod.id)
                                          : atMax
                                            ? prev
                                            : [...prev, mod.id],
                                      )
                                    }
                                  />
                                  {mod.name} (+
                                  {formatMoney(mod.priceMinor, selectedItemDetail.currency)})
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    <div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleAddDraftItem}
                      >
                        Add Item to Order
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Draft items list & totals */}
              {draftItems.length > 0 ? (
                <div className="card">
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Qty</th>
                          <th>Line Subtotal</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {draftItems.map((line) => {
                          const isEditing = editingDraftKey === line.key;
                          return (
                            <tr key={line.key}>
                              <td>
                                <div style={{ fontWeight: 550 }}>
                                  {line.itemName}
                                  {line.variantName ? ` (${line.variantName})` : ''}
                                </div>
                                {line.modifierNames.length > 0 ? (
                                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                    + {line.modifierNames.join(', ')}
                                  </div>
                                ) : null}
                                {isEditing ? (
                                  <input
                                    className="input"
                                    style={{ marginTop: 6 }}
                                    placeholder="Special instructions"
                                    value={editDraftInstructions}
                                    onChange={(e) => setEditDraftInstructions(e.target.value)}
                                    aria-label="Draft special instructions"
                                  />
                                ) : line.specialInstructions ? (
                                  <div style={{ fontSize: 12, color: 'var(--warning)' }}>
                                    Note: {line.specialInstructions}
                                  </div>
                                ) : null}
                              </td>
                              <td>
                                {isEditing ? (
                                  <input
                                    className="input"
                                    type="number"
                                    min="1"
                                    max="999"
                                    style={{ maxWidth: 80 }}
                                    value={editDraftQty}
                                    onChange={(e) => setEditDraftQty(e.target.value)}
                                    aria-label="Draft quantity"
                                  />
                                ) : (
                                  line.quantity
                                )}
                              </td>
                              <td className="mono">
                                {formatMoney(
                                  (line.unitPriceMinor + line.modifiersTotalMinor) * line.quantity,
                                  line.currency,
                                )}
                              </td>
                              <td>
                                {isEditing ? (
                                  <div className="toolbar">
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => handleSaveDraftItemEdit(line.key)}
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => setEditingDraftKey(null)}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <div className="toolbar">
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => {
                                        setEditingDraftKey(line.key);
                                        setEditDraftQty(String(line.quantity));
                                        setEditDraftInstructions(line.specialInstructions);
                                      }}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-danger btn-sm"
                                      onClick={() => {
                                        if (editingDraftKey === line.key) {
                                          setEditingDraftKey(null);
                                        }
                                        setDraftItems((prev) =>
                                          prev.filter((d) => d.key !== line.key),
                                        );
                                      }}
                                    >
                                      Remove
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="card-body">
                    <div className="totals-row">
                      <span>Subtotal</span>
                      <span>{formatMoney(draftTotals.subtotalMinor, draftTotals.currency)}</span>
                    </div>
                    <div className="totals-row">
                      <span>Tax</span>
                      <span>{formatMoney(draftTotals.taxMinor, draftTotals.currency)}</span>
                    </div>
                    <div className="totals-row grand-total">
                      <span>Total</span>
                      <span>{formatMoney(draftTotals.totalMinor, draftTotals.currency)}</span>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="toolbar">
                <label
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
                >
                  <input
                    type="checkbox"
                    checked={placeImmediately}
                    onChange={(e) => setPlaceImmediately(e.target.checked)}
                  />
                  Place immediately
                </label>
                {placeImmediately && draftItems.length > 0 ? (
                  <label
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
                  >
                    <input
                      type="checkbox"
                      checked={generateKot}
                      onChange={(e) => setGenerateKot(e.target.checked)}
                    />
                    Generate KOT immediately
                  </label>
                ) : null}
              </div>

              <div>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Submitting…' : 'Create Order'}
                </button>
              </div>
            </form>
          </div>
        </section>
      ) : null}

      {selectedOutletId ? (
        <>
          <div className="table-status-strip">
            {ORDER_STATUSES.map((st) => (
              <span key={st} className="status-pill">
                <span style={{ textTransform: 'capitalize' }}>{st}:</span>
                <strong>{statusCounts[st]}</strong>
              </span>
            ))}
          </div>

          <section className="card">
            <div className="card-header">
              <div className="toolbar" style={{ flex: 1 }}>
                <select
                  className="select"
                  style={{ maxWidth: 160 }}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">All statuses</option>
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  style={{ maxWidth: 160 }}
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <option value="">All types</option>
                  <option value="dine_in">Dine-in</option>
                  <option value="takeaway">Takeaway</option>
                  <option value="delivery">Delivery</option>
                </select>
                <label
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
                >
                  <input
                    type="checkbox"
                    checked={autoRefresh}
                    onChange={(e) => setAutoRefresh(e.target.checked)}
                  />
                  Live refresh (10s)
                </label>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void loadOrders()}
              >
                Refresh
              </button>
            </div>

            {loading && orders.length === 0 ? (
              <LoadingState message="Loading orders…" />
            ) : orders.length === 0 ? (
              <EmptyState
                title="No orders found"
                description="Create a new order or adjust your status/type filters."
              />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Order #</th>
                      <th>Type</th>
                      <th>Table</th>
                      <th>Total</th>
                      <th>Status</th>
                      <th>Created</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => (
                      <tr key={order.id}>
                        <td className="mono" style={{ fontWeight: 600 }}>
                          {order.orderNumber}
                        </td>
                        <td style={{ textTransform: 'capitalize' }}>
                          {order.orderType.replace('_', ' ')}
                        </td>
                        <td>
                          {order.tableId
                            ? (tableLabelMap.get(order.tableId) ?? order.tableId.slice(0, 8))
                            : '—'}
                        </td>
                        <td className="mono">{formatMoney(order.totalMinor, order.currency)}</td>
                        <td>
                          <StatusBadge status={order.status} />
                        </td>
                        <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {new Date(order.createdAt).toLocaleString()}
                        </td>
                        <td>
                          <Link
                            href={`/orders/${order.id}?outletId=${selectedOutletId}`}
                            className="btn btn-secondary btn-sm"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}

export default function OrdersPage() {
  return (
    <AppShell>
      <OrdersContent />
    </AppShell>
  );
}
