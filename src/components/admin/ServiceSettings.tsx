"use client";

/**
 * Manage → Service: when the terminals remind the counter the café is closing,
 * and how long a ready order stays on the pickup board before the server
 * counts it as picked up. The mobile app has the same screen; the rules live
 * in the backend's `src/lib/serviceSettings.js`.
 */
import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { DataState } from "@/components/ui/data-state";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { useTranslation } from "@/i18n";
import { cn } from "@/lib/utils";

type Settings = { closingReminders: string[]; autoCompleteMinutes: number };

const DEFAULTS: Settings = { closingReminders: ["09:50", "12:25"], autoCompleteMinutes: 10 };
const MINUTE_CHOICES = [0, 5, 10, 15, 20, 30];

/** "9:5" / "09.50" → "09:50"; anything else → null. */
function normalizeTime(raw: string): string | null {
  const match = /^\s*(\d{1,2})\s*[:.]\s*(\d{1,2})\s*$/.exec(raw);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

const same = (a: Settings, b: Settings) =>
  a.autoCompleteMinutes === b.autoCompleteMinutes &&
  a.closingReminders.join() === b.closingReminders.join();

export function ServiceSettings() {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<Settings>(DEFAULTS);
  const [draft, setDraft] = useState<Settings>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<Settings>("/api/settings/service", { auth: true });
      const value = { ...DEFAULTS, ...data };
      setSaved(value);
      setDraft(value);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("manage.service.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const withTime = (d: Settings, time: string): Settings => ({
    ...d,
    closingReminders: [...new Set([...d.closingReminders, time])].sort(),
  });

  /** The typed time as canonical "HH:MM"; flags the field and answers null when it isn't one. */
  const takeTyped = (): string | null => {
    const time = normalizeTime(typed);
    if (!time) setTypedError(t("manage.service.invalidTime"));
    return time;
  };

  const addTime = () => {
    const time = takeTyped();
    if (!time) return;
    setDraft((d) => withTime(d, time));
    setTyped("");
    setTypedError(null);
  };

  const save = async () => {
    // A time still in the field counts — saving without pressing Add used to
    // drop it silently, and the reload then showed the old list.
    let body = draft;
    if (typed.trim()) {
      const time = takeTyped();
      if (!time) return;
      body = withTime(draft, time);
    }
    setSaving(true);
    try {
      const next = await apiFetch<Settings>("/api/settings/service", {
        method: "PUT",
        body,
        auth: true,
      });
      setTyped("");
      setTypedError(null);
      setSaved(next);
      setDraft(next);
      toast.success(t("manage.service.saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("manage.service.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const dirty = !same(saved, draft) || Boolean(typed.trim());
  const minuteChoices = [...new Set([...MINUTE_CHOICES, draft.autoCompleteMinutes])].sort(
    (a, b) => a - b,
  );

  return (
    <div className="pb-24">
      <div className="mb-4">
        <h2 className="mb-1 text-xl font-extrabold">{t("manage.service.title")}</h2>
        <p className="max-w-[640px] text-sm leading-relaxed text-muted-foreground">
          {t("manage.service.subtitle")}
        </p>
      </div>

      <DataState loading={loading} error={error} isEmpty={false}>
        <div className="flex flex-col gap-5">
          <section className="rounded-card border border-line bg-surface p-5 sm:p-6">
            <h3 className="text-base font-extrabold">{t("manage.service.remindersTitle")}</h3>
            <p className="mt-1 max-w-[640px] text-sm text-muted-foreground">
              {t("manage.service.remindersHint")}
            </p>

            {draft.closingReminders.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                {t("manage.service.noReminders")}
              </p>
            ) : (
              <ul className="mt-4 flex flex-wrap gap-2">
                {draft.closingReminders.map((time) => (
                  <li
                    key={time}
                    className="flex items-center gap-1 rounded-full border border-line pl-4"
                  >
                    <span className="num text-[15px] font-bold">{time}</span>
                    <button
                      type="button"
                      aria-label={t("manage.service.removeTime", { time })}
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          closingReminders: d.closingReminders.filter((x) => x !== time),
                        }))
                      }
                      className="press flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-ink/5"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form
              className="mt-4 flex flex-wrap items-start gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addTime();
              }}
            >
              <div className="w-[140px]">
                <Input
                  value={typed}
                  onChange={(e) => {
                    setTyped(e.target.value);
                    setTypedError(null);
                  }}
                  placeholder={t("manage.service.timePlaceholder")}
                  aria-label={t("manage.service.remindersTitle")}
                  aria-invalid={typedError ? true : undefined}
                  inputMode="numeric"
                  className="h-[46px]"
                />
                {typedError && <p className="mt-1 text-xs text-warn">{typedError}</p>}
              </div>
              <button
                type="submit"
                disabled={!typed.trim()}
                className="press min-h-[46px] rounded-ctl border border-line bg-surface px-5 text-[15px] font-semibold hover:bg-ink/5 disabled:opacity-50"
              >
                {t("manage.service.addTime")}
              </button>
            </form>
          </section>

          <section className="rounded-card border border-line bg-surface p-5 sm:p-6">
            <h3 className="text-base font-extrabold">{t("manage.service.autoCompleteTitle")}</h3>
            <p className="mt-1 max-w-[640px] text-sm text-muted-foreground">
              {t("manage.service.autoCompleteHint")}
            </p>
            <div
              role="radiogroup"
              aria-label={t("manage.service.autoCompleteTitle")}
              className="mt-4 flex flex-wrap gap-2"
            >
              {minuteChoices.map((minutes) => {
                const on = draft.autoCompleteMinutes === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setDraft((d) => ({ ...d, autoCompleteMinutes: minutes }))}
                    className={cn(
                      "press min-h-[42px] rounded-full border px-4 text-sm font-semibold",
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-line hover:bg-ink/5",
                    )}
                  >
                    {minutes === 0
                      ? t("manage.service.off")
                      : t("manage.service.minutes", { count: minutes })}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <div className="sticky bottom-4 z-10 mt-5 flex flex-wrap items-center justify-end gap-2.5 rounded-card border border-line bg-surface/95 p-3 shadow-sm backdrop-blur">
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={() => {
              setDraft(saved);
              setTyped("");
              setTypedError(null);
            }}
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
