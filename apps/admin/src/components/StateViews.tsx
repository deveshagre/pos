'use client';

import type { ReactNode } from 'react';

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  let variant = 'badge-neutral';
  if (
    normalized === 'active' ||
    normalized === 'available' ||
    normalized === 'ready' ||
    normalized === 'served' ||
    normalized === 'completed'
  ) {
    variant = 'badge-success';
  } else if (
    normalized === 'invited' ||
    normalized === 'inactive' ||
    normalized === 'reserved' ||
    normalized === 'placed' ||
    normalized === 'pending' ||
    normalized === 'preparing'
  ) {
    variant = 'badge-warning';
  } else if (
    normalized === 'terminated' ||
    normalized === 'suspended' ||
    normalized === 'closed' ||
    normalized === 'occupied' ||
    normalized === 'cancelled'
  ) {
    variant = 'badge-danger';
  }
  return <span className={`badge ${variant}`}>{status}</span>;
}

export function LoadingState({ message = 'Loading data…' }: { message?: string }) {
  return (
    <div className="card">
      <div className="state-box">
        <p className="state-title">{message}</p>
        <p className="state-text">Fetching live records from the POS API.</p>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="state-box">
      <p className="state-title">{title}</p>
      <p className="state-text">{description}</p>
      {action ? <div style={{ marginTop: 14 }}>{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner banner-error" role="alert">
      <span>{message}</span>
      {onRetry ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}
