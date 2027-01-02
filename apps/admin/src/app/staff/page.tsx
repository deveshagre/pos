'use client';

import { inviteEmployeeSchema, updateEmployeeStatusSchema } from '@pos/validation';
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
import type { EmployeeListItem, OutletSummary, PaginatedResult } from '../../lib/types';

function StaffContent() {
  const { accessToken, organizationId } = useAuth();
  const [data, setData] = useState<PaginatedResult<EmployeeListItem> | null>(null);
  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [outletFilter, setOutletFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [defaultOutletId, setDefaultOutletId] = useState('');
  const [inviting, setInviting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    if (!accessToken || !organizationId) return;
    setLoading(true);
    setError(null);
    try {
      const [employees, outletList] = await Promise.all([
        adminApi.listEmployees(accessToken, organizationId, {
          page,
          pageSize: 10,
          search: search || undefined,
          status: (statusFilter || undefined) as 'active' | 'inactive' | 'terminated' | undefined,
          outletId: outletFilter || undefined,
        }),
        adminApi.listOutlets(accessToken, organizationId),
      ]);
      setData(employees);
      setOutlets(outletList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load staff directory.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, organizationId, outletFilter, page, search, statusFilter]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  async function handleInvite(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const parsed = inviteEmployeeSchema.safeParse({
      email,
      fullName,
      employeeCode,
      jobTitle: jobTitle || undefined,
      defaultOutletId: defaultOutletId || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setInviting(true);
    try {
      await adminApi.inviteEmployee(accessToken, organizationId, parsed.data);
      setEmail('');
      setFullName('');
      setEmployeeCode('');
      setJobTitle('');
      setDefaultOutletId('');
      setInviteOpen(false);
      setSuccess('Staff member invited successfully.');
      await loadStaff();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to invite staff member.');
    } finally {
      setInviting(false);
    }
  }

  async function handleStatusChange(
    employeeId: string,
    status: 'active' | 'inactive' | 'terminated',
  ) {
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const parsed = updateEmployeeStatusSchema.safeParse({ status });
    if (!parsed.success) return;

    setUpdatingId(employeeId);
    try {
      await adminApi.updateEmployeeStatus(accessToken, organizationId, employeeId, parsed.data);
      setSuccess(`Employee status updated to ${status}.`);
      await loadStaff();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update employee status.');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Staff Management"
        subtitle="Invite team members, search the directory, and manage employee status."
        action={
          organizationId ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setInviteOpen((open) => !open)}
            >
              {inviteOpen ? 'Close Form' : 'Invite Staff'}
            </button>
          ) : undefined
        }
      />

      {!organizationId ? (
        <div className="card">
          <EmptyState
            title="No organization selected"
            description="Select an organization on the Overview page to manage staff."
          />
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} onRetry={() => void loadStaff()} /> : null}
      {success ? (
        <div className="banner banner-success" role="status">
          <span>{success}</span>
        </div>
      ) : null}

      {inviteOpen && organizationId ? (
        <section className="card" style={{ marginBottom: 20 }}>
          <div className="card-header">
            <h2 className="card-title">Invite New Staff Member</h2>
          </div>
          <div className="card-body">
            <form onSubmit={handleInvite} className="form-grid">
              <div className="field">
                <label className="label" htmlFor="inv-name">
                  Full Name
                </label>
                <input
                  id="inv-name"
                  className="input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="inv-email">
                  Email
                </label>
                <input
                  id="inv-email"
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="inv-code">
                  Employee Code
                </label>
                <input
                  id="inv-code"
                  className="input mono"
                  placeholder="EMP-002"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="inv-title">
                  Job Title (optional)
                </label>
                <input
                  id="inv-title"
                  className="input"
                  placeholder="Shift Manager"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                />
              </div>
              <div className="field field-full">
                <label className="label" htmlFor="inv-outlet">
                  Default Outlet (optional)
                </label>
                <select
                  id="inv-outlet"
                  className="select"
                  value={defaultOutletId}
                  onChange={(e) => setDefaultOutletId(e.target.value)}
                >
                  <option value="">No default outlet</option>
                  {outlets.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name} ({outlet.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-full">
                <button type="submit" className="btn btn-primary" disabled={inviting}>
                  {inviting ? 'Inviting…' : 'Send Invitation'}
                </button>
              </div>
            </form>
          </div>
        </section>
      ) : null}

      {organizationId ? (
        <section className="card">
          <div className="card-header">
            <div className="toolbar" style={{ flex: 1 }}>
              <input
                className="input"
                style={{ maxWidth: 280 }}
                placeholder="Search name, email, code, title…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
              <select
                className="select"
                style={{ maxWidth: 160 }}
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="terminated">Terminated</option>
              </select>
              <select
                className="select"
                style={{ maxWidth: 190 }}
                value={outletFilter}
                onChange={(e) => {
                  setOutletFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All outlets</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && !data ? (
            <LoadingState message="Loading employees…" />
          ) : !data || data.items.length === 0 ? (
            <EmptyState
              title="No matching employees"
              description="Adjust your search filters or invite a new staff member."
            />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Code</th>
                      <th>Role / Title</th>
                      <th>Account</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((emp) => (
                      <tr key={emp.id}>
                        <td>
                          <div style={{ fontWeight: 550 }}>{emp.fullName}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {emp.email}
                          </div>
                        </td>
                        <td className="mono">{emp.employeeCode}</td>
                        <td>{emp.jobTitle ?? '—'}</td>
                        <td>
                          <StatusBadge status={emp.userStatus} />
                        </td>
                        <td>
                          <StatusBadge status={emp.status} />
                        </td>
                        <td>
                          <div className="toolbar">
                            {emp.status !== 'active' ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={updatingId === emp.id}
                                onClick={() => void handleStatusChange(emp.id, 'active')}
                              >
                                Activate
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={updatingId === emp.id}
                                onClick={() => void handleStatusChange(emp.id, 'inactive')}
                              >
                                Deactivate
                              </button>
                            )}
                            {emp.status !== 'terminated' ? (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={updatingId === emp.id}
                                onClick={() => void handleStatusChange(emp.id, 'terminated')}
                              >
                                Terminate
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pagination">
                <span>
                  Showing {data.items.length} of {data.total} employees (page {data.page} of{' '}
                  {Math.max(data.totalPages, 1)})
                </span>
                <div className="toolbar">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page >= data.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      ) : null}
    </>
  );
}

export default function StaffPage() {
  return (
    <AppShell>
      <StaffContent />
    </AppShell>
  );
}
