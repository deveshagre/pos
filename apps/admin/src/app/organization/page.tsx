'use client';

import { createOutletSchema, updateOrganizationSchema, updateOutletSchema } from '@pos/validation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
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
import type { OrganizationSummary, OutletSummary } from '../../lib/types';

function OrganizationContent() {
  const { accessToken, organizationId } = useAuth();
  const [org, setOrg] = useState<OrganizationSummary | null>(null);
  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [orgName, setOrgName] = useState('');
  const [orgTimezone, setOrgTimezone] = useState('');
  const [orgCurrency, setOrgCurrency] = useState('');
  const [savingOrg, setSavingOrg] = useState(false);

  const [newOutletName, setNewOutletName] = useState('');
  const [newOutletCode, setNewOutletCode] = useState('');
  const [newOutletTimezone, setNewOutletTimezone] = useState('');
  const [newOutletAddress, setNewOutletAddress] = useState('');
  const [newOutletPhone, setNewOutletPhone] = useState('');
  const [creatingOutlet, setCreatingOutlet] = useState(false);

  const [editingOutletId, setEditingOutletId] = useState<string | null>(null);
  const [editOutletName, setEditOutletName] = useState('');
  const [editOutletPhone, setEditOutletPhone] = useState('');
  const [editOutletAddress, setEditOutletAddress] = useState('');
  const [savingOutlet, setSavingOutlet] = useState(false);

  const loadData = useCallback(async () => {
    if (!accessToken || !organizationId) return;
    setLoading(true);
    setError(null);
    try {
      const [orgData, outletList] = await Promise.all([
        adminApi.getOrganization(accessToken, organizationId),
        adminApi.listOutlets(accessToken, organizationId),
      ]);
      setOrg(orgData);
      setOrgName(orgData.name);
      setOrgTimezone(orgData.timezone);
      setOrgCurrency(orgData.currency);
      setOutlets(outletList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load organization details.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, organizationId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSaveOrg(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const parsed = updateOrganizationSchema.safeParse({
      name: orgName,
      timezone: orgTimezone,
      currency: orgCurrency,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setSavingOrg(true);
    try {
      const updated = await adminApi.updateOrganization(accessToken, organizationId, parsed.data);
      setOrg(updated);
      setSuccess('Organization details saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update organization.');
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleCreateOutlet(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const parsed = createOutletSchema.safeParse({
      name: newOutletName,
      code: newOutletCode,
      timezone: newOutletTimezone || undefined,
      address: newOutletAddress || undefined,
      phone: newOutletPhone || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setCreatingOutlet(true);
    try {
      await adminApi.createOutlet(accessToken, organizationId, parsed.data);
      setNewOutletName('');
      setNewOutletCode('');
      setNewOutletTimezone('');
      setNewOutletAddress('');
      setNewOutletPhone('');
      setSuccess('Outlet created successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create outlet.');
    } finally {
      setCreatingOutlet(false);
    }
  }

  async function handleSaveOutlet(outletId: string) {
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const parsed = updateOutletSchema.safeParse({
      name: editOutletName,
      phone: editOutletPhone || null,
      address: editOutletAddress || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setSavingOutlet(true);
    try {
      await adminApi.updateOutlet(accessToken, organizationId, outletId, parsed.data);
      setEditingOutletId(null);
      setSuccess('Outlet updated successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update outlet.');
    } finally {
      setSavingOutlet(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Organization & Outlets"
        subtitle="Update your restaurant profile and manage physical locations."
      />

      {!organizationId ? (
        <div className="card">
          <EmptyState
            title="No organization selected"
            description="Return to Overview or sign in with an Organization ID."
          />
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} onRetry={() => void loadData()} /> : null}
      {success ? (
        <div className="banner banner-success" role="status">
          <span>{success}</span>
        </div>
      ) : null}

      {loading && !org ? <LoadingState message="Loading organization…" /> : null}

      {org ? (
        <div style={{ display: 'grid', gap: 20 }}>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Organization Profile</h2>
              <StatusBadge status={org.status} />
            </div>
            <div className="card-body">
              <form onSubmit={handleSaveOrg} className="form-grid">
                <div className="field">
                  <label className="label" htmlFor="org-name">
                    Organization Name
                  </label>
                  <input
                    id="org-name"
                    className="input"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="org-slug">
                    Slug (read-only)
                  </label>
                  <input id="org-slug" className="input mono" value={org.slug} disabled />
                </div>
                <div className="field">
                  <label className="label" htmlFor="org-tz">
                    Timezone
                  </label>
                  <input
                    id="org-tz"
                    className="input"
                    value={orgTimezone}
                    onChange={(e) => setOrgTimezone(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="org-currency">
                    Currency (ISO-4217)
                  </label>
                  <input
                    id="org-currency"
                    className="input mono"
                    maxLength={3}
                    value={orgCurrency}
                    onChange={(e) => setOrgCurrency(e.target.value.toUpperCase())}
                    required
                  />
                </div>
                <div className="field-full">
                  <button type="submit" className="btn btn-primary" disabled={savingOrg}>
                    {savingOrg ? 'Saving…' : 'Save Organization'}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Outlets ({outlets.length})</h2>
            </div>
            {outlets.length === 0 ? (
              <EmptyState
                title="No outlets found"
                description="Add your first outlet using the form below."
              />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Code</th>
                      <th>Status</th>
                      <th>Phone</th>
                      <th>Address</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outlets.map((outlet) => {
                      const isEditing = editingOutletId === outlet.id;
                      return (
                        <tr key={outlet.id}>
                          <td>
                            {isEditing ? (
                              <input
                                className="input"
                                value={editOutletName}
                                onChange={(e) => setEditOutletName(e.target.value)}
                              />
                            ) : (
                              <span style={{ fontWeight: 550 }}>{outlet.name}</span>
                            )}
                          </td>
                          <td className="mono">{outlet.code}</td>
                          <td>
                            <StatusBadge status={outlet.status} />
                          </td>
                          <td>
                            {isEditing ? (
                              <input
                                className="input"
                                value={editOutletPhone}
                                onChange={(e) => setEditOutletPhone(e.target.value)}
                              />
                            ) : (
                              (outlet.phone ?? '—')
                            )}
                          </td>
                          <td>
                            {isEditing ? (
                              <input
                                className="input"
                                value={editOutletAddress}
                                onChange={(e) => setEditOutletAddress(e.target.value)}
                              />
                            ) : (
                              (outlet.address ?? '—')
                            )}
                          </td>
                          <td>
                            {isEditing ? (
                              <div className="toolbar">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={savingOutlet}
                                  onClick={() => void handleSaveOutlet(outlet.id)}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => setEditingOutletId(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setEditingOutletId(outlet.id);
                                  setEditOutletName(outlet.name);
                                  setEditOutletPhone(outlet.phone ?? '');
                                  setEditOutletAddress(outlet.address ?? '');
                                }}
                              >
                                Edit
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Add New Outlet</h2>
            </div>
            <div className="card-body">
              <form onSubmit={handleCreateOutlet} className="form-grid">
                <div className="field">
                  <label className="label" htmlFor="outlet-name">
                    Outlet Name
                  </label>
                  <input
                    id="outlet-name"
                    className="input"
                    placeholder="Downtown Kitchen"
                    value={newOutletName}
                    onChange={(e) => setNewOutletName(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="outlet-code">
                    Outlet Code
                  </label>
                  <input
                    id="outlet-code"
                    className="input mono"
                    placeholder="DT-01"
                    value={newOutletCode}
                    onChange={(e) => setNewOutletCode(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="outlet-tz">
                    Timezone (optional)
                  </label>
                  <input
                    id="outlet-tz"
                    className="input"
                    placeholder="Asia/Kolkata"
                    value={newOutletTimezone}
                    onChange={(e) => setNewOutletTimezone(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="outlet-phone">
                    Phone (optional)
                  </label>
                  <input
                    id="outlet-phone"
                    className="input"
                    placeholder="+1-555-0100"
                    value={newOutletPhone}
                    onChange={(e) => setNewOutletPhone(e.target.value)}
                  />
                </div>
                <div className="field field-full">
                  <label className="label" htmlFor="outlet-address">
                    Address (optional)
                  </label>
                  <input
                    id="outlet-address"
                    className="input"
                    placeholder="123 Main St"
                    value={newOutletAddress}
                    onChange={(e) => setNewOutletAddress(e.target.value)}
                  />
                </div>
                <div className="field-full">
                  <button type="submit" className="btn btn-primary" disabled={creatingOutlet}>
                    {creatingOutlet ? 'Creating…' : 'Create Outlet'}
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

export default function OrganizationPage() {
  return (
    <AppShell>
      <OrganizationContent />
    </AppShell>
  );
}
