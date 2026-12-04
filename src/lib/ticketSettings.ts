/**
 * Ticket printing settings: which products the barista never has to make
 * ("ready to serve" — water, juice, cake) and whether the kitchen ticket lists
 * them in a section of their own or leaves them off.
 *
 * The server owns the rule (`src/lib/ticketSettings.js` in the backend): it
 * marks every order line `ready_to_serve`, and the ticket builders read that.
 * This file only shapes the admin screen. Kept in step by hand with the mobile
 * app's `src/lib/ticketSettings.ts`.
 */
import {
  PRODUCT_CATEGORY_ORDER,
  normalizeCategoryName,
  type CategoryRow,
} from "@/lib/productCategories";

export type ReadyItemsMode = "separate" | "skip";

export type TicketSettings = {
  /** "separate": print everything, ready items in their own section. "skip": leave them off. */
  readyItems: ReadyItemsMode;
  /** Whole categories (top-level or a drink subtype) that are ready to serve. */
  categoryIds: number[];
  /** Single products that are ready to serve. */
  productIds: number[];
};

export const DEFAULT_TICKET_SETTINGS: TicketSettings = {
  readyItems: "separate",
  categoryIds: [],
  productIds: [],
};

export type TicketProduct = { id: number; name: string; categoryId: number | null };

/** One block of the checklist: a category, its own products, indented if a subtype. */
export type TicketGroup = {
  category: CategoryRow;
  depth: 0 | 1;
  products: TicketProduct[];
};

const topLevelRank = (name: string) => {
  const rank = PRODUCT_CATEGORY_ORDER.findIndex(
    (c) => normalizeCategoryName(c) === normalizeCategoryName(name),
  );
  return rank === -1 ? PRODUCT_CATEGORY_ORDER.length : rank;
};

/**
 * The checklist, in menu order: each top-level category with its own
 * products, then its subtypes with theirs. Categories with no products under
 * them (at any depth) are left out — there is nothing to tick.
 * Products keep the order they arrive in, which is the menu's running order.
 */
export function buildTicketGroups(
  categories: CategoryRow[],
  products: TicketProduct[],
): TicketGroup[] {
  const productsIn = (id: number) => products.filter((p) => p.categoryId === id);
  const tops = categories
    .filter((c) => c.parent_id == null)
    .sort(
      (a, b) =>
        topLevelRank(a.name) - topLevelRank(b.name) || a.name.localeCompare(b.name),
    );

  const groups: TicketGroup[] = [];
  for (const top of tops) {
    const children = categories
      .filter((c) => c.parent_id === top.id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((category) => ({ category, depth: 1 as const, products: productsIn(category.id) }))
      .filter((g) => g.products.length > 0);
    const own = productsIn(top.id);
    if (!own.length && !children.length) continue;
    groups.push({ category: top, depth: 0, products: own }, ...children);
  }
  return groups;
}

/** Is a category ready to serve because its parent was ticked? */
export function coveredByParent(category: CategoryRow, settings: TicketSettings): boolean {
  return category.parent_id != null && settings.categoryIds.includes(category.parent_id);
}

/** Is a product ready to serve through its category (or that category's parent)? */
export function coveredByCategory(
  product: TicketProduct,
  categories: CategoryRow[],
  settings: TicketSettings,
): boolean {
  if (product.categoryId == null) return false;
  if (settings.categoryIds.includes(product.categoryId)) return true;
  const category = categories.find((c) => c.id === product.categoryId);
  return category ? coveredByParent(category, settings) : false;
}

/** Add or remove one id, returning a new sorted list. */
export function toggleId(ids: number[], id: number, on: boolean): number[] {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return [...next].sort((a, b) => a - b);
}

/** Same settings? Used to enable Save only when something changed. */
export function sameTicketSettings(a: TicketSettings, b: TicketSettings): boolean {
  const key = (ids: number[]) => [...ids].sort((p, q) => p - q).join(",");
  const sameIds = (x: number[], y: number[]) => key(x) === key(y);
  return (
    a.readyItems === b.readyItems &&
    sameIds(a.categoryIds, b.categoryIds) &&
    sameIds(a.productIds, b.productIds)
  );
}
