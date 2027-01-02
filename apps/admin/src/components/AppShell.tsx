'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../lib/auth';
import { LoadingState } from './StateViews';

const NAV_ITEMS = [
  { href: '/', label: 'Overview' },
  { href: '/organization', label: 'Organization & Outlets' },
  { href: '/menu', label: 'Menus & Categories' },
  { href: '/menu/items', label: 'Menu Items' },
  { href: '/menu/modifiers', label: 'Modifiers & Add-ons' },
  { href: '/tables', label: 'Tables & Floors' },
  { href: '/orders', label: 'Orders' },
  { href: '/kots', label: 'Kitchen Tickets (KOT)' },
  { href: '/staff', label: 'Staff' },
  { href: '/roles', label: 'Roles & Permissions' },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { isReady, isAuthenticated, user, organizationId, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (isReady && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isAuthenticated, isReady, router]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  if (!isReady) {
    return (
      <main className="main-content">
        <LoadingState message="Checking session…" />
      </main>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="app-shell">
      <div className="mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="brand-mark">P</div>
          <span className="brand-name">POS Admin</span>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setSidebarOpen((open) => !open)}
          aria-label="Toggle navigation menu"
        >
          {sidebarOpen ? 'Close' : 'Menu'}
        </button>
      </div>

      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">P</div>
          <div>
            <div className="brand-name">POS Admin</div>
            <div className="brand-sub">Restaurant Operations</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary navigation">
          <div className="nav-section-label">Management</div>
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === '/' || item.href === '/menu'
                ? pathname === item.href
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-link ${active ? 'active' : ''}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <span className="user-chip-name">{user?.email ?? user?.username ?? user?.subject}</span>
            <span className="user-chip-meta">
              Org: {organizationId ? `${organizationId.slice(0, 8)}…` : 'Not selected'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sidebar btn-sm"
            onClick={() => {
              signOut();
              router.replace('/login');
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="main-area">
        <main className="main-content">{children}</main>
      </div>
    </div>
  );
}
