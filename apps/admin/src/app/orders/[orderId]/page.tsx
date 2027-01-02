'use client';

import {
  generateKotSchema,
  orderItemInputSchema,
  updateKotItemStatusSchema,
  updateOrderItemSchema,
  updateOrderStatusSchema,
} from '@pos/validation';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AppShell } from '../../../components/AppShell';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../../../components/StateViews';
import { adminApi, ApiError } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatMoney } from '../../../lib/format';
import type {
  KotItemStatus,
  MenuItemDetail,
  MenuItemSummary,
  OrderDetail,
  OrderStatus,
} from '../../../lib/types';

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  draft: ['placed', 'cancelled'],
  placed: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'cancelled'],
  served: ['completed'],
  completed: [],
  cancelled: [],
};

const KOT_STATUSES: KotItemStatus[] = ['pending', 'preparing', 'ready', 'served', 'cancelled'];

function formatEventPayload(payload: Record<string, unknown> | null): string | null {
  if (!payload) return null;
  const parts: string[] = [];

  if (typeof payload.fromStatus === 'string' && typeof payload.toStatus === 'string') {
    parts.push(`${payload.fromStatus} → ${payload.toStatus}`);
  } else if (typeof payload.status === 'string') {
    parts.push(`Status: ${payload.status}`);
  }

  if (typeof payload.ticketNumber === 'number' || typeof payload.ticketNumber === 'string') {
    parts.push(`KOT #${String(payload.ticketNumber)}`);
  }
  if (typeof payload.label === 'string' && payload.label.trim()) {
    parts.push(`Label: ${payload.label}`);
  }
  if (typeof payload.itemName === 'string' && payload.itemName.trim()) {
    parts.push(`Item: ${payload.itemName}`);
  }
  if (typeof payload.quantity === 'number') {
    parts.push(`Qty: ${payload.quantity}`);
  }
  if (typeof payload.cancelledReason === 'string' && payload.cancelledReason.trim()) {
    parts.push(`Reason: ${payload.cancelledReason}`);
  } else if (typeof payload.reason === 'string' && payload.reason.trim()) {
    parts.push(`Reason: ${payload.reason}`);
  }

  const handledKeys = new Set([
    'fromStatus',
    'toStatus',
    'status',
    'ticketNumber',
    'label',
    'itemName',
    'quantity',
    'cancelledReason',
    'reason',
  ]);
  for (const [key, value] of Object.entries(payload)) {
    if (handledKeys.has(key) || value === null || value === undefined) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      parts.push(`${key}: ${String(value)}`);
    } else if (Array.isArray(value)) {
      parts.push(`${key}: ${value.length} item(s)`);
    }
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}

