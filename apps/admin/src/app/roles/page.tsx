'use client';

import { assignEmployeeRoleSchema } from '@pos/validation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppShell } from '../../components/AppShell';
import { EmptyState, ErrorBanner, LoadingState, PageHeader } from '../../components/StateViews';
import { adminApi, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import type {
  EmployeeListItem,
  OutletSummary,
  PermissionSummary,
  RoleWithPermissions,
} from '../../lib/types';

function RolesContent() {
  const { accessToken, organizationId } = useAuth();
  const [roles, setRoles] = useState<RoleWithPermissions[]>([]);
  const [permissions, setPermissions] = useState<PermissionSummary[]>([]);
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const [assigning, setAssigning] = useState(false);

  const loadData = useCallback(async () => {
    if (!accessToken || !organizationId) return;
    setLoading(true);
    setError(null);
    try {
      const [roleList, permList, empPage, outletList] = await Promise.all([
        adminApi.listRoles(accessToken, organizationId),
        adminApi.listPermissions(accessToken, organizationId),
        adminApi.listEmployees(accessToken, organizationId, { page: 1, pageSize: 100 }),
        adminApi.listOutlets(accessToken, organizationId),
      ]);
      setRoles(roleList);
      setPermissions(permList);
      setEmployees(empPage.items);
      setOutlets(outletList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load roles and permissions.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, organizationId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const groupedPermissions = useMemo(() => {
    const map = new Map<string, PermissionSummary[]>();
    for (const perm of permissions) {
      const group = map.get(perm.module) ?? [];
      group.push(perm);
      map.set(perm.module, group);
    }
    return [...map.entries()];
  }, [permissions]);

  async function handleAssignRole(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    if (!selectedEmployeeId) {
      setError('Please select an employee.');
      return;
    }

    const parsed = assignEmployeeRoleSchema.safeParse({
      roleId: selectedRoleId,
      outletId: selectedOutletId || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setAssigning(true);
    try {
      const assignment = await adminApi.assignEmployeeRole(
        accessToken,
        organizationId,
        selectedEmployeeId,
        parsed.data,
      );
      setSuccess(`Role assigned (Assignment ID: ${assignment.id}).`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to assign role.');
    } finally {
      setAssigning(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Roles & Permissions"
        subtitle="Inspect RBAC roles, review the permission catalog, and assign roles to staff."
      />

      {!organizationId ? (
        <div className="card">
          <EmptyState
            title="No organization selected"
            description="Select an organization on the Overview page to manage roles."
          />
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} onRetry={() => void loadData()} /> : null}
      {success ? (
        <div className="banner banner-success" role="status">
          <span>{success}</span>
        </div>
      ) : null}

      {loading && roles.length === 0 ? (
        <LoadingState message="Loading RBAC configuration…" />
      ) : null}

      {organizationId && !loading ? (
        <div style={{ display: 'grid', gap: 20 }}>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Assign Role to Employee</h2>
            </div>
            <div className="card-body">
              <form onSubmit={handleAssignRole} className="form-grid">
                <div className="field">
                  <label className="label" htmlFor="assign-emp">
                    Employee
                  </label>
                  <select
                    id="assign-emp"
                    className="select"
                    value={selectedEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(e.target.value)}
                    required
                  >
                    <option value="">Select employee…</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({emp.employeeCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="label" htmlFor="assign-role">
                    Role
                  </label>
                  <select
                    id="assign-role"
                    className="select"
                    value={selectedRoleId}
                    onChange={(e) => setSelectedRoleId(e.target.value)}
                    required
                  >
                    <option value="">Select role…</option>
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name} ({role.key})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field field-full">
                  <label className="label" htmlFor="assign-outlet">
                    Scope (Outlet)
                  </label>
                  <select
                    id="assign-outlet"
                    className="select"
                    value={selectedOutletId}
                    onChange={(e) => setSelectedOutletId(e.target.value)}
                  >
                    <option value="">Organization-wide (all outlets)</option>
                    {outlets.map((outlet) => (
                      <option key={outlet.id} value={outlet.id}>
                        {outlet.name} ({outlet.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-full">
                  <button type="submit" className="btn btn-primary" disabled={assigning}>
                    {assigning ? 'Assigning…' : 'Assign Role'}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Organization Roles ({roles.length})</h2>
            </div>
            {roles.length === 0 ? (
              <EmptyState
                title="No roles configured"
                description="Roles created for this organization will appear here."
              />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Role</th>
                      <th>Key</th>
                      <th>Type</th>
                      <th>Granted Permissions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roles.map((role) => (
                      <tr key={role.id}>
                        <td>
                          <div style={{ fontWeight: 550 }}>{role.name}</div>
                          {role.description ? (
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {role.description}
                            </div>
                          ) : null}
                        </td>
                        <td className="mono">{role.key}</td>
                        <td>
                          <span className="badge badge-neutral">
                            {role.isSystem ? 'System' : 'Custom'}
                          </span>
                        </td>
                        <td>
                          {role.permissions.length === 0 ? (
                            <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>None</span>
                          ) : (
                            <div className="chip-list">
                              {role.permissions.map((perm) => (
                                <span key={perm} className="chip">
                                  {perm}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Permission Catalog ({permissions.length})</h2>
            </div>
            {groupedPermissions.length === 0 ? (
              <EmptyState
                title="No permissions found"
                description="Canonical permissions are seeded when an organization is onboarded."
              />
            ) : (
              <div className="card-body">
                <div className="two-col-grid">
                  {groupedPermissions.map(([moduleName, perms]) => (
                    <div
                      key={moduleName}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-sm)',
                        padding: 14,
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 600,
                          textTransform: 'capitalize',
                          marginBottom: 8,
                        }}
                      >
                        {moduleName}
                      </div>
                      <div className="chip-list">
                        {perms.map((perm) => (
                          <span key={perm.id} className="chip">
                            {perm.key}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}

export default function RolesPage() {
  return (
    <AppShell>
      <RolesContent />
    </AppShell>
  );
}
