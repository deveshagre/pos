'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../components/StateViews';
import { adminApi, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { DashboardOverview } from '../lib/types';

function DashboardContent() {
  const { accessToken, organizationId, setOrganizationId } = useAuth();
  const [orgInput, setOrgInput] = useState(organizationId ?? '');
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!accessToken || !organizationId) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const overview = await adminApi.getDashboard(accessToken, organizationId);
      setData(overview);
    } catch (err) {
      setData(null);
      setError(err instanceof ApiError ? err.message : 'Failed to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, organizationId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={
          data
            ? `${data.organization.name} · ${data.organization.timezone} · ${data.organization.currency}`
            : 'Live restaurant operations summary.'
        }
        action={
          organizationId ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void loadDashboard()}
            >
              Refresh
            </button>
          ) : undefined
        }
      />

      {!organizationId ? (
        <div className="card">
          <div className="card-body">
            <EmptyState
              title="Select an organization"
              description="Enter your organization UUID to load live dashboard statistics from the API."
              action={
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setOrganizationId(orgInput);
                  }}
                  className="toolbar"
                  style={{ justifyContent: 'center' }}
                >
                  <input
                    className="input mono"
                    style={{ maxWidth: 340 }}
                    placeholder="Organization UUID"
                    value={orgInput}
                    onChange={(e) => setOrgInput(e.target.value)}
                    required
                  />
                  <button type="submit" className="btn btn-primary">
                    Load Dashboard
                  </button>
                </form>
              }
            />
          </div>
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} onRetry={() => void loadDashboard()} /> : null}
      {loading && !data ? <LoadingState message="Loading dashboard statistics…" /> : null}

      {data ? (
        <>
          <section className="stats-grid" aria-label="Organization statistics">
            <div className="stat-card">
              <div className="stat-label">Total Outlets</div>
              <div className="stat-value">{data.outlets.total}</div>
              <div className="stat-meta">{data.outlets.active} active</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Total Staff</div>
              <div className="stat-value">{data.employees.total}</div>
              <div className="stat-meta">Across all outlets</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Active Employees</div>
              <div className="stat-value">{data.employees.active}</div>
              <div className="stat-meta">
                {data.employees.inactive} inactive · {data.employees.terminated} terminated
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Configured Roles</div>
              <div className="stat-value">{data.roles.total}</div>
              <div className="stat-meta">RBAC policies active</div>
            </div>
          </section>

          <div className="two-col-grid">
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Organization Summary</h2>
                <Link href="/organization" className="btn btn-secondary btn-sm">
                  Manage
                </Link>
              </div>
              <div className="card-body">
                <div className="form-grid">
                  <div>
                    <div className="stat-label">Name</div>
                    <div style={{ fontWeight: 600 }}>{data.organization.name}</div>
                  </div>
                  <div>
                    <div className="stat-label">Status</div>
                    <StatusBadge status={data.organization.status} />
                  </div>
                  <div>
                    <div className="stat-label">Slug</div>
                    <div className="mono">{data.organization.slug}</div>
                  </div>
                  <div>
                    <div className="stat-label">Currency & Timezone</div>
                    <div>
                      {data.organization.currency} · {data.organization.timezone}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Recent Audit Activity</h2>
              </div>
              {data.recentAuditLogs.length === 0 ? (
                <EmptyState
                  title="No audit events yet"
                  description="Actions such as onboarding, staff invites, and role updates will appear here."
                />
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Action</th>
                        <th>Entity</th>
                        <th>Timestamp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentAuditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="mono">{log.action}</td>
                          <td>{log.entityType}</td>
                          <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </>
  );
}

export default function AdminOverviewPage() {
  return (
    <AppShell>
      <DashboardContent />
    </AppShell>
  );
}
