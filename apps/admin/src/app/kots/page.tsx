'use client';

import { updateKotItemStatusSchema } from '@pos/validation';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import type { KotItemStatus, KotSummary, OutletSummary } from '../../lib/types';

const KOT_STATUSES: KotItemStatus[] = ['pending', 'preparing', 'ready', 'served', 'cancelled'];

function KotsContent() {
  const { accessToken, organizationId } = useAuth();
  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const [kots, setKots] = useState<KotSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [updatingItemIds, setUpdatingItemIds] = useState<Set<string>>(() => new Set());
  const inFlightItemIdsRef = useRef<Set<string>>(new Set());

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

  const loadKots = useCallback(async () => {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setLoading(true);
    setError(null);
    try {
      const list = await adminApi.listOutletKots(
        accessToken,
        organizationId,
        selectedOutletId,
        statusFilter || undefined,
      );
      setKots(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load kitchen tickets.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, organizationId, selectedOutletId, statusFilter]);

  useEffect(() => {
    void loadOutlets();
  }, [loadOutlets]);

  useEffect(() => {
    void loadKots();
  }, [loadKots]);

  useEffect(() => {
    if (!autoRefresh || !selectedOutletId) return;
    const timer = window.setInterval(() => {
      void loadKots();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, loadKots, selectedOutletId]);

  async function handleStatusUpdate(kot: KotSummary, kotItemId: string, status: KotItemStatus) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    if (inFlightItemIdsRef.current.has(kotItemId)) return;
    const parsed = updateKotItemStatusSchema.safeParse({ status });
    if (!parsed.success) return;

    inFlightItemIdsRef.current.add(kotItemId);
    setUpdatingItemIds((prev) => new Set(prev).add(kotItemId));
    setError(null);
    setSuccess(null);
    try {
      await adminApi.updateKotItemStatus(
        accessToken,
        organizationId,
        selectedOutletId,
        kot.orderId,
        kot.id,
        kotItemId,
        parsed.data,
      );
      setSuccess(`KOT #${kot.ticketNumber} item updated to ${status}.`);
      await loadKots();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update kitchen ticket item.');
    } finally {
      inFlightItemIdsRef.current.delete(kotItemId);
      setUpdatingItemIds((prev) => {
        const next = new Set(prev);
        next.delete(kotItemId);
        return next;
      });
    }
  }

  return (
    <>
      <PageHeader
        title="Kitchen Tickets (KOT)"
        subtitle="Track outlet kitchen order tickets and update preparation status per item."
        action={
          <div className="toolbar">
            {outlets.length > 0 ? (
              <select
                className="select"
                style={{ minWidth: 200 }}
                value={selectedOutletId}
                onChange={(e) => setSelectedOutletId(e.target.value)}
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.code})
                  </option>
                ))}
              </select>
            ) : null}
            <select
              className="select"
              style={{ maxWidth: 150 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              {KOT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void loadKots()}
            >
              Refresh
            </button>
          </div>
        }
      />

      {!organizationId ? (
        <div className="card">
          <EmptyState
            title="No organization selected"
            description="Select an organization on the Overview page to view kitchen tickets."
          />
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} onRetry={() => void loadKots()} /> : null}
      {success ? (
        <div className="banner banner-success" role="status">
          <span>{success}</span>
        </div>
      ) : null}

      {selectedOutletId ? (
        <div style={{ marginBottom: 14 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            Live refresh (10s)
          </label>
        </div>
      ) : null}

      {loading && kots.length === 0 ? (
        <LoadingState message="Loading kitchen tickets…" />
      ) : kots.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No kitchen tickets found"
            description="Tickets generated from placed orders will appear here."
          />
        </div>
      ) : (
        <div className="kot-grid">
          {kots.map((kot) => (
            <article key={kot.id} className={`kot-card status-${kot.status}`}>
              <div className="card-header">
                <div>
                  <div style={{ fontWeight: 700 }}>
                    KOT #{kot.ticketNumber}
                    {kot.label ? ` · ${kot.label}` : ''}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    <Link
                      href={`/orders/${kot.orderId}?outletId=${selectedOutletId}`}
                      style={{ textDecoration: 'underline' }}
                    >
                      View Order
                    </Link>{' '}
                    · {new Date(kot.createdAt).toLocaleTimeString()}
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
                      disabled={updatingItemIds.has(ki.id)}
                      onChange={(e) =>
                        void handleStatusUpdate(kot, ki.id, e.target.value as KotItemStatus)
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
    </>
  );
}

export default function KotsPage() {
  return (
    <AppShell>
      <KotsContent />
    </AppShell>
  );
}
