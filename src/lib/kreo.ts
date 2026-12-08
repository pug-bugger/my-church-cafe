/**
 * Kreo, the church's member directory. Not a way to sign in: an account whose
 * Google- or Apple-verified email belongs to a Kreo person is linked by the
 * backend, and that person's profile is re-read whenever the app is opened
 * (`SessionKeeper` calls `syncKreo`). The synced copy rides on the session
 * user as `user.kreo`; Kreo's name replaces the account's own.
 *
 * Mirrored by hand in the mobile app's `src/lib/kreo.ts` — keep them in step.
 */
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/format";

export type KreoProfile = {
  person_id: number;
  name: string | null;
  email: string | null;
  phone: string | null;
  /** `new` | `parishioner` | `member` */
  status: string | null;
  /** `"1990-05-12"`, or `"--05-12"` when Kreo has no year. */
  birthday: string | null;
  team_ids: number[];
  synced_at: string | null;
};

export type KreoSyncResponse = {
  /** False when the server has Kreo off (no token, or not migrated). */
  enabled: boolean;
  kreo: KreoProfile | null;
  user: { name: string; picture_url: string | null } | null;
};

/** Ask the server to re-read my Kreo profile (it throttles repeat calls). */
export function syncKreo(): Promise<KreoSyncResponse> {
  return apiFetch<KreoSyncResponse>("/api/kreo/sync", {
    method: "POST",
    auth: true,
  });
}

/** `"1990-05-12"` → `"12 May 1990"`; `"--05-12"` → `"12 May"`. */
export function formatBirthday(value: string | null): string {
  const m = value?.match(/^(\d{4}|-)-(\d{2})-(\d{2})$/);
  if (!m) return "";
  const year = m[1] === "-" ? 2000 : Number(m[1]);
  const date = new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[3])));
  return formatDate(date, {
    day: "numeric",
    month: "long",
    ...(m[1] === "-" ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
}
