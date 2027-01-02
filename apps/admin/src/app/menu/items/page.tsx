'use client';

import {
  attachModifierGroupSchema,
  createItemVariantSchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  upsertOutletItemOverrideSchema,
} from '@pos/validation';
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
import type {
  MenuItemDetail,
  MenuItemSummary,
  ModifierGroupSummary,
  OutletSummary,
} from '../../../lib/types';

function MenuItemsContent() {
  const { accessToken, organizationId } = useAuth();
  const [items, setItems] = useState<MenuItemSummary[]>([]);
  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [modifierGroups, setModifierGroups] = useState<ModifierGroupSummary[]>([]);
  const [previewOutletId, setPreviewOutletId] = useState('');
  const [search, setSearch] = useState('');
  const [enabledFilter, setEnabledFilter] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create item form
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [priceMajor, setPriceMajor] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [taxBps, setTaxBps] = useState('0');
  const [creating, setCreating] = useState(false);

  // Expanded item detail (variants, modifiers, outlet override)
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MenuItemDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Edit base item inside detail panel
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editPriceMajor, setEditPriceMajor] = useState('');

  // Add variant form
  const [variantName, setVariantName] = useState('');
  const [variantSku, setVariantSku] = useState('');
  const [variantPriceMajor, setVariantPriceMajor] = useState('');
  const [variantDefault, setVariantDefault] = useState(false);

  // Attach modifier group
  const [selectedGroupId, setSelectedGroupId] = useState('');

  // Outlet override form
  const [overrideOutletId, setOverrideOutletId] = useState('');
  const [overridePriceMajor, setOverridePriceMajor] = useState('');
  const [overrideEnabled, setOverrideEnabled] = useState('');
  const [overrideAvailable, setOverrideAvailable] = useState('');
  const [overrideSoldOut, setOverrideSoldOut] = useState('');

  const loadList = useCallback(async () => {
    if (!accessToken || !organizationId) return;
    setLoading(true);
    setError(null);
    try {
      const [itemList, outletList, groupList] = await Promise.all([
        adminApi.listMenuItems(accessToken, organizationId, {
          search: search || undefined,
          isEnabled: enabledFilter === '' ? undefined : enabledFilter === 'true',
          outletId: previewOutletId || undefined,
        }),
        adminApi.listOutlets(accessToken, organizationId),
        adminApi.listModifierGroups(accessToken, organizationId),
      ]);
      setItems(itemList);
      setOutlets(outletList);
      setModifierGroups(groupList);
      setOverrideOutletId((prev) =>
        prev && outletList.some((o) => o.id === prev) ? prev : (outletList[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load menu items.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, enabledFilter, organizationId, previewOutletId, search]);

  const loadDetail = useCallback(
    async (itemId: string) => {
      if (!accessToken || !organizationId) return;
      setLoadingDetail(true);
      setError(null);
      try {
        const d = await adminApi.getMenuItemDetail(accessToken, organizationId, itemId);
        setDetail(d);
        setEditName(d.name);
        setEditDesc(d.description ?? '');
        setEditImageUrl(d.imageUrl ?? '');
        setEditPriceMajor((d.basePriceMinor / 100).toFixed(2));
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed to load item details.');
      } finally {
        setLoadingDetail(false);
      }
    },
    [accessToken, organizationId],
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!detail || !overrideOutletId) return;
    const existing = detail.outletOverrides.find((o) => o.outletId === overrideOutletId);
    setOverridePriceMajor(
      existing && existing.priceMinor !== null ? (existing.priceMinor / 100).toFixed(2) : '',
    );
    setOverrideEnabled(existing && existing.isEnabled !== null ? String(existing.isEnabled) : '');
    setOverrideAvailable(
      existing && existing.isAvailable !== null ? String(existing.isAvailable) : '',
    );
    setOverrideSoldOut(existing && existing.isSoldOut !== null ? String(existing.isSoldOut) : '');
  }, [detail, overrideOutletId]);

  async function handleCreateItem(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const priceMinor = parseMajorToMinor(priceMajor);
    if (priceMinor === null) {
      setError('Enter a valid non-negative price.');
      return;
    }

    const parsed = createMenuItemSchema.safeParse({
      name,
      slug,
      description: description || undefined,
      imageUrl: imageUrl || undefined,
      basePriceMinor: priceMinor,
      currency,
      taxRateBps: Number.parseInt(taxBps || '0', 10),
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setCreating(true);
    try {
      await adminApi.createMenuItem(accessToken, organizationId, parsed.data);
      setName('');
      setSlug('');
      setDescription('');
      setImageUrl('');
      setPriceMajor('');
      setTaxBps('0');
      setCreateOpen(false);
      setSuccess('Menu item created.');
      await loadList();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create menu item.');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleFlag(
    itemId: string,
    payload: { isEnabled?: boolean; isAvailable?: boolean; isSoldOut?: boolean },
  ) {
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.updateItemAvailability(accessToken, organizationId, itemId, payload);
      setSuccess('Item availability updated.');
      await loadList();
      if (expandedItemId === itemId) {
        await loadDetail(itemId);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update availability.');
    }
  }

  async function handleSaveBaseItem(itemId: string) {
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const priceMinor = parseMajorToMinor(editPriceMajor);
    if (priceMinor === null) {
      setError('Enter a valid non-negative base price.');
      return;
    }

    const parsed = updateMenuItemSchema.safeParse({
      name: editName,
      description: editDesc || null,
      imageUrl: editImageUrl || null,
      basePriceMinor: priceMinor,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    try {
      await adminApi.updateMenuItem(accessToken, organizationId, itemId, parsed.data);
      setSuccess('Menu item updated.');
      await Promise.all([loadList(), loadDetail(itemId)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update item.');
    }
  }

  async function handleDeleteItem(itemId: string, itemName: string) {
    if (!accessToken || !organizationId) return;
    if (!window.confirm(`Delete "${itemName}" from catalog?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.deleteMenuItem(accessToken, organizationId, itemId);
      if (expandedItemId === itemId) {
        setExpandedItemId(null);
        setDetail(null);
      }
      setSuccess(`Deleted "${itemName}".`);
      await loadList();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete item.');
    }
  }

  async function handleAddVariant(event: FormEvent, itemId: string) {
    event.preventDefault();
    if (!accessToken || !organizationId) return;
    setError(null);
    setSuccess(null);

    const priceMinor = parseMajorToMinor(variantPriceMajor);
    if (priceMinor === null) {
      setError('Enter a valid non-negative variant price.');
      return;
    }

    const parsed = createItemVariantSchema.safeParse({
      name: variantName,
      sku: variantSku || undefined,
      priceMinor,
      isDefault: variantDefault,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    try {
      await adminApi.createVariant(accessToken, organizationId, itemId, parsed.data);
      setVariantName('');
      setVariantSku('');
      setVariantPriceMajor('');
      setVariantDefault(false);
      setSuccess('Variant added.');
      await loadDetail(itemId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add variant.');
    }
  }

  async function handleAttachModifierGroup(itemId: string) {
    if (!accessToken || !organizationId || !selectedGroupId) return;
    setError(null);
    setSuccess(null);
    const parsed = attachModifierGroupSchema.safeParse({
      modifierGroupId: selectedGroupId,
      displayOrder: detail?.modifierGroups.length ?? 0,
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }
    try {
      await adminApi.attachModifierGroupToItem(accessToken, organizationId, itemId, parsed.data);
      setSelectedGroupId('');
      setSuccess('Modifier group attached.');
      await loadDetail(itemId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to attach modifier group.');
    }
  }

  async function handleSaveOverride(itemId: string) {
    if (!accessToken || !organizationId || !overrideOutletId) return;
    setError(null);
    setSuccess(null);

    const priceMinor =
      overridePriceMajor.trim() === '' ? null : parseMajorToMinor(overridePriceMajor);
    if (overridePriceMajor.trim() !== '' && priceMinor === null) {
      setError('Enter a valid non-negative override price.');
      return;
    }

    const parsed = upsertOutletItemOverrideSchema.safeParse({
      priceMinor,
      isEnabled: overrideEnabled === '' ? null : overrideEnabled === 'true',
      isAvailable: overrideAvailable === '' ? null : overrideAvailable === 'true',
      isSoldOut: overrideSoldOut === '' ? null : overrideSoldOut === 'true',
    });
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    try {
      await adminApi.upsertOutletItemOverride(
        accessToken,
        organizationId,
        overrideOutletId,
        itemId,
        parsed.data,
      );
      setSuccess('Outlet-specific pricing & availability saved.');
      await Promise.all([loadList(), loadDetail(itemId)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save outlet override.');
    }
  }

  async function handleClearOverride(itemId: string) {
    if (!accessToken || !organizationId || !overrideOutletId) return;
    setError(null);
    setSuccess(null);
    try {
      await adminApi.deleteOutletItemOverride(
        accessToken,
        organizationId,
        overrideOutletId,
        itemId,
      );
      setSuccess('Outlet override cleared.');
      await Promise.all([loadList(), loadDetail(itemId)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to clear override.');
    }
  }

  return (
    <>
      <PageHeader
        title="Menu Items"
        subtitle="Manage catalog items, variants, modifier groups, sold-out status, and outlet-specific pricing."
        action={
          organizationId ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setCreateOpen((open) => !open)}
            >
              {createOpen ? 'Close Form' : 'New Menu Item'}
            </button>
          ) : undefined
        }
      />

      {!organizationId ? (
        <div className="card">
          <EmptyState
            title="No organization selected"
            description="Select an organization on the Overview page to manage menu items."
          />
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} onRetry={() => void loadList()} /> : null}
      {success ? (
        <div className="banner banner-success" role="status">
          <span>{success}</span>
        </div>
      ) : null}

      {createOpen && organizationId ? (
        <section className="card" style={{ marginBottom: 20 }}>
          <div className="card-header">
            <h2 className="card-title">Create Menu Item</h2>
          </div>
          <div className="card-body">
            <form onSubmit={handleCreateItem} className="form-grid">
              <div className="field">
                <label className="label" htmlFor="item-name">
                  Item Name
                </label>
                <input
                  id="item-name"
                  className="input"
                  placeholder="Margherita Pizza"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="item-slug">
                  Slug
                </label>
                <input
                  id="item-slug"
                  className="input mono"
                  placeholder="margherita-pizza"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="item-price">
                  Base Price (e.g. 12.50)
                </label>
                <input
                  id="item-price"
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={priceMajor}
                  onChange={(e) => setPriceMajor(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="item-currency">
                  Currency & Tax (bps)
                </label>
                <div className="toolbar" style={{ flexWrap: 'nowrap' }}>
                  <input
                    id="item-currency"
                    className="input mono"
                    maxLength={3}
                    style={{ maxWidth: 90 }}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                    required
                  />
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="10000"
                    placeholder="500 = 5%"
                    value={taxBps}
                    onChange={(e) => setTaxBps(e.target.value)}
                  />
                </div>
              </div>
              <div className="field field-full">
                <label className="label" htmlFor="item-image">
                  Image URL (optional)
                </label>
                <input
                  id="item-image"
                  className="input"
                  placeholder="https://..."
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                />
              </div>
              <div className="field field-full">
                <label className="label" htmlFor="item-desc">
                  Description (optional)
                </label>
                <input
                  id="item-desc"
                  className="input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="field-full">
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? 'Creating…' : 'Create Item'}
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
                style={{ maxWidth: 260 }}
                placeholder="Search items…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="select"
                style={{ maxWidth: 160 }}
                value={enabledFilter}
                onChange={(e) => setEnabledFilter(e.target.value)}
              >
                <option value="">All items</option>
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </select>
              <select
                className="select"
                style={{ maxWidth: 220 }}
                value={previewOutletId}
                onChange={(e) => setPreviewOutletId(e.target.value)}
              >
                <option value="">Base catalog pricing</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    Preview outlet: {o.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && items.length === 0 ? (
            <LoadingState message="Loading menu items…" />
          ) : items.length === 0 ? (
            <EmptyState
              title="No menu items found"
              description="Create your first menu item to start building menus."
            />
          ) : (
            <div>
              {items.map((item) => {
                const isExpanded = expandedItemId === item.id;
                const eff = item.effective;
                return (
                  <div key={item.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        padding: '14px 20px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt={item.name} className="item-thumb" />
                        ) : null}
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {item.name}{' '}
                            <span
                              className="mono"
                              style={{ color: 'var(--text-muted)', fontWeight: 400 }}
                            >
                              ({item.slug})
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {eff ? (
                              <>
                                <strong>{formatMoney(eff.priceMinor, item.currency)}</strong>
                                {eff.hasOutletOverride
                                  ? ` (base ${formatMoney(item.basePriceMinor, item.currency)})`
                                  : ''}
                              </>
                            ) : (
                              formatMoney(item.basePriceMinor, item.currency)
                            )}
                            {item.description ? ` · ${item.description}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="toolbar">
                        <StatusBadge
                          status={(eff?.isEnabled ?? item.isEnabled) ? 'active' : 'inactive'}
                        />
                        {(eff?.isSoldOut ?? item.isSoldOut) ? (
                          <span className="badge badge-danger">Sold out</span>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            void handleToggleFlag(item.id, { isSoldOut: !item.isSoldOut })
                          }
                        >
                          {item.isSoldOut ? 'Mark In Stock' : 'Mark Sold Out'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            void handleToggleFlag(item.id, { isEnabled: !item.isEnabled })
                          }
                        >
                          {item.isEnabled ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            if (isExpanded) {
                              setExpandedItemId(null);
                              setDetail(null);
                            } else {
                              setExpandedItemId(item.id);
                              void loadDetail(item.id);
                            }
                          }}
                        >
                          {isExpanded ? 'Close' : 'Manage'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => void handleDeleteItem(item.id, item.name)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    {isExpanded ? (
                      <div className="detail-panel">
                        {loadingDetail && detail?.id !== item.id ? (
                          <p className="state-text">Loading item configuration…</p>
                        ) : detail?.id === item.id ? (
                          <>
                            {/* Base details */}
                            <div className="card">
                              <div className="card-header">
                                <h3 className="card-title">Edit Item Details</h3>
                              </div>
                              <div className="card-body">
                                <div className="form-grid">
                                  <div className="field">
                                    <label className="label">Name</label>
                                    <input
                                      className="input"
                                      value={editName}
                                      onChange={(e) => setEditName(e.target.value)}
                                    />
                                  </div>
                                  <div className="field">
                                    <label className="label">Base Price ({detail.currency})</label>
                                    <input
                                      className="input"
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={editPriceMajor}
                                      onChange={(e) => setEditPriceMajor(e.target.value)}
                                    />
                                  </div>
                                  <div className="field field-full">
                                    <label className="label">Image URL</label>
                                    <input
                                      className="input"
                                      value={editImageUrl}
                                      onChange={(e) => setEditImageUrl(e.target.value)}
                                    />
                                  </div>
                                  <div className="field field-full">
                                    <label className="label">Description</label>
                                    <input
                                      className="input"
                                      value={editDesc}
                                      onChange={(e) => setEditDesc(e.target.value)}
                                    />
                                  </div>
                                  <div className="field-full">
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => void handleSaveBaseItem(detail.id)}
                                    >
                                      Save Details
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="two-col-grid">
                              {/* Variants */}
                              <div className="card">
                                <div className="card-header">
                                  <h3 className="card-title">
                                    Variants & Sizes ({detail.variants.length})
                                  </h3>
                                </div>
                                <div className="card-body" style={{ display: 'grid', gap: 12 }}>
                                  {detail.variants.map((v) => (
                                    <div key={v.id} className="drag-row">
                                      <div>
                                        <div style={{ fontWeight: 550 }}>
                                          {v.name}{' '}
                                          {v.isDefault ? (
                                            <span className="badge badge-success">Default</span>
                                          ) : null}
                                        </div>
                                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                          {formatMoney(v.priceMinor, detail.currency)}
                                          {v.sku ? ` · SKU: ${v.sku}` : ''}
                                        </div>
                                      </div>
                                      <div className="toolbar">
                                        {!v.isDefault ? (
                                          <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={() =>
                                              void adminApi
                                                .updateVariant(
                                                  accessToken!,
                                                  organizationId,
                                                  detail.id,
                                                  v.id,
                                                  { isDefault: true },
                                                )
                                                .then(() => loadDetail(detail.id))
                                            }
                                          >
                                            Set Default
                                          </button>
                                        ) : null}
                                        <button
                                          type="button"
                                          className="btn btn-danger btn-sm"
                                          onClick={() =>
                                            void adminApi
                                              .deleteVariant(
                                                accessToken!,
                                                organizationId,
                                                detail.id,
                                                v.id,
                                              )
                                              .then(() => loadDetail(detail.id))
                                          }
                                        >
                                          Delete
                                        </button>
                                      </div>
                                    </div>
                                  ))}

                                  <form
                                    onSubmit={(e) => void handleAddVariant(e, detail.id)}
                                    className="form-grid"
                                  >
                                    <input
                                      className="input"
                                      placeholder="Variant (e.g. Large)"
                                      value={variantName}
                                      onChange={(e) => setVariantName(e.target.value)}
                                      required
                                    />
                                    <input
                                      className="input"
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      placeholder="Price"
                                      value={variantPriceMajor}
                                      onChange={(e) => setVariantPriceMajor(e.target.value)}
                                      required
                                    />
                                    <input
                                      className="input mono"
                                      placeholder="SKU (optional)"
                                      value={variantSku}
                                      onChange={(e) => setVariantSku(e.target.value)}
                                    />
                                    <label
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        fontSize: 13,
                                      }}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={variantDefault}
                                        onChange={(e) => setVariantDefault(e.target.checked)}
                                      />
                                      Default size
                                    </label>
                                    <div className="field-full">
                                      <button type="submit" className="btn btn-secondary btn-sm">
                                        Add Variant
                                      </button>
                                    </div>
                                  </form>
                                </div>
                              </div>

                              {/* Modifier Groups & Outlet Overrides */}
                              <div style={{ display: 'grid', gap: 16 }}>
                                <div className="card">
                                  <div className="card-header">
                                    <h3 className="card-title">
                                      Modifier Groups ({detail.modifierGroups.length})
                                    </h3>
                                  </div>
                                  <div className="card-body" style={{ display: 'grid', gap: 10 }}>
                                    {detail.modifierGroups.map((g) => (
                                      <div key={g.id} className="drag-row">
                                        <span style={{ fontWeight: 550 }}>{g.name}</span>
                                        <button
                                          type="button"
                                          className="btn btn-danger btn-sm"
                                          onClick={() =>
                                            void adminApi
                                              .detachModifierGroupFromItem(
                                                accessToken!,
                                                organizationId,
                                                detail.id,
                                                g.id,
                                              )
                                              .then(() => loadDetail(detail.id))
                                          }
                                        >
                                          Detach
                                        </button>
                                      </div>
                                    ))}
                                    <div className="toolbar">
                                      <select
                                        className="select"
                                        style={{ flex: 1 }}
                                        value={selectedGroupId}
                                        onChange={(e) => setSelectedGroupId(e.target.value)}
                                      >
                                        <option value="">Select modifier group…</option>
                                        {modifierGroups.map((g) => (
                                          <option key={g.id} value={g.id}>
                                            {g.name}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        disabled={!selectedGroupId}
                                        onClick={() => void handleAttachModifierGroup(detail.id)}
                                      >
                                        Attach
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                <div className="card">
                                  <div className="card-header">
                                    <h3 className="card-title">Outlet-Specific Pricing</h3>
                                  </div>
                                  <div className="card-body" style={{ display: 'grid', gap: 10 }}>
                                    <select
                                      className="select"
                                      value={overrideOutletId}
                                      onChange={(e) => setOverrideOutletId(e.target.value)}
                                    >
                                      {outlets.map((o) => (
                                        <option key={o.id} value={o.id}>
                                          {o.name} ({o.code})
                                        </option>
                                      ))}
                                    </select>
                                    <div className="form-grid">
                                      <div className="field">
                                        <label className="label">Override Price</label>
                                        <input
                                          className="input"
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          placeholder="Use base price"
                                          value={overridePriceMajor}
                                          onChange={(e) => setOverridePriceMajor(e.target.value)}
                                        />
                                      </div>
                                      <div className="field">
                                        <label className="label">Sold Out</label>
                                        <select
                                          className="select"
                                          value={overrideSoldOut}
                                          onChange={(e) => setOverrideSoldOut(e.target.value)}
                                        >
                                          <option value="">Inherit</option>
                                          <option value="true">Sold out</option>
                                          <option value="false">In stock</option>
                                        </select>
                                      </div>
                                      <div className="field">
                                        <label className="label">Enabled</label>
                                        <select
                                          className="select"
                                          value={overrideEnabled}
                                          onChange={(e) => setOverrideEnabled(e.target.value)}
                                        >
                                          <option value="">Inherit</option>
                                          <option value="true">Enabled</option>
                                          <option value="false">Disabled</option>
                                        </select>
                                      </div>
                                      <div className="field">
                                        <label className="label">Available</label>
                                        <select
                                          className="select"
                                          value={overrideAvailable}
                                          onChange={(e) => setOverrideAvailable(e.target.value)}
                                        >
                                          <option value="">Inherit</option>
                                          <option value="true">Available</option>
                                          <option value="false">Unavailable</option>
                                        </select>
                                      </div>
                                    </div>
                                    <div className="toolbar">
                                      <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        onClick={() => void handleSaveOverride(detail.id)}
                                      >
                                        Save Override
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => void handleClearOverride(detail.id)}
                                      >
                                        Clear Override
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}
    </>
  );
}

export default function MenuItemsPage() {
  return (
    <AppShell>
      <MenuItemsContent />
    </AppShell>
  );
}
