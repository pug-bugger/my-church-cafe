"use client";

import { useAppStore } from "@/store";
import { useWebSocket } from "@/context/WebSocketContext";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import type { ServerOrder } from "@/types";
import { apiFetch } from "@/lib/api";
import { useTranslation } from "@/i18n";
import { getAuthToken } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { usePresentationMode } from "@/hooks/usePresentationMode";
import { PresentButton } from "@/components/PresentButton";

// Guests have no realtime socket connection (that requires a JWT), and a
// signed-in wall-mounted TV can't be trusted to keep one either — the Samsung
// (Tizen) browser drops it silently. So every board polls on the same short
// interval, and socket events just make an update land sooner.
const POLL_INTERVAL_MS = 5000;

/** Matches Tailwind's `md:` — where the two boards sit side by side. */
const SIDE_BY_SIDE_QUERY = "(min-width: 768px)";
const MIN_BOARD_HEIGHT_PX = 320;

/**
 * Labels start at the list's CSS size (which scales with the screen, so a TV
 * gets very large type) and step down only when they would not otherwise fit.
 */
const MIN_LABEL_FONT_PX = 20;
const LABEL_FONT_STEP_PX = 2;
/**
 * Space between labels, relative to their size so it scales with them. The
 * labels carry a 1.2 line height of their own — a label is clipped to its box
 * for the ellipsis, and a tighter box would cut the tail off a "g" or the dot
 * off an "ė" — so they need no further gap.
 */
const LABEL_GAP_EM = 0;
/** Space between the two columns, likewise. */
const COLUMN_GAP_EM = 0.3;

function orderLabel(order: ServerOrder): string {
  return order.customer_name?.trim() || String(order.order_number ?? order.id);
}

/** Oldest first — the order that has waited longest belongs at the top. */
function byAge(a: ServerOrder, b: ServerOrder): number {
  const diff =
    (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0);
  return diff || a.id - b.id;
}

/**
 * Order labels are the whole point of this screen — a guest reads them from
 * across the room. Names and numbers share one size, set on the list.
 *
 * A label never wraps: "Anna K." broken over two lines reads as two names, the
 * initial looking like someone else's. The list shrinks the type instead, and
 * only a name too long even at the smallest size is cut short with an ellipsis.
 */
function BoardLabel({
  label,
  onDark,
  muted,
}: {
  label: string;
  onDark?: boolean;
  muted?: boolean;
}) {
  return (
    <span
      className={cn(
        "enter max-w-full overflow-hidden text-ellipsis whitespace-nowrap font-extrabold leading-[1.2] tracking-[-0.03em]",
        onDark ? "text-primary-foreground" : "text-foreground",
        muted && "opacity-60",
      )}
    >
      {label}
    </span>
  );
}

type Layout = {
  /** How many orders, oldest first, are on the board. */
  visible: number;
  /** How many of those go in the first column. */
  split: number;
};

/**
 * Lays the labels out top to bottom in a first column, and only once that
 * column has no room left starts a second one — never a third. With a
 * `bounded` height (the side-by-side board) "room" is the list's own height;
 * on a phone the boards stack and grow, so the labels simply split in half.
 *
 * The type shrinks only when it must: when the widest label is wider than a
 * column, or when two full columns still can't hold every order. If even the
 * smallest size can't hold them all, the board shows the oldest ones — the
 * people who have waited longest and should collect first — and a "+N more"
 * line, never a list that scrolls out of sight on a TV nobody can scroll.
 */
