'use client';

import { createModifierGroupSchema, createModifierSchema } from '@pos/validation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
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
import { formatMoney, parseMajorToMinor } from '../../../lib/format';
import type { ModifierGroupSummary } from '../../../lib/types';

function ModifiersContent() {
  const { accessToken, organizationId } = useAuth();
  const [groups, setGroups] = useState<ModifierGroupSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create group form
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [minSelect, setMinSelect] = useState('0');
  const [maxSelect, setMaxSelect] = useState('');
  const [isRequired, setIsRequired] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Inline create modifier per group
  const [modDrafts, setModDrafts] = useState<Record<string, { name: string; price: string }>>({});

  const loadGroups = useCallback(async () => {
    if (!accessToken || !organizationId) return;
    setLoading(true);
    setError(null);
    try {
      const list = await adminApi.listModifierGroups(accessToken, organizationId);
      setGroups(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load modifier groups.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, organizationId]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  async function handleCreateGroup(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const parsed = createModifierGroupSchema.safeParse({
      name: groupName,
      description: groupDesc || undefined,
      minSelect: Number.parseInt(minSelect || '0', 10),
      maxSelect: maxSelect.trim() === '' ? null : Number.parseInt(maxSelect, 10),
      isRequired,
      isActive: true,
      displayOrder: groups.length,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setCreatingGroup(true);
    try {
      await adminApi.createModifierGroup(accessToken, organizationId, parsed.data);
      setGroupName('');
      setGroupDesc('');
      setMinSelect('0');
      setMaxSelect('');
      setIsRequired(false);
      setSuccess('Modifier group created.');
      await loadGroups();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create modifier group.');
    } finally {
      setCreatingGroup(false);
    }
  }

  async function handleAddModifier(event: FormEvent, groupId: string, currentCount: number) {
    event.preventDefault();
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const draft = modDrafts[groupId] ?? { name: '', price: '0' };
    const priceMinor = parseMajorToMinor(draft.price || '0');
    if (priceMinor === null) {
      setError('Enter a valid non-negative add-on price.');
      return;
    }

    const parsed = createModifierSchema.safeParse({
      name: draft.name,
      priceMinor,
      displayOrder: currentCount,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    try {
      await adminApi.createModifier(accessToken, organizationId, groupId, parsed.data);
      setModDrafts((prev) => ({ ...prev, [groupId]: { name: '', price: '0' } }));
      setSuccess('Add-on created.');
      await loadGroups();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add modifier.');
    }
  }

  return (
    <>
      <PageHeader
        title="Modifiers & Add-ons"
        subtitle="Configure reusable customization groups, selection rules, and add-on pricing."
      />

      {!organizationId ? (
        <div className="card">
          <EmptyState
            title="No organization selected"
            description="Select an organization on the Overview page to manage modifiers."
          />
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} onRetry={() => void loadGroups()} /> : null}
      {success ? (
        <div className="banner banner-success" role="status">
          <span>{success}</span>
        </div>
      ) : null}

      {organizationId ? (
        <div style={{ display: 'grid', gap: 20 }}>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Create Modifier Group</h2>
            </div>
            <div className="card-body">
              <form onSubmit={handleCreateGroup} className="form-grid">
                <div className="field">
                  <label className="label" htmlFor="mg-name">
                    Group Name
                  </label>
                  <input
                    id="mg-name"
                    className="input"
                    placeholder="Extra Toppings"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="mg-desc">
                    Description (optional)
                  </label>
                  <input
                    id="mg-desc"
                    className="input"
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="mg-min">
                    Min Selections
                  </label>
                  <input
                    id="mg-min"
                    className="input"
                    type="number"
                    min="0"
                    value={minSelect}
                    onChange={(e) => setMinSelect(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="mg-max">
                    Max Selections (blank = unlimited)
                  </label>
                  <input
                    id="mg-max"
                    className="input"
                    type="number"
                    min="0"
                    value={maxSelect}
                    onChange={(e) => setMaxSelect(e.target.value)}
                  />
                </div>
                <div className="field-full">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={isRequired}
                      onChange={(e) => setIsRequired(e.target.checked)}
                    />
                    Required selection
                  </label>
                </div>
                <div className="field-full">
                  <button type="submit" className="btn btn-primary" disabled={creatingGroup}>
                    {creatingGroup ? 'Creating…' : 'Create Group'}
                  </button>
                </div>
              </form>
            </div>
          </section>

          {loading && groups.length === 0 ? (
            <LoadingState message="Loading modifier groups…" />
          ) : groups.length === 0 ? (
            <div className="card">
              <EmptyState
                title="No modifier groups yet"
                description="Create a group above (e.g. Crust Choice, Extra Toppings) and add options."
              />
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 16 }}>
              {groups.map((group) => {
                const draft = modDrafts[group.id] ?? { name: '', price: '0' };
                return (
                  <section key={group.id} className="card">
                    <div className="card-header">
                      <div>
                        <h3 className="card-title">{group.name}</h3>
                        <p className="state-text">
                          Select {group.minSelect} – {group.maxSelect ?? '∞'}
                          {group.isRequired ? ' · Required' : ''}
                          {group.description ? ` · ${group.description}` : ''}
                        </p>
                      </div>
                      <div className="toolbar">
                        <StatusBadge status={group.isActive ? 'active' : 'inactive'} />
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            void adminApi
                              .updateModifierGroup(accessToken!, organizationId, group.id, {
                                isActive: !group.isActive,
                              })
                              .then(() => loadGroups())
                          }
                        >
                          {group.isActive ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            if (!window.confirm(`Delete modifier group "${group.name}"?`)) return;
                            void adminApi
                              .deleteModifierGroup(accessToken!, organizationId, group.id)
                              .then(() => {
                                setSuccess('Modifier group deleted.');
                                return loadGroups();
                              });
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    <div className="card-body" style={{ display: 'grid', gap: 12 }}>
                      {group.modifiers.length === 0 ? (
                        <p className="state-text">No options added yet.</p>
                      ) : (
                        <div className="drag-list">
                          {group.modifiers.map((mod) => (
                            <div key={mod.id} className="drag-row">
                              <div>
                                <span style={{ fontWeight: 550 }}>{mod.name}</span>{' '}
                                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                  +{formatMoney(mod.priceMinor)}
                                </span>
                              </div>
                              <div className="toolbar">
                                {mod.isSoldOut ? (
                                  <span className="badge badge-danger">Sold out</span>
                                ) : null}
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() =>
                                    void adminApi
                                      .updateModifier(
                                        accessToken!,
                                        organizationId,
                                        group.id,
                                        mod.id,
                                        { isSoldOut: !mod.isSoldOut },
                                      )
                                      .then(() => loadGroups())
                                  }
                                >
                                  {mod.isSoldOut ? 'In Stock' : 'Sold Out'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() =>
                                    void adminApi
                                      .deleteModifier(
                                        accessToken!,
                                        organizationId,
                                        group.id,
                                        mod.id,
                                      )
                                      .then(() => loadGroups())
                                  }
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={(e) =>
                          void handleAddModifier(e, group.id, group.modifiers.length)
                        }
                        className="toolbar"
                      >
                        <input
                          className="input"
                          style={{ maxWidth: 240 }}
                          placeholder="Add-on name (e.g. Extra Cheese)"
                          value={draft.name}
                          onChange={(e) =>
                            setModDrafts((prev) => ({
                              ...prev,
                              [group.id]: { ...draft, name: e.target.value },
                            }))
                          }
                          required
                        />
                        <input
                          className="input"
                          type="number"
                          step="0.01"
                          min="0"
                          style={{ maxWidth: 120 }}
                          placeholder="Price"
                          value={draft.price}
                          onChange={(e) =>
                            setModDrafts((prev) => ({
                              ...prev,
                              [group.id]: { ...draft, price: e.target.value },
                            }))
                          }
                        />
                        <button type="submit" className="btn btn-secondary btn-sm">
                          Add Option
                        </button>
                      </form>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}

export default function ModifiersPage() {
  return (
    <AppShell>
      <ModifiersContent />
    </AppShell>
  );
}