function OrderDetailContent() {
  const { accessToken, organizationId } = useAuth();
  const params = useParams<{ orderId: string }>();
  const searchParams = useSearchParams();
  const outletId = searchParams.get('outletId') ?? '';
  const orderId = params.orderId;

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItemSummary[]>([]);
  const [selectedMenuItemId, setSelectedMenuItemId] = useState('');
  const [selectedItemDetail, setSelectedItemDetail] = useState<MenuItemDetail | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [selectedModifierIds, setSelectedModifierIds] = useState<string[]>([]);
  const [addQty, setAddQty] = useState('1');
  const [addNotes, setAddNotes] = useState('');

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('1');
  const [editNotes, setEditNotes] = useState('');

  const [splitSelectedIds, setSplitSelectedIds] = useState<string[]>([]);
  const [kotLabel, setKotLabel] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const kotIdempotencyRef = useRef<{ signature: string; key: string } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (!accessToken || !organizationId || !outletId || !orderId) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, items] = await Promise.all([
        adminApi.getOrderDetail(accessToken, organizationId, outletId, orderId),
        adminApi.listMenuItems(accessToken, organizationId, { isEnabled: true, outletId }),
      ]);
      setOrder(detail);
      setMenuItems(items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load order details.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, organizationId, orderId, outletId]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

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
      .then((d) => {
        if (cancelled) return;
        setSelectedItemDetail(d);
        setSelectedVariantId(d.variants.find((v) => v.isDefault)?.id ?? '');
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

  const unsentItems = useMemo(
    () => (order ? order.items.filter((i) => !i.isSentToKitchen) : []),
    [order],
  );

  const isClosed = order?.status === 'completed' || order?.status === 'cancelled';

  async function handleStatusTransition(nextStatus: OrderStatus) {
    if (!accessToken || !organizationId || !outletId || !order || busyAction) return;
    let cancelledReason: string | undefined;
    if (nextStatus === 'cancelled') {
      const reason = window.prompt('Reason for cancellation (optional):');
      if (reason === null) return;
      cancelledReason = reason.trim() || undefined;
    }

    const parsed = updateOrderStatusSchema.safeParse({
      status: nextStatus,
      cancelledReason,
      expectedVersion: order.version,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setBusyAction(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await adminApi.updateOrderStatus(
        accessToken,
        organizationId,
        outletId,
        order.id,
        parsed.data,
      );
      setOrder(updated);
      setSuccess(`Order moved to ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update order status.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleAddItem(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId || !outletId || !order || !selectedItemDetail || busyAction)
      return;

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

    const parsed = orderItemInputSchema.safeParse({
      menuItemId: selectedItemDetail.id,
      variantId: selectedVariantId || undefined,
      modifierIds: selectedModifierIds.length > 0 ? selectedModifierIds : undefined,
      quantity: Number.parseInt(addQty || '1', 10),
      specialInstructions: addNotes.trim() || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setBusyAction(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await adminApi.addOrderItem(
        accessToken,
        organizationId,
        outletId,
        order.id,
        parsed.data,
      );
      setOrder(updated);
      setSelectedMenuItemId('');
      setSelectedItemDetail(null);
      setAddQty('1');
      setAddNotes('');
      setSuccess('Item added to order.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add item.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveItemEdit(itemId: string) {
    if (!accessToken || !organizationId || !outletId || !order || busyAction) return;
    const parsed = updateOrderItemSchema.safeParse({
      quantity: Number.parseInt(editQty || '1', 10),
      specialInstructions: editNotes.trim() || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setBusyAction(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await adminApi.updateOrderItem(
        accessToken,
        organizationId,
        outletId,
        order.id,
        itemId,
        parsed.data,
      );
      setOrder(updated);
      setEditingItemId(null);
      setSuccess('Order item updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update order item.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRemoveItem(itemId: string) {
    if (!accessToken || !organizationId || !outletId || !order || busyAction) return;
    setBusyAction(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await adminApi.removeOrderItem(
        accessToken,
        organizationId,
        outletId,
        order.id,
        itemId,
      );
      setOrder(updated);
      setSuccess('Item removed from order.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove item.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleGenerateKot(subset?: string[]) {
    if (!accessToken || !organizationId || !outletId || !order || busyAction) return;
    const normalizedIds = subset && subset.length > 0 ? [...subset].sort() : undefined;
    const normalizedLabel = kotLabel.trim() || undefined;
    const signature = `${normalizedIds ? normalizedIds.join(',') : 'ALL'}|${normalizedLabel ?? ''}`;
    if (!kotIdempotencyRef.current || kotIdempotencyRef.current.signature !== signature) {
      kotIdempotencyRef.current = { signature, key: crypto.randomUUID() };
    }

    const parsed = generateKotSchema.safeParse({
      orderItemIds: normalizedIds,
      label: normalizedLabel,
      idempotencyKey: kotIdempotencyRef.current.key,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setBusyAction(true);
    setError(null);
    setSuccess(null);
    try {
      const kot = await adminApi.generateKot(
        accessToken,
        organizationId,
        outletId,
        order.id,
        parsed.data,
      );
      kotIdempotencyRef.current = null;
      setSplitSelectedIds([]);
      setKotLabel('');
      setSuccess(`Generated KOT #${kot.ticketNumber}${kot.label ? ` (${kot.label})` : ''}.`);
      await loadOrder();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate KOT.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleKotItemStatus(kotId: string, kotItemId: string, status: KotItemStatus) {
    if (!accessToken || !organizationId || !outletId || !order || busyAction) return;
    const parsed = updateKotItemStatusSchema.safeParse({ status });
    if (!parsed.success) return;

    setBusyAction(true);
    setError(null);
    setSuccess(null);
    try {
      await adminApi.updateKotItemStatus(
        accessToken,
        organizationId,
        outletId,
        order.id,
        kotId,
        kotItemId,
        parsed.data,
      );
      setSuccess(`Kitchen item marked ${status}.`);
      await loadOrder();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update KOT item status.');
    } finally {
      setBusyAction(false);
    }
  }

  if (!outletId) {
    return (
      <div className="card">
        <EmptyState
          title="Missing outlet context"
          description="Open this order from the Orders page to include its outlet ID."
          action={
            <Link href="/orders" className="btn btn-primary btn-sm">
              Back to Orders
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={order ? `Order ${order.orderNumber}` : 'Order Detail'}
        subtitle={
          order
            ? `${order.orderType.replace('_', ' ')} · Version ${order.version}`
            : 'Loading order snapshots, tickets, and audit timeline.'
        }
        action={
          <div className="toolbar">
            <Link href="/orders" className="btn btn-secondary btn-sm">
              Back to Orders
            </Link>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void loadOrder()}
            >
              Refresh
            </button>
          </div>
        }
      />

      {error ? <ErrorBanner message={error} onRetry={() => void loadOrder()} /> : null}
      {success ? (
        <div className="banner banner-success" role="status">
          <span>{success}</span>
        </div>
      ) : null}

      {loading && !order ? <LoadingState message="Loading order details…" /> : null}

      {order ? (
        <div style={{ display: 'grid', gap: 20 }}>
          {/* Lifecycle & Summary */}
          <section className="card">
            <div className="card-header">
              <div className="toolbar">
                <StatusBadge status={order.status} />
                {order.tableId ? (
                  <span className="chip">Table: {order.tableId.slice(0, 8)}…</span>
                ) : null}
                {order.guestCount ? <span className="chip">{order.guestCount} guests</span> : null}
              </div>
              <div className="toolbar">
                {ALLOWED_TRANSITIONS[order.status].map((next) => (
                  <button
                    key={next}
                    type="button"
                    className={`btn btn-sm ${next === 'cancelled' ? 'btn-danger' : 'btn-primary'}`}
                    disabled={busyAction}
                    onClick={() => void handleStatusTransition(next)}
                  >
                    {next === 'cancelled' ? 'Cancel Order' : `Mark ${next}`}
                  </button>
                ))}
              </div>
            </div>
            <div className="card-body">
              <div className="two-col-grid">
                <div>
                  <div className="stat-label">Notes</div>
                  <div>{order.notes ?? '—'}</div>
                  {order.cancelledReason ? (
                    <div style={{ marginTop: 8, color: 'var(--danger)', fontSize: 13 }}>
                      Cancelled reason: {order.cancelledReason}
                    </div>
                  ) : null}
                </div>
                <div>
                  <div className="totals-row">
                    <span>Subtotal</span>
                    <span>{formatMoney(order.subtotalMinor, order.currency)}</span>
                  </div>
                  <div className="totals-row">
                    <span>Tax</span>
                    <span>{formatMoney(order.taxMinor, order.currency)}</span>
                  </div>
                  <div className="totals-row grand-total">
                    <span>Total</span>
                    <span>{formatMoney(order.totalMinor, order.currency)}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Items (immutable snapshots, locked once sent to kitchen) */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Order Items ({order.items.length})</h2>
              {unsentItems.length > 0 && !isClosed ? (
                <span className="badge badge-warning">{unsentItems.length} unsent</span>
              ) : null}
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Snapshot Item</th>
                    <th>Qty</th>
                    <th>Unit</th>
                    <th>Line Total</th>
                    <th>Kitchen</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No items added yet.
                      </td>
                    </tr>
                  ) : (
                    order.items.map((item) => {
                      const isEditing = editingItemId === item.id;
                      return (
                        <tr key={item.id}>
                          <td>
                            <div style={{ fontWeight: 550 }}>
                              {item.itemNameSnapshot}
                              {item.variantNameSnapshot ? ` (${item.variantNameSnapshot})` : ''}
                            </div>
                            {item.modifiers.length > 0 ? (
                              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                +{' '}
                                {item.modifiers
                                  .map(
                                    (m) =>
                                      `${m.modifierNameSnapshot} (${formatMoney(m.priceMinorSnapshot, order.currency)})`,
                                  )
                                  .join(', ')}
                              </div>
                            ) : null}
                            {isEditing ? (
                              <input
                                className="input"
                                style={{ marginTop: 6 }}
                                value={editNotes}
                                onChange={(e) => setEditNotes(e.target.value)}
                                placeholder="Special instructions"
                              />
                            ) : item.specialInstructions ? (
                              <div style={{ fontSize: 12, color: 'var(--warning)' }}>
                                Note: {item.specialInstructions}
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
                                value={editQty}
                                onChange={(e) => setEditQty(e.target.value)}
                              />
                            ) : (
                              item.quantity
                            )}
                          </td>
                          <td className="mono">
                            {formatMoney(
                              item.unitPriceMinor + item.modifiersTotalMinor,
                              order.currency,
                            )}
                          </td>
                          <td className="mono">
                            {formatMoney(item.lineTotalMinor, order.currency)}
                          </td>
                          <td>
                            {item.isSentToKitchen ? (
                              <span className="badge badge-success">Sent (Locked)</span>
                            ) : (
                              <span className="badge badge-warning">Unsent</span>
                            )}
                          </td>
                          <td>
                            {item.isSentToKitchen || isClosed ? (
                              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                Locked
                              </span>
                            ) : isEditing ? (
                              <div className="toolbar">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={busyAction}
                                  onClick={() => void handleSaveItemEdit(item.id)}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => setEditingItemId(null)}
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
                                    setEditingItemId(item.id);
                                    setEditQty(String(item.quantity));
                                    setEditNotes(item.specialInstructions ?? '');
                                  }}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={busyAction}
                                  onClick={() => void handleRemoveItem(item.id)}
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {!isClosed ? (
              <div className="card-body" style={{ borderTop: '1px solid var(--border)' }}>
                <form onSubmit={handleAddItem} style={{ display: 'grid', gap: 10 }}>
                  <div style={{ fontWeight: 600 }}>Add Item</div>
                  <div className="toolbar">
                    <select
                      className="select"
                      style={{ maxWidth: 280 }}
                      value={selectedMenuItemId}
                      onChange={(e) => setSelectedMenuItemId(e.target.value)}
                    >
                      <option value="">Select menu item…</option>
                      {menuItems
                        .filter((i) => i.effective?.isAvailable ?? i.isAvailable)
                        .filter((i) => !(i.effective?.isSoldOut ?? i.isSoldOut))
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} (
                            {formatMoney(
                              item.effective?.priceMinor ?? item.basePriceMinor,
                              item.currency,
                            )}
                            )
                          </option>
                        ))}
                    </select>
                    <input
                      className="input"
                      type="number"
                      min="1"
                      max="999"
                      style={{ maxWidth: 85 }}
                      value={addQty}
                      onChange={(e) => setAddQty(e.target.value)}
                    />
                    <input
                      className="input"
                      style={{ maxWidth: 240 }}
                      placeholder="Special instructions"
                      value={addNotes}
                      onChange={(e) => setAddNotes(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="btn btn-secondary btn-sm"
                      disabled={!selectedItemDetail || busyAction}
                    >
                      Add
                    </button>
                  </div>

                  {selectedItemDetail?.variants.length ? (
                    <select
                      className="select"
                      style={{ maxWidth: 240 }}
                      value={selectedVariantId}
                      onChange={(e) => setSelectedVariantId(e.target.value)}
                    >
                      <option value="">Standard variant</option>
                      {selectedItemDetail.variants
                        .filter((v) => v.isAvailable && !v.isSoldOut)
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({formatMoney(v.priceMinor, selectedItemDetail.currency)})
                          </option>
                        ))}
                    </select>
                  ) : null}

                  {selectedItemDetail?.modifierGroups.map((group) => {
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
                                />{' '}
                                {mod.name} (+
                                {formatMoney(mod.priceMinor, selectedItemDetail.currency)})
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </form>
              </div>
            ) : null}
          </section>

          {/* Generate / Split KOT */}
          {!isClosed && unsentItems.length > 0 ? (
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Send to Kitchen (Generate / Split KOT)</h2>
              </div>
              <div className="card-body" style={{ display: 'grid', gap: 12 }}>
                <div className="chip-list">
                  {unsentItems.map((item) => {
                    const checked = splitSelectedIds.includes(item.id);
                    return (
                      <label key={item.id} className="chip" style={{ cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSplitSelectedIds((prev) =>
                              checked ? prev.filter((id) => id !== item.id) : [...prev, item.id],
                            )
                          }
                        />{' '}
                        {item.quantity}× {item.itemNameSnapshot}
                      </label>
                    );
                  })}
                </div>
                <div className="toolbar">
                  <input
                    className="input"
                    style={{ maxWidth: 240 }}
                    placeholder="Ticket label (e.g. Bar, Grill)"
                    value={kotLabel}
                    onChange={(e) => setKotLabel(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyAction}
                    onClick={() => void handleGenerateKot(undefined)}
                  >
                    Send All Unsent ({unsentItems.length})
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busyAction || splitSelectedIds.length === 0}
                    onClick={() => void handleGenerateKot(splitSelectedIds)}
                  >
                    Split Selected ({splitSelectedIds.length})
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {/* KOTs */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Kitchen Order Tickets ({order.kots.length})</h2>
            </div>
            <div className="card-body">
              {order.kots.length === 0 ? (
                <EmptyState
                  title="No KOTs generated yet"
                  description="Send unsent order items to create the first kitchen ticket."
                />
              ) : (
                <div className="kot-grid">
                  {order.kots.map((kot) => (
                    <article key={kot.id} className={`kot-card status-${kot.status}`}>
                      <div className="card-header">
                        <div>
                          <div style={{ fontWeight: 700 }}>
                            KOT #{kot.ticketNumber}
                            {kot.label ? ` · ${kot.label}` : ''}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {new Date(kot.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <StatusBadge status={kot.status} />
                      </div>
                      <div className="card-body" style={{ display: 'grid', gap: 10 }}>
                        {kot.items.map((ki) => (
                          <div key={ki.id} className="drag-row">
                            <div>
                              <div style={{ fontWeight: 550 }}>
                                {ki.quantity}× {ki.itemNameSnapshot ?? 'Item'}
                                {ki.variantNameSnapshot ? ` (${ki.variantNameSnapshot})` : ''}
                              </div>
                              {ki.specialInstructions ? (
                                <div style={{ fontSize: 12, color: 'var(--warning)' }}>
                                  {ki.specialInstructions}
                                </div>
                              ) : null}
                            </div>
                            <select
                              className="select"
                              style={{ maxWidth: 130 }}
                              value={ki.status}
                              disabled={busyAction}
                              onChange={(e) =>
                                void handleKotItemStatus(
                                  kot.id,
                                  ki.id,
                                  e.target.value as KotItemStatus,
                                )
                              }
                            >
                              {KOT_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Immutable Event Timeline */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Event History ({order.events.length})</h2>
            </div>
            <div className="card-body">
              {order.events.length === 0 ? (
                <p className="state-text">No events recorded yet.</p>
              ) : (
                <div className="timeline">
                  {order.events.map((ev) => {
                    const details = formatEventPayload(ev.payload);
                    return (
                      <div key={ev.id} className="timeline-item">
                        <span className="timeline-dot" />
                        <div>
                          <div style={{ fontWeight: 600 }} className="mono">
                            {ev.eventType}
                          </div>
                          {details ? (
                            <div style={{ fontSize: 13, marginTop: 2 }}>{details}</div>
                          ) : null}
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {new Date(ev.createdAt).toLocaleString()}
                            {ev.actorEmployeeId
                              ? ` · Staff: ${ev.actorEmployeeId.slice(0, 8)}…`
                              : ''}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

export default function OrderDetailPage() {
  return (
    <AppShell>
      <Suspense fallback={<LoadingState message="Loading order…" />}>
        <OrderDetailContent />
      </Suspense>
    </AppShell>
  );
}