function LabelColumns({
  orders,
  bounded,
  onDark,
}: {
  orders: ServerOrder[];
  bounded: boolean;
  onDark?: boolean;
}) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const half = Math.ceil(orders.length / 2);
  const [layout, setLayout] = useState<Layout>({
    visible: orders.length,
    split: half,
  });
  const labelsKey = orders.map((o) => `${o.id}:${orderLabel(o)}`).join("|");

  useLayoutEffect(() => {
    const list = listRef.current;
    const ruler = rulerRef.current;
    if (!list || !ruler) return;
    let cancelled = false;

    const fit = () => {
      if (cancelled) return;
      // Every label is measured on a hidden ruler at its natural width, so
      // the fit doesn't depend on which labels happen to be on screen.
      const labels = Array.from(ruler.children) as HTMLElement[];
      const count = labels.length;
      const halfway = Math.ceil(count / 2);
      if (count === 0) return;

      const measure = (size: number) => {
        const columnGap = size * COLUMN_GAP_EM;
        const columnWidth = (list.clientWidth - columnGap) / 2;
        const widest = Math.max(...labels.map((label) => label.offsetWidth));
        const tooWide = widest > columnWidth + 0.5;
        if (!bounded) {
          return { fits: !tooWide, layout: { visible: count, split: halfway } };
        }
        const rowHeight = labels[0].offsetHeight;
        const gap = size * LABEL_GAP_EM;
        const perColumn = Math.max(
          1,
          Math.floor((list.clientHeight + gap) / (rowHeight + gap)),
        );
        if (perColumn * 2 >= count) {
          return {
            fits: !tooWide,
            layout: { visible: count, split: Math.min(perColumn, count) },
          };
        }
        // Too many: keep the last slot of the second column for "+N more".
        return {
          fits: false,
          layout: { visible: perColumn * 2 - 1, split: perColumn },
        };
      };

      list.style.fontSize = "";
      let size = parseFloat(getComputedStyle(list).fontSize);
      let result = measure(size);
      while (!result.fits && size > MIN_LABEL_FONT_PX) {
        size = Math.max(MIN_LABEL_FONT_PX, size - LABEL_FONT_STEP_PX);
        list.style.fontSize = `${size}px`;
        result = measure(size);
      }
      setLayout((current) =>
        current.visible === result.layout.visible &&
        current.split === result.layout.split
          ? current
          : result.layout,
      );
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(list);
    // Widths change once the web font arrives, without resizing the list.
    void document.fonts?.ready.then(fit);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [labelsKey, bounded]);

  const visible = Math.min(layout.visible, orders.length);
  const hidden = orders.length - visible;
  const shown = orders.slice(0, visible);
  const columns = [shown.slice(0, layout.split), shown.slice(layout.split)];

  return (
    <div
      ref={listRef}
      className={cn(
        "relative grid grid-cols-2 items-start",
        "text-[clamp(2.5rem,min(7vw,12vh),14rem)]",
        bounded && "min-h-0 flex-1 overflow-hidden",
      )}
      style={{ columnGap: `${COLUMN_GAP_EM}em` }}
    >
      {columns.map((column, index) => (
        <div
          key={index}
          className="flex min-w-0 flex-col items-start"
          style={{ rowGap: `${LABEL_GAP_EM}em` }}
        >
          {column.map((order) => (
            <BoardLabel
              key={order.id}
              label={orderLabel(order)}
              onDark={onDark}
            />
          ))}
          {index === columns.length - 1 && hidden > 0 && (
            <BoardLabel
              key="more"
              label={t("orders.board.moreWaiting", { count: hidden })}
              onDark={onDark}
              muted
            />
          )}
        </div>
      ))}

      <div
        ref={rulerRef}
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 flex flex-col items-start"
      >
        {orders.map((order) => (
          <span
            key={order.id}
            className="whitespace-nowrap font-extrabold leading-[1.2] tracking-[-0.03em]"
          >
            {orderLabel(order)}
          </span>
        ))}
      </div>
    </div>
  );
}

const headingClass =
  "mb-[0.6em] flex-none text-[clamp(1.5rem,min(2.6vw,4.5vh),3.25rem)] font-extrabold";
const emptyClass = "text-[clamp(15px,min(1.4vw,2.5vh),1.75rem)]";

export function OrderList() {
  const { t } = useTranslation();
  const orders = useAppStore((state) => state.orders);
  const setOrders = useAppStore((state) => state.setOrders);
  const { ordersRefreshKey } = useWebSocket();
  const { rootRef, presenting, togglePresenting } = usePresentationMode();

  const fetchOrders = useCallback(async () => {
    const token = getAuthToken();
    try {
      const path = token
        ? "/api/orders"
        : `/api/orders/public?organization=${encodeURIComponent(
            process.env.NEXT_PUBLIC_ORG_NAME || "Default",
          )}`;
      const data = await apiFetch<ServerOrder[]>(path);
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("errors.loadOrders");
      toast.error(message);
    }
  }, [setOrders, t]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders, ordersRefreshKey]);

  useEffect(() => {
    const interval = setInterval(fetchOrders, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchOrders]);

  // Catch up straight away when the screen wakes or the tab comes back,
  // rather than waiting out the rest of the interval.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") fetchOrders();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [fetchOrders]);

  // Side by side, the board fills the screen from its own top edge down, so
  // a wall-mounted TV shows it whole and each list knows how much room a
  // column has. Presenting, the overlay gives it that height directly.
  // Stacked on a phone it just grows with its content.
  const boardRef = useRef<HTMLDivElement>(null);
  const [isWide, setIsWide] = useState(false);
  const [boardHeight, setBoardHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const media = window.matchMedia(SIDE_BY_SIDE_QUERY);

    const measure = () => {
      setIsWide(media.matches);
      const board = boardRef.current;
      if (!board || presenting || !media.matches) {
        setBoardHeight(null);
        return;
      }
      const top = board.getBoundingClientRect().top + window.scrollY;
      // The page container's bottom padding stays visible under the board.
      const container = rootRef.current?.parentElement;
      const padBottom = container
        ? parseFloat(getComputedStyle(container).paddingBottom) || 0
        : 0;
      setBoardHeight(
        Math.max(MIN_BOARD_HEIGHT_PX, window.innerHeight - top - padBottom),
      );
    };

    measure();
    window.addEventListener("resize", measure);
    media.addEventListener("change", measure);
    // The header above can change height (fonts loading, a wrapped nav).
    const observer = new ResizeObserver(measure);
    const header = document.querySelector("header");
    if (header) observer.observe(header);
    return () => {
      window.removeEventListener("resize", measure);
      media.removeEventListener("change", measure);
      observer.disconnect();
    };
  }, [presenting, rootRef]);

  const bounded = isWide && (presenting || boardHeight !== null);
  const sorted = [...orders].sort(byAge);
  const readyForPickup = sorted.filter((o) => o.status === "ready");
  const preparingOrders = sorted.filter(
    (o) =>
      o.status !== "ready" &&
      o.status !== "completed" &&
      o.status !== "cancelled",
  );

  return (
    <div
      ref={rootRef}
      className={cn(
        "flex flex-col",
        presenting &&
          "fixed inset-0 z-50 overflow-auto bg-background p-5 sm:p-8 md:overflow-hidden",
      )}
    >
      <div
        ref={boardRef}
        className={cn(
          "grid grid-cols-1 gap-5 md:grid-cols-2",
          presenting && isWide && "min-h-0 flex-1",
        )}
        style={
          !presenting && boardHeight !== null
            ? { height: boardHeight }
            : undefined
        }
      >
        <section className="flex min-h-0 flex-col rounded-[26px] border border-line bg-surface p-6 sm:p-7 xl:p-9">
          <h2 className={cn(headingClass, "text-muted-foreground")}>
            {t("orders.board.preparing")}
          </h2>
          {preparingOrders.length === 0 ? (
            <p className={cn(emptyClass, "text-muted-foreground")}>
              {t("orders.board.nothingPreparing")}
            </p>
          ) : (
            <LabelColumns orders={preparingOrders} bounded={bounded} />
          )}
        </section>

        <section className="flex min-h-0 flex-col rounded-[26px] bg-primary p-6 sm:p-7 xl:p-9">
          <h2 className={cn(headingClass, "text-primary-foreground/75")}>
            {t("orders.board.readyToPickUp")}
          </h2>
          {readyForPickup.length === 0 ? (
            <p className={cn(emptyClass, "text-primary-foreground/70")}>
              {t("orders.board.nothingReady")}
            </p>
          ) : (
            <LabelColumns orders={readyForPickup} bounded={bounded} onDark />
          )}
        </section>
      </div>

      <PresentButton presenting={presenting} onToggle={togglePresenting} />
    </div>
  );
}
