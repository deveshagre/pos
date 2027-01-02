'use client';

import {
  createDiningTableSchema,
  createFloorSchema,
  updateDiningTableSchema,
  updateDiningTableStatusSchema,
  updateFloorSchema,
} from '@pos/validation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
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
import { moveItem } from '../../lib/format';
import type {
  DiningTableStatus,
  DiningTableSummary,
  FloorSummary,
  OutletSummary,
} from '../../lib/types';

const TABLE_STATUSES: DiningTableStatus[] = ['available', 'occupied', 'reserved', 'blocked'];

function TablesContent() {
  const { accessToken, organizationId } = useAuth();
  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const [floors, setFloors] = useState<FloorSummary[]>([]);
  const [selectedFloorId, setSelectedFloorId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [loadingOutlets, setLoadingOutlets] = useState(false);
  const [loadingFloors, setLoadingFloors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create floor state
  const [newFloorName, setNewFloorName] = useState('');
  const [newFloorSlug, setNewFloorSlug] = useState('');
  const [newFloorDesc, setNewFloorDesc] = useState('');
  const [creatingFloor, setCreatingFloor] = useState(false);

  // Edit floor state
  const [editingFloorId, setEditingFloorId] = useState<string | null>(null);
  const [editFloorName, setEditFloorName] = useState('');
  const [editFloorDesc, setEditFloorDesc] = useState('');

  // Create table state
  const [newTableOpen, setNewTableOpen] = useState(false);
  const [newTableNumber, setNewTableNumber] = useState('');
  const [newTableName, setNewTableName] = useState('');
  const [newTableCapacity, setNewTableCapacity] = useState('4');
  const [newTableStatus, setNewTableStatus] = useState<DiningTableStatus>('available');
  const [newTableDesc, setNewTableDesc] = useState('');
  const [newTableQr, setNewTableQr] = useState('');
  const [creatingTable, setCreatingTable] = useState(false);

  // Edit table state
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [editTableFloorId, setEditTableFloorId] = useState('');
  const [editTableNumber, setEditTableNumber] = useState('');
  const [editTableName, setEditTableName] = useState('');
  const [editTableCapacity, setEditTableCapacity] = useState('4');
  const [editTableDesc, setEditTableDesc] = useState('');
  const [editTableQr, setEditTableQr] = useState('');

  // Drag & drop state
  const [dragFloorIdx, setDragFloorIdx] = useState<number | null>(null);
  const [overFloorIdx, setOverFloorIdx] = useState<number | null>(null);
  const [dragTableIdx, setDragTableIdx] = useState<number | null>(null);
  const [overTableIdx, setOverTableIdx] = useState<number | null>(null);

  const loadOutlets = useCallback(async () => {
    if (!accessToken || !organizationId) return;
    setLoadingOutlets(true);
    setError(null);
    try {
      const list = await adminApi.listOutlets(accessToken, organizationId);
      setOutlets(list);
      setSelectedOutletId((prev) =>
        prev && list.some((o) => o.id === prev) ? prev : (list[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load outlets.');
    } finally {
      setLoadingOutlets(false);
    }
  }, [accessToken, organizationId]);

  const loadFloors = useCallback(async () => {
    if (!accessToken || !organizationId || !selectedOutletId) {
      setFloors([]);
      setSelectedFloorId('');
      return;
    }
    setLoadingFloors(true);
    setError(null);
    try {
      const list = await adminApi.listFloors(accessToken, organizationId, selectedOutletId, true);
      setFloors(list);
      setSelectedFloorId((prev) =>
        prev && list.some((f) => f.id === prev) ? prev : (list[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load floors.');
    } finally {
      setLoadingFloors(false);
    }
  }, [accessToken, organizationId, selectedOutletId]);

  useEffect(() => {
    void loadOutlets();
  }, [loadOutlets]);

  useEffect(() => {
    void loadFloors();
  }, [loadFloors]);

  const selectedFloor = useMemo(
    () => floors.find((f) => f.id === selectedFloorId) ?? null,
    [floors, selectedFloorId],
  );

  const floorTables = useMemo(() => selectedFloor?.tables ?? [], [selectedFloor]);

  const visibleTables = useMemo(
    () => (statusFilter ? floorTables.filter((t) => t.status === statusFilter) : floorTables),
    [floorTables, statusFilter],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<DiningTableStatus, number> = {
      available: 0,
      occupied: 0,
      reserved: 0,
      blocked: 0,
    };
    for (const table of floorTables) {
      counts[table.status] += 1;
    }
    return counts;
  }, [floorTables]);

  async function handleCreateFloor(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setError(null);
    setSuccess(null);

    const parsed = createFloorSchema.safeParse({
      name: newFloorName,
      slug: newFloorSlug,
      description: newFloorDesc || undefined,
      isActive: true,
      displayOrder: floors.length,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setCreatingFloor(true);
    try {
      const created = await adminApi.createFloor(
        accessToken,
        organizationId,
        selectedOutletId,
        parsed.data,
      );
      setNewFloorName('');
      setNewFloorSlug('');
      setNewFloorDesc('');
      setSuccess(`Floor "${created.name}" created.`);
      await loadFloors();
      setSelectedFloorId(created.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create floor.');
    } finally {
      setCreatingFloor(false);
    }
  }

  async function handleUpdateFloor(
    floorId: string,
    payload: { name?: string; description?: string | null; isActive?: boolean },
  ) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setError(null);
    setSuccess(null);

    const parsed = updateFloorSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    try {
      await adminApi.updateFloor(
        accessToken,
        organizationId,
        selectedOutletId,
        floorId,
        parsed.data,
      );
      setEditingFloorId(null);
      setSuccess('Floor updated.');
      await loadFloors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update floor.');
    }
  }

  async function handleDeleteFloor(floorId: string, name: string) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    if (!window.confirm(`Delete floor "${name}"?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.deleteFloor(accessToken, organizationId, selectedOutletId, floorId);
      setSuccess(`Floor "${name}" deleted.`);
      await loadFloors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete floor.');
    }
  }

  async function persistFloorOrder(nextFloors: FloorSummary[]) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setFloors(nextFloors);
    setError(null);
    setSuccess(null);
    try {
      await adminApi.reorderFloors(accessToken, organizationId, selectedOutletId, {
        items: nextFloors.map((f, idx) => ({ id: f.id, displayOrder: idx })),
      });
      setSuccess('Floor order updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reorder floors.');
      await loadFloors();
    }
  }

  async function handleCreateTable(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId || !selectedOutletId || !selectedFloorId) return;
    setError(null);
    setSuccess(null);

    const parsed = createDiningTableSchema.safeParse({
      floorId: selectedFloorId,
      tableNumber: newTableNumber,
      name: newTableName || undefined,
      capacity: Number.parseInt(newTableCapacity, 10),
      status: newTableStatus,
      description: newTableDesc || undefined,
      qrCodeIdentifier: newTableQr || undefined,
      displayOrder: floorTables.length,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setCreatingTable(true);
    try {
      const created = await adminApi.createTable(
        accessToken,
        organizationId,
        selectedOutletId,
        parsed.data,
      );
      setNewTableNumber('');
      setNewTableName('');
      setNewTableCapacity('4');
      setNewTableStatus('available');
      setNewTableDesc('');
      setNewTableQr('');
      setNewTableOpen(false);
      setSuccess(`Table "${created.tableNumber}" created.`);
      await loadFloors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create table.');
    } finally {
      setCreatingTable(false);
    }
  }

  async function handleUpdateTable(tableId: string) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setError(null);
    setSuccess(null);

    const parsed = updateDiningTableSchema.safeParse({
      floorId: editTableFloorId,
      tableNumber: editTableNumber,
      name: editTableName || null,
      capacity: Number.parseInt(editTableCapacity, 10),
      description: editTableDesc || null,
      qrCodeIdentifier: editTableQr || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    try {
      await adminApi.updateTable(
        accessToken,
        organizationId,
        selectedOutletId,
        tableId,
        parsed.data,
      );
      setEditingTableId(null);
      setSuccess('Table updated.');
      await loadFloors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update table.');
    }
  }

  async function handleStatusChange(tableId: string, status: DiningTableStatus) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setError(null);
    setSuccess(null);

    const parsed = updateDiningTableStatusSchema.safeParse({ status });
    if (!parsed.success) return;

    try {
      await adminApi.updateTableStatus(
        accessToken,
        organizationId,
        selectedOutletId,
        tableId,
        parsed.data,
      );
      setSuccess(`Table status set to ${status}.`);
      await loadFloors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update table status.');
    }
  }

  async function handleDeleteTable(table: DiningTableSummary) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    if (!window.confirm(`Delete table "${table.tableNumber}"?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.deleteTable(accessToken, organizationId, selectedOutletId, table.id);
      setSuccess(`Table "${table.tableNumber}" deleted.`);
      await loadFloors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete table.');
    }
  }

  async function persistTableOrder(nextTables: DiningTableSummary[]) {
    if (!accessToken || !organizationId || !selectedOutletId || !selectedFloorId) return;
    setFloors((prev) =>
      prev.map((f) => (f.id === selectedFloorId ? { ...f, tables: nextTables } : f)),
    );
    setError(null);
    setSuccess(null);
    try {
      await adminApi.reorderTables(accessToken, organizationId, selectedOutletId, {
        items: nextTables.map((t, idx) => ({ id: t.id, displayOrder: idx })),
      });
      setSuccess('Table display order updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reorder tables.');
      await loadFloors();
    }
  }

  return (
    <>
      <PageHeader
        title="Tables & Floors"
        subtitle="Organize dining sections, arrange table layouts, manage seating capacity, and track availability."
        action={
          outlets.length > 0 ? (
            <select
              className="select"
              style={{ minWidth: 220 }}
              value={selectedOutletId}
              onChange={(e) => setSelectedOutletId(e.target.value)}
              aria-label="Select outlet"
            >
              {outlets.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name} ({outlet.code})
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      {!organizationId ? (
        <div className="card">
          <EmptyState
            title="No organization selected"
            description="Select an organization on the Overview page to manage tables and floors."
          />
        </div>
      ) : null}

      {error ? (
        <ErrorBanner
          message={error}
          onRetry={() => {
            void loadOutlets();
            void loadFloors();
          }}
        />
      ) : null}
      {success ? (
        <div className="banner banner-success" role="status">
          <span>{success}</span>
        </div>
      ) : null}

      {organizationId && loadingOutlets ? <LoadingState message="Loading outlets…" /> : null}

      {organizationId && !loadingOutlets && outlets.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No outlets found"
            description="Create an outlet in Organization & Outlets before adding floors or tables."
          />
        </div>
      ) : null}

      {organizationId && selectedOutletId ? (
        <div className="menu-layout">
          {/* Left column: Floors list (DnD) + Create Floor */}
          <div style={{ display: 'grid', gap: 16 }}>
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Floors & Sections ({floors.length})</h2>
              </div>
              <div className="card-body">
                {loadingFloors ? (
                  <p className="state-text">Loading floors…</p>
                ) : floors.length === 0 ? (
                  <EmptyState
                    title="No floors yet"
                    description="Create a floor or dining section below (e.g. Main Dining, Patio)."
                  />
                ) : (
                  <div className="drag-list">
                    {floors.map((floor, idx) => (
                      <div
                        key={floor.id}
                        className={`drag-row ${selectedFloorId === floor.id ? 'selected' : ''} ${
                          overFloorIdx === idx ? 'drag-over' : ''
                        }`}
                        draggable
                        onDragStart={() => setDragFloorIdx(idx)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setOverFloorIdx(idx);
                        }}
                        onDragLeave={() => setOverFloorIdx(null)}
                        onDrop={() => {
                          setOverFloorIdx(null);
                          if (dragFloorIdx !== null && dragFloorIdx !== idx) {
                            void persistFloorOrder(moveItem(floors, dragFloorIdx, idx));
                          }
                          setDragFloorIdx(null);
                        }}
                        onClick={() => setSelectedFloorId(floor.id)}
                        style={{ cursor: 'pointer' }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <span className="drag-handle" title="Drag to reorder floor">
                            ⋮⋮
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600 }}>{floor.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {floor.tables?.length ?? 0} tables ·{' '}
                              <span className="mono">{floor.slug}</span>
                            </div>
                          </div>
                        </div>
                        <StatusBadge status={floor.isActive ? 'active' : 'inactive'} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Create Floor</h2>
              </div>
              <div className="card-body">
                <form onSubmit={handleCreateFloor} style={{ display: 'grid', gap: 12 }}>
                  <div className="field">
                    <label className="label" htmlFor="floor-name">
                      Name
                    </label>
                    <input
                      id="floor-name"
                      className="input"
                      placeholder="Main Dining"
                      value={newFloorName}
                      onChange={(e) => setNewFloorName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="floor-slug">
                      Slug
                    </label>
                    <input
                      id="floor-slug"
                      className="input mono"
                      placeholder="main-dining"
                      value={newFloorSlug}
                      onChange={(e) => setNewFloorSlug(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="floor-desc">
                      Description (optional)
                    </label>
                    <input
                      id="floor-desc"
                      className="input"
                      placeholder="Indoor seating near bar"
                      value={newFloorDesc}
                      onChange={(e) => setNewFloorDesc(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={creatingFloor}>
                    {creatingFloor ? 'Creating…' : 'Create Floor'}
                  </button>
                </form>
              </div>
            </section>
          </div>

          {/* Right column: Selected Floor Visual Layout */}
          <div style={{ display: 'grid', gap: 16 }}>
            {!selectedFloor ? (
              <div className="card">
                <EmptyState
                  title="Select a floor"
                  description="Choose or create a floor to view and manage its dining tables."
                />
              </div>
            ) : (
              <>
                <section className="card">
                  <div className="card-header">
                    <div>
                      {editingFloorId === selectedFloor.id ? (
                        <div className="toolbar">
                          <input
                            className="input"
                            value={editFloorName}
                            onChange={(e) => setEditFloorName(e.target.value)}
                          />
                          <input
                            className="input"
                            value={editFloorDesc}
                            onChange={(e) => setEditFloorDesc(e.target.value)}
                            placeholder="Description"
                          />
                        </div>
                      ) : (
                        <>
                          <h2 className="card-title">{selectedFloor.name}</h2>
                          {selectedFloor.description ? (
                            <p className="state-text">{selectedFloor.description}</p>
                          ) : null}
                        </>
                      )}
                    </div>

                    <div className="toolbar">
                      {editingFloorId === selectedFloor.id ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              void handleUpdateFloor(selectedFloor.id, {
                                name: editFloorName,
                                description: editFloorDesc || null,
                              })
                            }
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setEditingFloorId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => setNewTableOpen((open) => !open)}
                          >
                            {newTableOpen ? 'Close Form' : 'Add Table'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              void handleUpdateFloor(selectedFloor.id, {
                                isActive: !selectedFloor.isActive,
                              })
                            }
                          >
                            {selectedFloor.isActive ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setEditingFloorId(selectedFloor.id);
                              setEditFloorName(selectedFloor.name);
                              setEditFloorDesc(selectedFloor.description ?? '');
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() =>
                              void handleDeleteFloor(selectedFloor.id, selectedFloor.name)
                            }
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {newTableOpen ? (
                    <div className="card-body" style={{ borderBottom: '1px solid var(--border)' }}>
                      <form onSubmit={handleCreateTable} className="form-grid">
                        <div className="field">
                          <label className="label" htmlFor="tbl-num">
                            Table Number
                          </label>
                          <input
                            id="tbl-num"
                            className="input mono"
                            placeholder="T1"
                            value={newTableNumber}
                            onChange={(e) => setNewTableNumber(e.target.value)}
                            required
                          />
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="tbl-name">
                            Display Name (optional)
                          </label>
                          <input
                            id="tbl-name"
                            className="input"
                            placeholder="Window Booth"
                            value={newTableName}
                            onChange={(e) => setNewTableName(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="tbl-cap">
                            Capacity (seats)
                          </label>
                          <input
                            id="tbl-cap"
                            className="input"
                            type="number"
                            min="1"
                            max="100"
                            value={newTableCapacity}
                            onChange={(e) => setNewTableCapacity(e.target.value)}
                            required
                          />
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="tbl-status">
                            Initial Status
                          </label>
                          <select
                            id="tbl-status"
                            className="select"
                            value={newTableStatus}
                            onChange={(e) => setNewTableStatus(e.target.value as DiningTableStatus)}
                          >
                            {TABLE_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="tbl-qr">
                            QR Code Identifier (optional)
                          </label>
                          <input
                            id="tbl-qr"
                            className="input mono"
                            placeholder="tbl-main-t1"
                            value={newTableQr}
                            onChange={(e) => setNewTableQr(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="tbl-desc">
                            Description (optional)
                          </label>
                          <input
                            id="tbl-desc"
                            className="input"
                            placeholder="Near garden entrance"
                            value={newTableDesc}
                            onChange={(e) => setNewTableDesc(e.target.value)}
                          />
                        </div>
                        <div className="field-full">
                          <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={creatingTable}
                          >
                            {creatingTable ? 'Creating…' : 'Create Table'}
                          </button>
                        </div>
                      </form>
                    </div>
                  ) : null}

                  <div className="card-body">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        flexWrap: 'wrap',
                        marginBottom: 14,
                      }}
                    >
                      <div className="table-status-strip" style={{ marginBottom: 0 }}>
                        {TABLE_STATUSES.map((status) => (
                          <span key={status} className="status-pill">
                            <span className={`status-dot dot-${status}`} />
                            <span style={{ textTransform: 'capitalize' }}>{status}:</span>
                            <strong>{statusCounts[status]}</strong>
                          </span>
                        ))}
                      </div>

                      <select
                        className="select"
                        style={{ maxWidth: 160 }}
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        aria-label="Filter tables by status"
                      >
                        <option value="">All statuses</option>
                        {TABLE_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    {visibleTables.length === 0 ? (
                      <EmptyState
                        title="No tables on this floor"
                        description="Click 'Add Table' above to place tables on this section."
                      />
                    ) : (
                      <div className="floor-grid">
                        {visibleTables.map((table) => {
                          const realIdx = floorTables.findIndex((t) => t.id === table.id);
                          const isEditing = editingTableId === table.id;
                          return (
                            <article
                              key={table.id}
                              className={`table-card status-${table.status} ${
                                overTableIdx === realIdx ? 'drag-over' : ''
                              }`}
                              draggable={!statusFilter && !isEditing}
                              onDragStart={() => setDragTableIdx(realIdx)}
                              onDragOver={(e) => {
                                if (!statusFilter && dragTableIdx !== null) {
                                  e.preventDefault();
                                  setOverTableIdx(realIdx);
                                }
                              }}
                              onDragLeave={() => setOverTableIdx(null)}
                              onDrop={() => {
                                setOverTableIdx(null);
                                if (
                                  !statusFilter &&
                                  dragTableIdx !== null &&
                                  dragTableIdx !== realIdx
                                ) {
                                  void persistTableOrder(
                                    moveItem(floorTables, dragTableIdx, realIdx),
                                  );
                                }
                                setDragTableIdx(null);
                              }}
                            >
                              {isEditing ? (
                                <div style={{ display: 'grid', gap: 8 }}>
                                  <input
                                    className="input mono"
                                    value={editTableNumber}
                                    onChange={(e) => setEditTableNumber(e.target.value)}
                                    placeholder="Table number"
                                  />
                                  <input
                                    className="input"
                                    value={editTableName}
                                    onChange={(e) => setEditTableName(e.target.value)}
                                    placeholder="Name"
                                  />
                                  <input
                                    className="input"
                                    type="number"
                                    min="1"
                                    max="100"
                                    value={editTableCapacity}
                                    onChange={(e) => setEditTableCapacity(e.target.value)}
                                  />
                                  <select
                                    className="select"
                                    value={editTableFloorId}
                                    onChange={(e) => setEditTableFloorId(e.target.value)}
                                  >
                                    {floors.map((f) => (
                                      <option key={f.id} value={f.id}>
                                        Floor: {f.name}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    className="input mono"
                                    value={editTableQr}
                                    onChange={(e) => setEditTableQr(e.target.value)}
                                    placeholder="QR identifier"
                                  />
                                  <input
                                    className="input"
                                    value={editTableDesc}
                                    onChange={(e) => setEditTableDesc(e.target.value)}
                                    placeholder="Description"
                                  />
                                  <div className="toolbar">
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => void handleUpdateTable(table.id)}
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => setEditingTableId(null)}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'flex-start',
                                      gap: 8,
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                      {!statusFilter ? (
                                        <span className="drag-handle" title="Drag to reorder table">
                                          ⋮⋮
                                        </span>
                                      ) : null}
                                      <div>
                                        <div className="table-number">{table.tableNumber}</div>
                                        {table.name ? (
                                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                            {table.name}
                                          </div>
                                        ) : null}
                                      </div>
                                    </div>
                                    <StatusBadge status={table.status} />
                                  </div>

                                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                                    Capacity: <strong>{table.capacity}</strong> seats
                                  </div>

                                  {table.description ? (
                                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                      {table.description}
                                    </div>
                                  ) : null}

                                  {table.qrCodeIdentifier ? (
                                    <div>
                                      <span className="chip" title="QR Code Identifier">
                                        QR: {table.qrCodeIdentifier}
                                      </span>
                                    </div>
                                  ) : null}

                                  <select
                                    className="select"
                                    value={table.status}
                                    aria-label={`Status for table ${table.tableNumber}`}
                                    onChange={(e) =>
                                      void handleStatusChange(
                                        table.id,
                                        e.target.value as DiningTableStatus,
                                      )
                                    }
                                  >
                                    {TABLE_STATUSES.map((s) => (
                                      <option key={s} value={s}>
                                        {s}
                                      </option>
                                    ))}
                                  </select>

                                  <div className="toolbar">
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => {
                                        setEditingTableId(table.id);
                                        setEditTableFloorId(table.floorId);
                                        setEditTableNumber(table.tableNumber);
                                        setEditTableName(table.name ?? '');
                                        setEditTableCapacity(String(table.capacity));
                                        setEditTableDesc(table.description ?? '');
                                        setEditTableQr(table.qrCodeIdentifier ?? '');
                                      }}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-danger btn-sm"
                                      onClick={() => void handleDeleteTable(table)}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function TablesPage() {
  return (
    <AppShell>
      <TablesContent />
    </AppShell>
  );
}
