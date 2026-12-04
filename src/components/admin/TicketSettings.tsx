"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { DataState } from "@/components/ui/data-state";
import { apiFetch, ApiError, getApiBaseUrl } from "@/lib/api";
import { fetchCategories, type CategoryRow } from "@/lib/productCategories";
import {
  DEFAULT_TICKET_SETTINGS,
  buildTicketGroups,
  coveredByCategory,
  coveredByParent,
  sameTicketSettings,
  toggleId,
  type ReadyItemsMode,
  type TicketProduct,
  type TicketSettings as Settings,
} from "@/lib/ticketSettings";
import { useAppStore } from "@/store";
import { groupLabel, useTranslation, type MessageKey } from "@/i18n";
import { cn } from "@/lib/utils";

const MODES: { id: ReadyItemsMode; titleKey: MessageKey; hintKey: MessageKey }[] = [
  {
    id: "separate",
    titleKey: "manage.ticket.mode.separate",
    hintKey: "manage.ticket.mode.separateHint",
  },
  {
    id: "skip",
    titleKey: "manage.ticket.mode.skip",
    hintKey: "manage.ticket.mode.skipHint",
  },
];

/**
 * What the paper looks like in each mode. The ticket itself is always printed
 * in English (like option names), so the sample is too.
 */
function TicketPreview({ mode }: { mode: ReadyItemsMode }) {
  const { t } = useTranslation();
  return (
    <figure className="w-full max-w-[260px] flex-none">
      <div
        aria-hidden
        className="rounded-md border border-line bg-white px-4 py-3 font-mono text-[12px] leading-[1.45] text-neutral-900 shadow-sm"
      >
        <div className="text-center text-[17px] font-bold">#12 Anna</div>
        <div className="text-neutral-500">--------------------------</div>
        {mode === "separate" && (
          <div className="mb-0.5 inline-block bg-neutral-900 px-1 font-bold text-white">
            TO MAKE
          </div>
        )}
        <div className="text-[15px] font-bold leading-tight">2x Latte</div>
        <div className="pl-3">Size: Large</div>
        <div className="pl-3">Oat milk</div>
        {mode === "separate" && (
          <>
            <div className="mb-0.5 mt-2 inline-block bg-neutral-900 px-1 font-bold text-white">
              READY - JUST HAND OVER
            </div>
            <div>1x Water</div>
            <div>1x Cheesecake</div>
          </>
        )}
        <div className="text-neutral-500">--------------------------</div>
      </div>
      <figcaption className="mt-1.5 text-xs text-muted-foreground">
        {t("manage.ticket.previewCaption")}
      </figcaption>
    </figure>
  );
}

