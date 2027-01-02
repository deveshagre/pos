'use client';

import {
  attachItemToCategorySchema,
  createMenuCategorySchema,
  createMenuSchema,
  updateMenuCategorySchema,
  updateMenuSchema,
} from '@pos/validation';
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
import { formatMoney, moveItem } from '../../lib/format';
import type {
  MenuCategoryNode,
  MenuDetail,
  MenuItemSummary,
  MenuSummary,
  OutletSummary,
} from '../../lib/types';

function MenusContent() {
  const { accessToken, organizationId } = useAuth();
  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const [menus, setMenus] = useState<MenuSummary[]>([]);
  const [selectedMenuId, setSelectedMenuId] = useState('');
  const [menuDetail, setMenuDetail] = useState<MenuDetail | null>(null);
  const [allItems, setAllItems] = useState<MenuItemSummary[]>([]);

  const [loadingOutlets, setLoadingOutlets] = useState(false);
  const [loadingMenus, setLoadingMenus] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create Menu form
  const [newMenuName, setNewMenuName] = useState('');
  const [newMenuSlug, setNewMenuSlug] = useState('');
  const [newMenuDesc, setNewMenuDesc] = useState('');
  const [creatingMenu, setCreatingMenu] = useState(false);

  // Edit Menu state
  const [editingMenuId, setEditingMenuId] = useState<string | null>(null);
  const [editMenuName, setEditMenuName] = useState('');
  const [editMenuDesc, setEditMenuDesc] = useState('');

  // Create Category / Subcategory form
  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');
  const [newCatParentId, setNewCatParentId] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatImageUrl, setNewCatImageUrl] = useState('');
  const [creatingCat, setCreatingCat] = useState(false);

  // Edit Category state
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');

  // Attach Item per category
  const [attachSelection, setAttachSelection] = useState<Record<string, string>>({});

  // Drag & Drop state
  const [dragMenuIdx, setDragMenuIdx] = useState<number | null>(null);
  const [overMenuIdx, setOverMenuIdx] = useState<number | null>(null);
  const [dragCatState, setDragCatState] = useState<{
    parentId: string | null;
    index: number;
  } | null>(null);
  const [overCatKey, setOverCatKey] = useState<string | null>(null);
  const [dragItemState, setDragItemState] = useState<{ categoryId: string; index: number } | null>(
    null,
  );
  const [overItemKey, setOverItemKey] = useState<string | null>(null);

  const loadOutletsAndItems = useCallback(async () => {
    if (!accessToken || !organizationId) return;
    setLoadingOutlets(true);
    setError(null);
    try {
      const [outletList, itemsList] = await Promise.all([
        adminApi.listOutlets(accessToken, organizationId),
        adminApi.listMenuItems(accessToken, organizationId),
      ]);
      setOutlets(outletList);
      setAllItems(itemsList);
      setSelectedOutletId((prev) =>
        prev && outletList.some((o) => o.id === prev) ? prev : (outletList[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load outlets.');
    } finally {
      setLoadingOutlets(false);
    }
  }, [accessToken, organizationId]);

  const loadMenus = useCallback(async () => {
    if (!accessToken || !organizationId || !selectedOutletId) {
      setMenus([]);
      setSelectedMenuId('');
      setMenuDetail(null);
      return;
    }
    setLoadingMenus(true);
    setError(null);
    try {
      const list = await adminApi.listMenus(accessToken, organizationId, selectedOutletId);
      setMenus(list);
      setSelectedMenuId((prev) =>
        prev && list.some((m) => m.id === prev) ? prev : (list[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load menus.');
    } finally {
      setLoadingMenus(false);
    }
  }, [accessToken, organizationId, selectedOutletId]);

  const loadMenuDetail = useCallback(async () => {
    if (!accessToken || !organizationId || !selectedOutletId || !selectedMenuId) {
      setMenuDetail(null);
      return;
    }
    setLoadingDetail(true);
    setError(null);
    try {
      const detail = await adminApi.getMenuDetail(
        accessToken,
        organizationId,
        selectedOutletId,
        selectedMenuId,
      );
      setMenuDetail(detail);
    } catch (err) {
      setMenuDetail(null);
      setError(err instanceof ApiError ? err.message : 'Failed to load menu details.');
    } finally {
      setLoadingDetail(false);
    }
  }, [accessToken, organizationId, selectedOutletId, selectedMenuId]);

  useEffect(() => {
    void loadOutletsAndItems();
  }, [loadOutletsAndItems]);

  useEffect(() => {
    void loadMenus();
  }, [loadMenus]);

  useEffect(() => {
    void loadMenuDetail();
  }, [loadMenuDetail]);

  async function handleCreateMenu(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setError(null);
    setSuccess(null);

    const parsed = createMenuSchema.safeParse({
      name: newMenuName,
      slug: newMenuSlug,
      description: newMenuDesc || undefined,
      isActive: true,
      displayOrder: menus.length,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setCreatingMenu(true);
    try {
      const created = await adminApi.createMenu(
        accessToken,
        organizationId,
        selectedOutletId,
        parsed.data,
      );
      setNewMenuName('');
      setNewMenuSlug('');
      setNewMenuDesc('');
      setSuccess(`Menu "${created.name}" created.`);
      await loadMenus();
      setSelectedMenuId(created.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create menu.');
    } finally {
      setCreatingMenu(false);
    }
  }

  async function handleUpdateMenu(
    menuId: string,
    payload: { name?: string; description?: string | null; isActive?: boolean },
  ) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setError(null);
    setSuccess(null);

    const parsed = updateMenuSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    try {
      await adminApi.updateMenu(accessToken, organizationId, selectedOutletId, menuId, parsed.data);
      setEditingMenuId(null);
      setSuccess('Menu updated.');
      await Promise.all([loadMenus(), loadMenuDetail()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update menu.');
    }
  }

  async function handleDeleteMenu(menuId: string, name: string) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    if (!window.confirm(`Delete menu "${name}" and its categories?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.deleteMenu(accessToken, organizationId, selectedOutletId, menuId);
      setSuccess(`Menu "${name}" deleted.`);
      await loadMenus();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete menu.');
    }
  }

  async function persistMenuOrder(nextMenus: MenuSummary[]) {
    if (!accessToken || !organizationId || !selectedOutletId) return;
    setMenus(nextMenus);
    setError(null);
    setSuccess(null);
    try {
      await adminApi.reorderMenus(accessToken, organizationId, selectedOutletId, {
        items: nextMenus.map((m, idx) => ({ id: m.id, displayOrder: idx })),
      });
      setSuccess('Menu display order updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reorder menus.');
      await loadMenus();
    }
  }

  async function handleCreateCategory(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId || !selectedOutletId || !selectedMenuId) return;
    setError(null);
    setSuccess(null);

    const parsed = createMenuCategorySchema.safeParse({
      name: newCatName,
      slug: newCatSlug,
      parentCategoryId: newCatParentId || null,
      description: newCatDesc || undefined,
      imageUrl: newCatImageUrl || undefined,
      isActive: true,
      displayOrder: menuDetail?.categories.length ?? 0,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setCreatingCat(true);
    try {
      await adminApi.createCategory(
        accessToken,
        organizationId,
        selectedOutletId,
        selectedMenuId,
        parsed.data,
      );
      setNewCatName('');
      setNewCatSlug('');
      setNewCatParentId('');
      setNewCatDesc('');
      setNewCatImageUrl('');
      setSuccess('Category added.');
      await loadMenuDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create category.');
    } finally {
      setCreatingCat(false);
    }
  }

  async function handleUpdateCategory(
    categoryId: string,
    payload: { name?: string; description?: string | null; isActive?: boolean },
  ) {
    if (!accessToken || !organizationId || !selectedOutletId || !selectedMenuId) return;
    setError(null);
    setSuccess(null);

    const parsed = updateMenuCategorySchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    try {
      await adminApi.updateCategory(
        accessToken,
        organizationId,
        selectedOutletId,
        selectedMenuId,
        categoryId,
        parsed.data,
      );
      setEditingCatId(null);
      setSuccess('Category updated.');
      await loadMenuDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update category.');
    }
  }

  async function handleDeleteCategory(categoryId: string, name: string) {
    if (!accessToken || !organizationId || !selectedOutletId || !selectedMenuId) return;
    if (!window.confirm(`Delete category "${name}"?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.deleteCategory(
        accessToken,
        organizationId,
        selectedOutletId,
        selectedMenuId,
        categoryId,
      );
      setSuccess(`Category "${name}" deleted.`);
      await loadMenuDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete category.');
    }
  }

  async function persistCategoryOrder(siblings: MenuCategoryNode[]) {
    if (!accessToken || !organizationId || !selectedOutletId || !selectedMenuId) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.reorderCategories(
        accessToken,
        organizationId,
        selectedOutletId,
        selectedMenuId,
        {
          items: siblings.map((c, idx) => ({ id: c.id, displayOrder: idx })),
        },
      );
      setSuccess('Category display order updated.');
      await loadMenuDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reorder categories.');
    }
  }

  async function handleAttachItem(categoryId: string, currentCount: number) {
    if (!accessToken || !organizationId || !selectedOutletId || !selectedMenuId) return;
    const itemId = attachSelection[categoryId];
    if (!itemId) return;

    const parsed = attachItemToCategorySchema.safeParse({
      menuItemId: itemId,
      displayOrder: currentCount,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setError(null);
    setSuccess(null);
    try {
      await adminApi.attachItemToCategory(
        accessToken,
        organizationId,
        selectedOutletId,
        selectedMenuId,
        categoryId,
        parsed.data,
      );
      setAttachSelection((prev) => ({ ...prev, [categoryId]: '' }));
      setSuccess('Item added to category.');
      await loadMenuDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to attach item.');
    }
  }

  async function handleDetachItem(categoryId: string, menuItemId: string) {
    if (!accessToken || !organizationId || !selectedOutletId || !selectedMenuId) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.detachItemFromCategory(
        accessToken,
        organizationId,
        selectedOutletId,
        selectedMenuId,
        categoryId,
        menuItemId,
      );
      setSuccess('Item removed from category.');
      await loadMenuDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove item.');
    }
  }

  async function persistCategoryItemOrder(categoryId: string, items: MenuCategoryNode['items']) {
    if (!accessToken || !organizationId || !selectedOutletId || !selectedMenuId) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.reorderCategoryItems(
        accessToken,
        organizationId,
        selectedOutletId,
        selectedMenuId,
        categoryId,
        {
          items: items.map((item, idx) => ({ id: item.id, displayOrder: idx })),
        },
      );
      setSuccess('Item display order updated.');
      await loadMenuDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reorder items.');
    }
  }

  function renderCategoryNode(
    node: MenuCategoryNode,
    siblings: MenuCategoryNode[],
    index: number,
    parentId: string | null,
  ) {
    const catKey = `${parentId ?? 'root'}:${index}`;
    const isEditing = editingCatId === node.id;

    return (
      <div
        key={node.id}
        className={`category-card ${overCatKey === catKey ? 'drag-over' : ''}`}
        draggable
        onDragStart={(e) => {
          e.stopPropagation();
          setDragCatState({ parentId, index });
        }}
        onDragOver={(e) => {
          if (dragCatState && dragCatState.parentId === parentId) {
            e.preventDefault();
            e.stopPropagation();
            setOverCatKey(catKey);
          }
        }}
        onDragLeave={() => setOverCatKey(null)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOverCatKey(null);
          if (dragCatState && dragCatState.parentId === parentId && dragCatState.index !== index) {
            const reordered = moveItem(siblings, dragCatState.index, index);
            void persistCategoryOrder(reordered);
          }
          setDragCatState(null);
        }}
      >
        <div className="category-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span className="drag-handle" title="Drag to reorder category">
              ⋮⋮
            </span>
            {isEditing ? (
              <div className="toolbar">
                <input
                  className="input"
                  value={editCatName}
                  onChange={(e) => setEditCatName(e.target.value)}
                  placeholder="Category name"
                />
                <input
                  className="input"
                  value={editCatDesc}
                  onChange={(e) => setEditCatDesc(e.target.value)}
                  placeholder="Description"
                />
              </div>
            ) : (
              <div>
                <div style={{ fontWeight: 600 }}>
                  {node.name}{' '}
                  <span className="mono" style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                    ({node.slug})
                  </span>
                </div>
                {node.description ? (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{node.description}</div>
                ) : null}
              </div>
            )}
            <StatusBadge status={node.isActive ? 'active' : 'inactive'} />
          </div>

          <div className="toolbar">
            {isEditing ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    void handleUpdateCategory(node.id, {
                      name: editCatName,
                      description: editCatDesc || null,
                    })
                  }
                >
                  Save
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditingCatId(null)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleUpdateCategory(node.id, { isActive: !node.isActive })}
                >
                  {node.isActive ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setEditingCatId(node.id);
                    setEditCatName(node.name);
                    setEditCatDesc(node.description ?? '');
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void handleDeleteCategory(node.id, node.name)}
                >
                  Delete
                </button>
              </>
            )}
          </div>
        </div>

        <div className="category-body">
          {node.items.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              No items in this category yet.
            </div>
          ) : (
            <div className="drag-list">
              {node.items.map((item, itemIdx) => {
                const itemKey = `${node.id}:${itemIdx}`;
                const eff = item.effective;
                const displayPrice = eff ? eff.priceMinor : item.basePriceMinor;
                return (
                  <div
                    key={item.id}
                    className={`drag-row ${overItemKey === itemKey ? 'drag-over' : ''}`}
                    draggable
                    onDragStart={(e) => {
                      e.stopPropagation();
                      setDragItemState({ categoryId: node.id, index: itemIdx });
                    }}
                    onDragOver={(e) => {
                      if (dragItemState && dragItemState.categoryId === node.id) {
                        e.preventDefault();
                        e.stopPropagation();
                        setOverItemKey(itemKey);
                      }
                    }}
                    onDragLeave={() => setOverItemKey(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setOverItemKey(null);
                      if (
                        dragItemState &&
                        dragItemState.categoryId === node.id &&
                        dragItemState.index !== itemIdx
                      ) {
                        const reordered = moveItem(node.items, dragItemState.index, itemIdx);
                        void persistCategoryItemOrder(node.id, reordered);
                      }
                      setDragItemState(null);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="drag-handle" title="Drag to reorder item">
                        ⋮⋮
                      </span>
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt={item.name} className="item-thumb" />
                      ) : null}
                      <div>
                        <div style={{ fontWeight: 550 }}>{item.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {formatMoney(displayPrice, item.currency)}
                          {eff?.hasOutletOverride ? ' (outlet price)' : ''}
                          {item.variants.length > 0 ? ` · ${item.variants.length} variants` : ''}
                          {item.modifierGroups.length > 0
                            ? ` · ${item.modifierGroups.length} modifier groups`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="toolbar">
                      {(eff?.isSoldOut ?? item.isSoldOut) ? (
                        <span className="badge badge-danger">Sold out</span>
                      ) : null}
                      {!(eff?.isEnabled ?? item.isEnabled) ? (
                        <span className="badge badge-neutral">Disabled</span>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleDetachItem(node.id, item.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {allItems.length > 0 ? (
            <div className="toolbar">
              <select
                className="select"
                style={{ maxWidth: 280 }}
                value={attachSelection[node.id] ?? ''}
                onChange={(e) =>
                  setAttachSelection((prev) => ({ ...prev, [node.id]: e.target.value }))
                }
              >
                <option value="">Attach menu item…</option>
                {allItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({formatMoney(item.basePriceMinor, item.currency)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!attachSelection[node.id]}
                onClick={() => void handleAttachItem(node.id, node.items.length)}
              >
                Add to Category
              </button>
            </div>
          ) : null}

          {node.subcategories.length > 0 ? (
            <div className="subcategory-wrap">
              {node.subcategories.map((sub, subIdx) =>
                renderCategoryNode(sub, node.subcategories, subIdx, node.id),
              )}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Menus & Categories"
        subtitle="Manage outlet menus, categories, subcategories, and drag-and-drop display ordering."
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
            description="Select an organization on the Overview page to manage menus."
          />
        </div>
      ) : null}

      {error ? (
        <ErrorBanner
          message={error}
          onRetry={() => {
            void loadOutletsAndItems();
            void loadMenus();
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
            description="Create an outlet in Organization & Outlets before creating menus."
          />
        </div>
      ) : null}

      {organizationId && selectedOutletId ? (
        <div className="menu-layout">
          {/* Left column: Outlet Menus + Create Menu */}
          <div style={{ display: 'grid', gap: 16 }}>
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Outlet Menus ({menus.length})</h2>
              </div>
              <div className="card-body">
                {loadingMenus ? (
                  <p className="state-text">Loading menus…</p>
                ) : menus.length === 0 ? (
                  <EmptyState
                    title="No menus yet"
                    description="Create a menu (e.g. All Day, Lunch, Dinner) below."
                  />
                ) : (
                  <div className="drag-list">
                    {menus.map((menu, idx) => (
                      <div
                        key={menu.id}
                        className={`drag-row ${selectedMenuId === menu.id ? 'selected' : ''} ${
                          overMenuIdx === idx ? 'drag-over' : ''
                        }`}
                        draggable
                        onDragStart={() => setDragMenuIdx(idx)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setOverMenuIdx(idx);
                        }}
                        onDragLeave={() => setOverMenuIdx(null)}
                        onDrop={() => {
                          setOverMenuIdx(null);
                          if (dragMenuIdx !== null && dragMenuIdx !== idx) {
                            void persistMenuOrder(moveItem(menus, dragMenuIdx, idx));
                          }
                          setDragMenuIdx(null);
                        }}
                        onClick={() => setSelectedMenuId(menu.id)}
                        style={{ cursor: 'pointer' }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <span className="drag-handle" title="Drag to reorder menu">
                            ⋮⋮
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600 }}>{menu.name}</div>
                            <div className="mono" style={{ color: 'var(--text-muted)' }}>
                              {menu.slug}
                            </div>
                          </div>
                        </div>
                        <StatusBadge status={menu.isActive ? 'active' : 'inactive'} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Create Menu</h2>
              </div>
              <div className="card-body">
                <form onSubmit={handleCreateMenu} style={{ display: 'grid', gap: 12 }}>
                  <div className="field">
                    <label className="label" htmlFor="menu-name">
                      Name
                    </label>
                    <input
                      id="menu-name"
                      className="input"
                      placeholder="All Day Dining"
                      value={newMenuName}
                      onChange={(e) => setNewMenuName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="menu-slug">
                      Slug
                    </label>
                    <input
                      id="menu-slug"
                      className="input mono"
                      placeholder="all-day-dining"
                      value={newMenuSlug}
                      onChange={(e) => setNewMenuSlug(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="menu-desc">
                      Description (optional)
                    </label>
                    <input
                      id="menu-desc"
                      className="input"
                      placeholder="Served daily 11am – 11pm"
                      value={newMenuDesc}
                      onChange={(e) => setNewMenuDesc(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={creatingMenu}>
                    {creatingMenu ? 'Creating…' : 'Create Menu'}
                  </button>
                </form>
              </div>
            </section>
          </div>

          {/* Right column: Selected Menu Details & Categories Tree */}
          <div style={{ display: 'grid', gap: 16 }}>
            {!selectedMenuId ? (
              <div className="card">
                <EmptyState
                  title="Select a menu"
                  description="Choose or create an outlet menu to manage categories, subcategories, and items."
                />
              </div>
            ) : loadingDetail && !menuDetail ? (
              <LoadingState message="Loading menu structure…" />
            ) : menuDetail ? (
              <>
                <section className="card">
                  <div className="card-header">
                    <div>
                      {editingMenuId === menuDetail.id ? (
                        <div className="toolbar">
                          <input
                            className="input"
                            value={editMenuName}
                            onChange={(e) => setEditMenuName(e.target.value)}
                          />
                          <input
                            className="input"
                            value={editMenuDesc}
                            onChange={(e) => setEditMenuDesc(e.target.value)}
                            placeholder="Description"
                          />
                        </div>
                      ) : (
                        <>
                          <h2 className="card-title">{menuDetail.name}</h2>
                          {menuDetail.description ? (
                            <p className="state-text">{menuDetail.description}</p>
                          ) : null}
                        </>
                      )}
                    </div>
                    <div className="toolbar">
                      {editingMenuId === menuDetail.id ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              void handleUpdateMenu(menuDetail.id, {
                                name: editMenuName,
                                description: editMenuDesc || null,
                              })
                            }
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setEditingMenuId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              void handleUpdateMenu(menuDetail.id, {
                                isActive: !menuDetail.isActive,
                              })
                            }
                          >
                            {menuDetail.isActive ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setEditingMenuId(menuDetail.id);
                              setEditMenuName(menuDetail.name);
                              setEditMenuDesc(menuDetail.description ?? '');
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => void handleDeleteMenu(menuDetail.id, menuDetail.name)}
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="card-body">
                    <form onSubmit={handleCreateCategory} className="form-grid">
                      <div className="field">
                        <label className="label" htmlFor="cat-name">
                          New Category / Subcategory Name
                        </label>
                        <input
                          id="cat-name"
                          className="input"
                          placeholder="Starters"
                          value={newCatName}
                          onChange={(e) => setNewCatName(e.target.value)}
                          required
                        />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="cat-slug">
                          Slug
                        </label>
                        <input
                          id="cat-slug"
                          className="input mono"
                          placeholder="starters"
                          value={newCatSlug}
                          onChange={(e) => setNewCatSlug(e.target.value)}
                          required
                        />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="cat-parent">
                          Parent Category (optional)
                        </label>
                        <select
                          id="cat-parent"
                          className="select"
                          value={newCatParentId}
                          onChange={(e) => setNewCatParentId(e.target.value)}
                        >
                          <option value="">Top-level category</option>
                          {menuDetail.categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="cat-image">
                          Image URL (optional)
                        </label>
                        <input
                          id="cat-image"
                          className="input"
                          placeholder="https://..."
                          value={newCatImageUrl}
                          onChange={(e) => setNewCatImageUrl(e.target.value)}
                        />
                      </div>
                      <div className="field field-full">
                        <label className="label" htmlFor="cat-desc">
                          Description (optional)
                        </label>
                        <input
                          id="cat-desc"
                          className="input"
                          value={newCatDesc}
                          onChange={(e) => setNewCatDesc(e.target.value)}
                        />
                      </div>
                      <div className="field-full">
                        <button type="submit" className="btn btn-primary" disabled={creatingCat}>
                          {creatingCat ? 'Adding…' : 'Add Category'}
                        </button>
                      </div>
                    </form>
                  </div>
                </section>

                {menuDetail.categories.length === 0 ? (
                  <div className="card">
                    <EmptyState
                      title="No categories in this menu"
                      description="Add a category above to organize your menu items."
                    />
                  </div>
                ) : (
                  <div style={{ display: 'grid', gap: 14 }}>
                    {menuDetail.categories.map((cat, idx) =>
                      renderCategoryNode(cat, menuDetail.categories, idx, null),
                    )}
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function MenusPage() {
  return (
    <AppShell>
      <MenusContent />
    </AppShell>
  );
}
