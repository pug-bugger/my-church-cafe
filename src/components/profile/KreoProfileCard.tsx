"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useTranslation, type MessageKey } from "@/i18n";
import { formatDateTime } from "@/lib/format";
import { formatBirthday, type KreoProfile } from "@/lib/kreo";

const STATUS_KEYS: Record<string, MessageKey> = {
  new: "profile.account.kreo.statusValue.new",
  parishioner: "profile.account.kreo.statusValue.parishioner",
  member: "profile.account.kreo.statusValue.member",
};

/**
 * The account's Kreo profile, in Profile → Account. Read-only: it is copied
 * from Kreo each time the app is opened, so it is edited there. Only rendered
 * for a linked account.
 */
export function KreoProfileCard({ profile }: { profile: KreoProfile }) {
  const { t } = useTranslation();

  const rows: { label: string; value: string }[] = [
    { label: t("common.name"), value: profile.name ?? "" },
    { label: t("common.email"), value: profile.email ?? "" },
    { label: t("profile.account.kreo.phone"), value: profile.phone ?? "" },
    {
      label: t("profile.account.kreo.status"),
      value:
        profile.status && STATUS_KEYS[profile.status]
          ? t(STATUS_KEYS[profile.status])
          : profile.status ?? "",
    },
    {
      label: t("profile.account.kreo.birthday"),
      value: formatBirthday(profile.birthday),
    },
    {
      label: t("profile.account.kreo.teams"),
      value: profile.team_ids.length
        ? t("profile.account.kreo.teamCount", { count: profile.team_ids.length })
        : "",
    },
  ].filter((row) => row.value);

  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle>{t("profile.account.kreo.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t("profile.account.kreo.hint")}
        </p>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
          {rows.map((row) => (
            <div key={row.label} className="contents">
              <dt className="text-xs font-semibold text-muted-foreground sm:pt-0.5">
                {row.label}
              </dt>
              <dd className="-mt-2 min-w-0 break-words text-[15px] font-semibold sm:mt-0">
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
        {profile.synced_at && (
          <p className="mt-4 text-xs text-muted-foreground">
            {t("profile.account.kreo.syncedAt", {
              time: formatDateTime(profile.synced_at, {
                dateStyle: "medium",
                timeStyle: "short",
              }),
            })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