export function TicketSettings() {
  const { t } = useTranslation();
  const storeProducts = useAppStore((state) => state.products);
  const loadProducts = useAppStore((state) => state.loadProducts);

  const [saved, setSaved] = useState<Settings>(DEFAULT_TICKET_SETTINGS);
  const [draft, setDraft] = useState<Settings>(DEFAULT_TICKET_SETTINGS);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [settings, rows] = await Promise.all([
        apiFetch<Settings>("/api/settings/ticket", { auth: true }),
        fetchCategories(getApiBaseUrl(), true),
        loadProducts(),
      ]);
      const value = { ...DEFAULT_TICKET_SETTINGS, ...settings };
      setSaved(value);
      setDraft(value);
      setCategories(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("manage.ticket.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [loadProducts, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const products = useMemo<TicketProduct[]>(
    () =>
      storeProducts
        .map((p) => ({
          id: Number(p.id),
          name: p.name,
          categoryId: p.categoryId ?? null,
        }))
        .filter((p) => Number.isInteger(p.id) && p.id > 0),
    [storeProducts],
  );
  const groups = useMemo(
    () => buildTicketGroups(categories, products),
    [categories, products],
  );

  const readyCount = useMemo(
    () =>
      products.filter(
        (p) =>
          draft.productIds.includes(p.id) || coveredByCategory(p, categories, draft),
      ).length,
    [products, categories, draft],
  );

  const dirty = !sameTicketSettings(saved, draft);

  const save = async () => {
    setSaving(true);
    try {
      const next = await apiFetch<Settings>("/api/settings/ticket", {
        method: "PUT",
        body: draft,
        auth: true,
      });
      setSaved(next);
      setDraft(next);
      toast.success(t("manage.ticket.saved"));
    } catch (err) {
      toast.error(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : t("manage.ticket.saveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pb-24">
      <div className="mb-4">
        <h2 className="mb-1 text-xl font-extrabold">{t("manage.ticket.title")}</h2>
        <p className="max-w-[640px] text-sm leading-relaxed text-muted-foreground">
          {t("manage.ticket.subtitle")}
        </p>
      </div>

      <DataState loading={loading} error={error} isEmpty={false}>
        <div className="flex flex-col gap-5">
          <section className="rounded-card border border-line bg-surface p-5 sm:p-6">
            <h3 className="text-base font-extrabold">{t("manage.ticket.modeTitle")}</h3>
            <div className="mt-4 flex flex-col gap-5 md:flex-row md:items-start">
              <div
                role="radiogroup"
                aria-label={t("manage.ticket.modeTitle")}
                className="flex min-w-0 flex-1 flex-col gap-2.5"
              >
                {MODES.map((mode) => {
                  const on = draft.readyItems === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setDraft((d) => ({ ...d, readyItems: mode.id }))}
                      className={cn(
                        "press flex w-full items-start gap-3 rounded-xl border p-4 text-left",
                        on
                          ? "border-primary bg-ac-soft"
                          : "border-line hover:bg-ink/5",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full border-2",
                          on ? "border-primary" : "border-line",
                        )}
                      >
                        {on && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-bold">{t(mode.titleKey)}</span>
                        <span className="mt-0.5 block text-sm text-muted-foreground">
                          {t(mode.hintKey)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <TicketPreview mode={draft.readyItems} />
            </div>
          </section>

          <section className="rounded-card border border-line bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-extrabold">{t("manage.ticket.readyTitle")}</h3>
              <span className="text-sm text-muted-foreground">
                {t("manage.ticket.readyCount", { count: readyCount })}
              </span>
            </div>
            <p className="mt-1 max-w-[640px] text-sm text-muted-foreground">
              {t("manage.ticket.readyHint")}
            </p>

            {groups.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                {t("manage.ticket.noProducts")}
              </p>
            ) : (
              <ul className="mt-4 flex flex-col gap-3">
                {groups.map(({ category, depth, products: rows }) => {
                  const inherited = coveredByParent(category, draft);
                  const categoryOn = inherited || draft.categoryIds.includes(category.id);
                  const categoryBoxId = `ticket-cat-${category.id}`;
                  return (
                    <li
                      key={category.id}
                      className={cn(
                        "rounded-xl border border-line",
                        depth === 1 && "ml-4 sm:ml-6",
                      )}
                    >
                      <label
                        htmlFor={categoryBoxId}
                        className={cn(
                          "flex min-h-[48px] cursor-pointer items-center gap-3 rounded-t-xl px-4 py-2",
                          categoryOn ? "bg-ac-soft" : "bg-ink/[0.03]",
                          inherited && "cursor-default",
                          rows.length === 0 && "rounded-b-xl",
                        )}
                      >
                        <Checkbox
                          id={categoryBoxId}
                          checked={categoryOn}
                          disabled={inherited}
                          onCheckedChange={(v) =>
                            setDraft((d) => ({
                              ...d,
                              categoryIds: toggleId(d.categoryIds, category.id, v === true),
                            }))
                          }
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold">
                            {groupLabel(category.name, t)}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {inherited
                              ? t("manage.ticket.includedWithParent")
                              : t("manage.ticket.wholeCategory")}
                          </span>
                        </span>
                      </label>
                      {rows.length > 0 && (
                        <ul className="grid grid-cols-1 gap-x-4 px-4 py-2 sm:grid-cols-2">
                          {rows.map((product) => {
                            const viaCategory = coveredByCategory(product, categories, draft);
                            const on = viaCategory || draft.productIds.includes(product.id);
                            const boxId = `ticket-product-${product.id}`;
                            return (
                              <li key={product.id}>
                                <label
                                  htmlFor={boxId}
                                  className={cn(
                                    "flex min-h-[44px] items-center gap-3 text-sm",
                                    viaCategory
                                      ? "cursor-default text-muted-foreground"
                                      : "cursor-pointer",
                                  )}
                                >
                                  <Checkbox
                                    id={boxId}
                                    checked={on}
                                    disabled={viaCategory}
                                    onCheckedChange={(v) =>
                                      setDraft((d) => ({
                                        ...d,
                                        productIds: toggleId(d.productIds, product.id, v === true),
                                      }))
                                    }
                                  />
                                  <span className="min-w-0 truncate">{product.name}</span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="sticky bottom-4 z-10 mt-5 flex flex-wrap items-center justify-end gap-2.5 rounded-card border border-line bg-surface/95 p-3 shadow-sm backdrop-blur">
          {dirty && (
            <span className="mr-auto text-sm text-muted-foreground">
              {t("manage.ticket.unsaved")}
            </span>
          )}
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={() => setDraft(saved)}
            className="press min-h-[46px] rounded-ctl border border-line bg-surface px-5 text-[15px] font-semibold hover:bg-ink/5 disabled:opacity-50"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={() => void save()}
            className="press min-h-[46px] rounded-ctl bg-primary px-5 text-[15px] font-bold text-primary-foreground hover:bg-ac-dark disabled:opacity-50"
          >
            {saving ? t("common.saving") : t("common.saveChanges")}
          </button>
        </div>
      </DataState>
    </div>
  );
}
