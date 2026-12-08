"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslation } from "@/i18n";
import { apiFetch, ApiError } from "@/lib/api";
import {
  AUTH_EVENT,
  clearAuthSession,
  getAuthToken,
  getStoredUser,
  setAuthSession,
  setStoredUser,
} from "@/lib/auth";
import { syncKreo } from "@/lib/kreo";
import { SESSION_CHECK_INTERVAL_MS, sessionAction } from "@/lib/session";
import { useAppStore } from "@/store";

type RefreshResponse = { token: string; user?: Record<string, unknown> };

/**
 * Keeps the sign-in alive while the app is in use, and ends it once the app
 * has gone unopened for the server's `SESSION_IDLE_DAYS` (see `lib/session`).
 *
 * Checks when the page loads, whenever the tab comes back into view, and
 * hourly while it stays open. Renders nothing.
 */
export function SessionKeeper() {
  const router = useRouter();
  const { t } = useTranslation();
  const refreshing = useRef(false);

  useEffect(() => {
    const expire = () => {
      clearAuthSession();
      toast.message(t("auth.sessionExpired"));
      router.replace("/profile");
    };

    const check = async () => {
      const token = getAuthToken();
      if (!token || refreshing.current) return;
      const action = sessionAction(token);
      if (action === "expired") return expire();
      if (action !== "refresh") return;

      refreshing.current = true;
      try {
        const data = await apiFetch<RefreshResponse>("/api/auth/refresh", {
          method: "POST",
          auth: true,
        });
        // Signed out (or in as someone else) in another tab meanwhile.
        if (getAuthToken() !== token || !data?.token) return;
        setAuthSession(data.token, { ...(getStoredUser() ?? {}), ...data.user });
      } catch (err) {
        // Only the server saying no ends the session; offline, keep the
        // current token and try again at the next check.
        if (getAuthToken() !== token) return;
        if (err instanceof ApiError && err.status === 401) expire();
      } finally {
        refreshing.current = false;
      }
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };

    void check();
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => void check(), SESSION_CHECK_INTERVAL_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [router, t]);

  // Kreo: re-read the profile whenever the app is opened, comes back into
  // view, or someone signs in (see `lib/kreo`). The server throttles repeats,
  // so a burst of these costs one call to Kreo.
  useEffect(() => {
    let lastToken: string | null = null;
    let running = false;

    const sync = async () => {
      const token = getAuthToken();
      if (!token || running) return;
      running = true;
      try {
        const data = await syncKreo();
        if (getAuthToken() !== token || !data.enabled) return;
        const stored = getStoredUser<Record<string, unknown>>() ?? {};
        const next = { ...stored, ...(data.user ?? {}), kreo: data.kreo };
        // Writing fires AUTH_EVENT; skip it when nothing changed.
        if (JSON.stringify(next) !== JSON.stringify(stored)) setStoredUser(next);
      } catch {
        // Offline, or a backend without Kreo: keep what was synced last.
      } finally {
        running = false;
      }
    };

    // AUTH_EVENT also fires for our own `setStoredUser` — only a new token
    // (a sign-in) is a reason to sync.
    const onAuthChange = () => {
      const token = getAuthToken();
      if (token !== lastToken) {
        lastToken = token;
        if (token) void sync();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };

    onAuthChange();
    window.addEventListener(AUTH_EVENT, onAuthChange);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(AUTH_EVENT, onAuthChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Whenever the session ends — timed out or signed out — drop what belonged to
  // it, so a half-built order never carries over to whoever signs in next.
  useEffect(() => {
    let hadToken = Boolean(getAuthToken());
    const onAuthChange = () => {
      const hasToken = Boolean(getAuthToken());
      if (hadToken && !hasToken) {
        const { clearDraft, setOrders } = useAppStore.getState();
        clearDraft();
        setOrders([]);
      }
      hadToken = hasToken;
    };
    window.addEventListener(AUTH_EVENT, onAuthChange);
    return () => window.removeEventListener(AUTH_EVENT, onAuthChange);
  }, []);

  return null;
}
