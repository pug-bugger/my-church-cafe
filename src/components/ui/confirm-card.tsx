"use client";

import * as React from "react";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";

import { cn } from "@/lib/utils";

/**
 * ConfirmCard — the app's own "are you sure?" card.
 *
 * A modal that asks one question and offers at most two answers, laid out for
 * a busy counter: a tinted icon says what kind of question it is, an optional
 * context slot shows *what* is being decided on (an order recap, the item
 * about to go), and the answers stack full-width so long translations never
 * wrap or squeeze — the recommended one first, large and filled, and focused
 * when the card opens, so Enter takes the safe path.
 *
 * Phones get it docked to the bottom edge like `ProductSheet`, within thumb
 * reach; from `sm` up it floats centred. Built on Radix AlertDialog, so it
 * traps focus, is announced as an alert dialog, and does not close on an
 * outside tap. Esc closes it without running either action.
 *
 * ```tsx
 * <ConfirmCard
 *   open={open}
 *   onOpenChange={setOpen}
 *   tone="warn"
 *   icon={<UserRoundX />}
 *   title="No customer name"
 *   description="The board will show only the number."
 *   primary={{ label: "Add a name", icon: <PencilLine /> }}
 *   secondary={{ label: "Send anyway", icon: <Send />, onSelect: send }}
 * >
 *   <OrderRecap />
 * </ConfirmCard>
 * ```
 */

export type ConfirmCardTone = "accent" | "warn" | "neutral";

export interface ConfirmCardAction {
  label: React.ReactNode;
  /** A lucide icon (or any svg), sized by the card. */
  icon?: React.ReactNode;
  /** Runs as the card closes. Leave it out for a plain "go back" answer. */
  onSelect?: () => void;
  /** Paint a primary action in the destructive colour (delete, remove). */
  destructive?: boolean;
  disabled?: boolean;
}

export interface ConfirmCardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Colours the icon badge: what kind of question this is. */
  tone?: ConfirmCardTone;
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Context for the decision, shown between the text and the answers. */
  children?: React.ReactNode;
  /** The recommended answer: filled, first, and focused on open. */
  primary: ConfirmCardAction;
  /** The alternative: quiet, outlined, underneath. */
  secondary?: ConfirmCardAction;
  /** Where focus goes once the card closes (Radix's own event). */
  onCloseAutoFocus?: (event: Event) => void;
  className?: string;
}

const TONE_BADGE: Record<ConfirmCardTone, string> = {
  accent: "bg-ac-soft text-ac-dark ring-ac-soft/50",
  warn: "bg-warn-soft text-warn ring-warn-soft/50",
  neutral: "bg-neutral-soft text-muted-foreground ring-neutral-soft/50",
};

const ACTION_BASE =
  "press flex w-full items-center justify-center gap-2.5 rounded-ctl px-5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0";

export function ConfirmCard({
  open,
  onOpenChange,
  tone = "accent",
  icon,
  title,
  description,
  children,
  primary,
  secondary,
  onCloseAutoFocus,
  className,
}: ConfirmCardProps) {
  const primaryRef = React.useRef<HTMLButtonElement>(null);

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/35 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 motion-reduce:animate-none" />
        {/* The content fills the screen only to place the card; it lets taps
            through to the overlay, which (as an alert dialog) ignores them. */}
        <AlertDialogPrimitive.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            primaryRef.current?.focus();
          }}
          onCloseAutoFocus={onCloseAutoFocus}
          className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center outline-none sm:items-center sm:p-6"
        >
          <div
            className={cn(
              "pointer-events-auto w-full animate-sheet-in rounded-t-[26px] bg-surface px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-7 shadow-float motion-reduce:animate-none sm:max-w-[440px] sm:rounded-[26px] sm:border sm:border-line sm:pb-6",
              className
            )}
          >
            <div className="flex flex-col items-center text-center">
              {icon ? (
                <div
                  aria-hidden
                  className={cn(
                    "mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] ring-8 [&_svg]:size-8",
                    TONE_BADGE[tone]
                  )}
                >
                  {icon}
                </div>
              ) : null}
              <AlertDialogPrimitive.Title className="text-[22px] font-extrabold leading-tight tracking-[-0.015em] text-ink">
                {title}
              </AlertDialogPrimitive.Title>
              {description ? (
                <AlertDialogPrimitive.Description className="mt-2 max-w-[34ch] text-[15px] leading-relaxed text-muted-foreground">
                  {description}
                </AlertDialogPrimitive.Description>
              ) : null}
            </div>

            {children ? <div className="mt-5">{children}</div> : null}

            <div className="mt-6 flex flex-col gap-2.5">
              <AlertDialogPrimitive.Action
                ref={primaryRef}
                onClick={primary.onSelect}
                disabled={primary.disabled}
                className={cn(
                  ACTION_BASE,
                  "min-h-14 text-[17px] font-bold",
                  primary.destructive
                    ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    : "bg-primary text-primary-foreground hover:bg-ac-dark"
                )}
              >
                {primary.icon}
                <span>{primary.label}</span>
              </AlertDialogPrimitive.Action>
              {secondary ? (
                <AlertDialogPrimitive.Cancel
                  onClick={secondary.onSelect}
                  disabled={secondary.disabled}
                  className={cn(
                    ACTION_BASE,
                    "min-h-12 border border-line bg-surface text-[15px] font-semibold text-ink/80 hover:border-ac-mid hover:bg-ink/5 hover:text-ink [&_svg]:size-[18px]"
                  )}
                >
                  {secondary.icon}
                  <span>{secondary.label}</span>
                </AlertDialogPrimitive.Cancel>
              ) : null}
            </div>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}
