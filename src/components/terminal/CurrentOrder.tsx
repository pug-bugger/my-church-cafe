"use client";

import { useAppStore } from "@/store";
import { Input } from "@/components/ui/input";
import { ConfirmCard } from "@/components/ui/confirm-card";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Pencil, PencilLine, Send, Trash2, UserRoundX, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useTranslation } from "@/i18n";
import { formatPrice } from "@/lib/format";
import { describeSelectedOptions, lineUnitPrice } from "@/lib/drinkOptions";
import { getLocalizedName } from "@/lib/productName";
import { useProductLanguage } from "@/context/ProductLanguageContext";
import { ProductSheet } from "@/components/terminal/ProductSheet";
import { CustomerNameInput } from "@/components/terminal/CustomerNameInput";

/**
 * The counter's running order: a sticky panel beside the picker on desktop,
 * stacked underneath it on phones and tablets.
 */
export function CurrentOrder() {
  const { t } = useTranslation();
  const { primaryLang } = useProductLanguage();
  const draftItems = useAppStore((state) => state.draftItems);
  // Every category is orderable, meals and "Other" included — the terminal used
  // to see only drinks and desserts because the store held just those two.
  const orderableProducts = useAppStore((state) => state.products);
  const removeDraftItem = useAppStore((state) => state.removeDraftItem);
  const clearDraft = useAppStore((state) => state.clearDraft);
  const editingOrder = useAppStore((state) => state.editingOrder);
  const saveEditedOrderApi = useAppStore((state) => state.saveEditedOrderApi);
  const router = useRouter();
  const [products, setProducts] = useState<
    { id: number; name: string | null }[]
  >([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderComment, setOrderComment] = useState("");
  const [customerName, setCustomerName] = useState("");
  /** The draft line open in the edit sheet, if any. */
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  /** The "send without a name?" question is open. */
  const [askNoName, setAskNoName] = useState(false);
  /** Set when the barista chose to go ahead, so the name field isn't refocused. */
  const continuingRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const apiUrl = useMemo(() => process.env.NEXT_PUBLIC_API_URL, []);

  const getProductById = (id: string) =>
    orderableProducts.find((d) => d.id === id);

  const total = draftItems.reduce((sum, item) => {
    const product = getProductById(item.drinkId);
    if (!product) return sum;
    // Option surcharges are part of the line, exactly as the server bills it.
    const unit = lineUnitPrice(
      product.price,
      product.availableOptions,
      item.selectedOptions
    );
    return sum + unit * item.quantity;
  }, 0);

  const itemCount = draftItems.reduce((sum, item) => sum + item.quantity, 0);

  // Clearing the draft clears what was typed about it — except while an order
  // is being edited, where taking every line off must not lose its name.
  useEffect(() => {
    if (draftItems.length === 0 && !editingOrder) {
      setOrderComment("");
      setCustomerName("");
    }
  }, [draftItems.length, editingOrder]);

  // An order reopened for editing brings its name and note with it.
  const editingId = editingOrder?.id;
  useEffect(() => {
    if (editingId == null) return;
    const order = useAppStore.getState().editingOrder;
    setCustomerName(order?.customerName ?? "");
    setOrderComment(order?.comment ?? "");
  }, [editingId]);

  useEffect(() => {
    if (!apiUrl) return;
    let isActive = true;
    const loadProducts = async () => {
      try {
        const data = await apiFetch<{ id: number; name: string | null }[]>(
          "/api/products",
          { auth: false }
        );
        if (isActive) {
          setProducts(
            Array.isArray(data)
              ? data.map((item) => ({ id: item.id, name: item.name }))
              : []
          );
        }
      } catch (_err) {
        if (isActive) {
          setProducts([]);
        }
      }
    };
    loadProducts();
    return () => {
      isActive = false;
    };
  }, [apiUrl]);

  const resolveProductId = (drinkId: string) => {
    const drink = getProductById(drinkId);
    if (!drink) return null;
    const normalized = (value?: string) => (value || "").trim().toLowerCase();
    const byId =
      Number.isFinite(Number(drink.id)) &&
      products.find((item) => item.id === Number(drink.id));
    if (byId) return byId.id;
    const byName = products.find(
      (item) =>
        normalized(item.name ?? "") === normalized(drink.name) ||
        normalized(item.name ?? "") === normalized(drink.secondaryName)
    );
    return byName?.id ?? null;
  };

  const handleConfirmOrder = async () => {
    if (draftItems.length === 0) return;

    const orderItemsPayload = draftItems.map((item) => ({
      quantity: item.quantity,
      productId: resolveProductId(item.drinkId),
      selectedOptions: item.selectedOptions,
      comment: item.comment || null,
    }));
    const missing = orderItemsPayload.find((item) => !item.productId);
    if (missing) {
      toast.error(t("terminal.unmatchedItems"));
      return;
    }

    setIsSubmitting(true);
    if (editingOrder) {
      try {
        await saveEditedOrderApi({
          items: orderItemsPayload.map((item) => ({
            ...item,
            productId: Number(item.productId),
          })),
          customerName: customerName.trim() || null,
          comment: orderComment.trim() || null,
        });
        toast.success(t("terminal.orderUpdated"));
        // Back to the queue the edit was started from.
        router.push("/barista");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("errors.updateOrder"));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }
    try {
      await apiFetch("/api/orders", {
        method: "POST",
        auth: true,
        authError: t("errors.loginRequiredToOrder"),
        body: {
          order: {
            comment: orderComment.trim() || null,
            customer_name: customerName.trim() || null,
            order_items: orderItemsPayload,
          },
        },
      });
      clearDraft();
      toast.success(t("terminal.orderSent"));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("errors.placeOrder");
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * An order without a name shows only its number on the pickup board, which
   * the customer can't match to themselves — so ask before sending (or saving)
   * one, as the mobile terminal does.
   */
  const confirmAndSend = () => {
    if (draftItems.length === 0 || isSubmitting) return;
    if (customerName.trim()) {
      void handleConfirmOrder();
      return;
    }
    continuingRef.current = false;
    setAskNoName(true);
  };

  const isEmpty = draftItems.length === 0;
  const editingItem = editingLineId
    ? draftItems.find((item) => item.id === editingLineId) ?? null
    : null;
  const editingProduct = editingItem
    ? getProductById(editingItem.drinkId) ?? null
    : null;

  return (
    <aside
      className={`flex max-h-[calc(100dvh-8.5rem)] flex-col overflow-hidden rounded-card border bg-surface shadow-card ${
        editingOrder ? "border-warn" : "border-line"
      }`}
    >
      {editingOrder ? (
        <div className="flex items-start gap-3 bg-warn-soft px-5 py-3 text-warn">
          <PencilLine className="mt-0.5 h-5 w-5 flex-none" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-extrabold">
              {t("terminal.editingOrder", { name: editingOrder.title })}
            </div>
            <div className="text-[13px] leading-snug opacity-90">
              {t("terminal.editingOrderHint")}
            </div>
          </div>
        </div>
      ) : null}
      <div className="px-5 pb-3 pt-5">
        <div className="flex items-baseline justify-between gap-2.5">
          <h3 className="text-lg font-extrabold tracking-[-0.01em]">
            {t("terminal.currentOrder")}
          </h3>
          <span className="num text-[13px] text-muted-foreground">
            {itemCount === 0
              ? t("common.empty")
              : t("common.itemCount", { count: itemCount })}
          </span>
        </div>
      </div>

      <div className="scroll min-h-[120px] flex-1 px-5">
        {isEmpty ? (
          <p className="my-2 text-sm leading-relaxed text-muted-foreground">
            {t("terminal.emptyHint")}
          </p>
        ) : (
          <ul className="flex flex-col gap-3.5">
            {draftItems.map((item) => {
              const drink = getProductById(item.drinkId);
              if (!drink) return null;
              const summary = describeSelectedOptions(
                drink.availableOptions,
                item.selectedOptions,
                primaryLang
              );
              const detail = [summary, item.comment]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={item.id} className="enter flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-bold">
                      {getLocalizedName(drink, primaryLang)}{" "}
                      <span className="num text-primary">×{item.quantity}</span>
                    </div>
                    {detail ? (
                      <div className="text-[13px] leading-snug text-muted-foreground">
                        {detail}
                      </div>
                    ) : null}
                  </div>
                  <span className="num whitespace-nowrap text-base font-semibold">
                    {formatPrice(
                      lineUnitPrice(
                        drink.price,
                        drink.availableOptions,
                        item.selectedOptions
                      ) * item.quantity
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingLineId(item.id)}
                    aria-label={t("terminal.editNamed", { name: drink.name })}
                    title={t("terminal.editItem")}
                    className="press -mr-2 flex h-11 w-11 flex-none items-center justify-center rounded-[14px] text-muted-foreground hover:bg-ink/5"
                  >
                    <Pencil className="h-[17px] w-[17px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeDraftItem(item.id)}
                    aria-label={t("terminal.removeNamed", {
                      name: drink.name,
                    })}
                    title={t("terminal.removeFromOrder")}
                    className="press flex h-11 w-11 flex-none items-center justify-center rounded-[14px] text-muted-foreground hover:bg-ink/5"
                  >
                    <X className="h-[18px] w-[18px]" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-line bg-surface-sunken px-5 pb-5 pt-4">
        <CustomerNameInput
          value={customerName}
          onChange={setCustomerName}
          inputRef={nameInputRef}
        />
        <Input
          placeholder={t("terminal.noteForBarista")}
          value={orderComment}
          onChange={(e) => setOrderComment(e.target.value)}
          aria-label={t("terminal.noteForBarista")}
        />
        <div className="flex items-baseline justify-between pt-0.5">
          <span className="text-[13px] text-muted-foreground">
            {t("common.total")}
          </span>
          <span className="num text-3xl font-extrabold tracking-[-0.02em]">
            {formatPrice(total)}
          </span>
        </div>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={clearDraft}
            // While editing it is the way out, so it stays usable with no lines.
            disabled={isEmpty && !editingOrder}
            aria-label={
              editingOrder ? t("terminal.discardChanges") : t("terminal.clearOrder")
            }
            title={
              editingOrder
                ? t("terminal.discardChanges")
                : t("terminal.clearOrderTooltip")
            }
            className="press flex min-h-14 w-14 flex-none items-center justify-center rounded-ctl border border-line bg-surface text-muted-foreground hover:bg-ink/5 disabled:pointer-events-none disabled:opacity-50"
          >
            <Trash2 className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={confirmAndSend}
            disabled={isEmpty || isSubmitting}
            className="press min-h-14 flex-1 rounded-ctl bg-primary text-[17px] font-bold text-primary-foreground hover:bg-ac-dark disabled:pointer-events-none disabled:bg-ac-mid"
          >
            {editingOrder
              ? isSubmitting
                ? t("terminal.saving")
                : t("terminal.saveChanges")
              : isSubmitting
                ? t("terminal.sending")
                : t("terminal.sendToBarista")}
          </button>
        </div>
      </div>

      <ProductSheet
        product={editingProduct}
        editing={editingItem}
        onClose={() => setEditingLineId(null)}
      />

      <ConfirmCard
        open={askNoName}
        onOpenChange={setAskNoName}
        tone="warn"
        icon={<UserRoundX />}
        title={t("terminal.noNameConfirm.title")}
        description={t("terminal.noNameConfirm.body")}
        // Going back for the name is the answer we want, so it leads.
        primary={{
          label: t("terminal.noNameConfirm.addName"),
          icon: <PencilLine />,
        }}
        secondary={{
          label: editingOrder
            ? t("terminal.noNameConfirm.saveAnyway")
            : t("terminal.noNameConfirm.sendAnyway"),
          icon: <Send />,
          onSelect: () => {
            continuingRef.current = true;
            void handleConfirmOrder();
          },
        }}
        onCloseAutoFocus={(e) => {
          // "Add a name" (or Esc) lands the cursor in the name field rather
          // than back on the send button.
          if (continuingRef.current) return;
          e.preventDefault();
          nameInputRef.current?.focus();
        }}
      >
        {/* What is about to go out, with the empty name slot made visible. */}
        <div className="flex items-center gap-3.5 rounded-ctl border border-line bg-surface-sunken px-4 py-3.5">
          <div
            aria-hidden
            className="flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-dashed border-warn/60 text-lg font-extrabold text-warn"
          >
            ?
          </div>
          <div className="min-w-0 flex-1 text-left">
            <div className="truncate text-[15px] font-bold italic text-warn">
              {editingOrder
                ? `${editingOrder.title} · ${t("terminal.noNameConfirm.missing")}`
                : t("terminal.noNameConfirm.missing")}
            </div>
            <div className="num text-[13px] text-muted-foreground">
              {t("common.itemCount", { count: itemCount })}
            </div>
          </div>
          <div className="num flex-none text-xl font-extrabold tracking-[-0.02em]">
            {formatPrice(total)}
          </div>
        </div>
      </ConfirmCard>
    </aside>
  );
}
