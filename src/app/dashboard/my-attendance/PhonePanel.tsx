"use client";

import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Smartphone, ShieldCheck, TriangleAlert } from "lucide-react";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { SCHOOL_TIMEZONE } from "@/lib/school-time";
import type { AppAttendanceStatus } from "@/lib/hr-api";
import type { AppAttendanceInfo } from "@/lib/app-attendance";
import { nativeAppDownloadUrl } from "@/lib/native-app";
import { getSchoolSlug } from "@/lib/env";
import { OwnStaffProfileCard } from "./OwnStaffProfileCard";

interface Props {
  notStaff: boolean;
  /** A super admin with no staff profile: offer to add one to their login. */
  canCreateOwnProfile: boolean;
  onProfileCreated: () => void;
  /** Inside an app build that can mark attendance. */
  appSupported: boolean;
  /** Inside the app, but a version from before attendance. */
  inOldApp: boolean;
  appInfo: AppAttendanceInfo | null;
  phone: AppAttendanceStatus | null;
  /** This phone is the registered one. */
  thisPhone: boolean;
  regState: "idle" | "registering" | "done" | "error";
  regMsg: string;
  onRegister: () => void;
}

/**
 * The staff member's attendance phone: which phone it is, whether this is it,
 * and how to register or move it (only with HR's permission).
 */
export function PhonePanel({
  notStaff,
  canCreateOwnProfile,
  onProfileCreated,
  appSupported,
  inOldApp,
  appInfo,
  phone,
  thisPhone,
  regState,
  regMsg,
  onRegister,
}: Props) {
  const tm = useTranslations("hr.myAttendance");
  const t = useTranslations("hr");
  const locale = useLocale() as Locale;
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(INTL_LOCALE[locale], { timeZone: SCHOOL_TIMEZONE, day: "numeric", month: "short", year: "numeric" });
  const dateTime = (iso: string) =>
    new Date(iso).toLocaleString(INTL_LOCALE[locale], { timeZone: SCHOOL_TIMEZONE, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  if (notStaff && canCreateOwnProfile) {
    return <OwnStaffProfileCard onCreated={onProfileCreated} />;
  }

  if (notStaff) {
    return (
      <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-700">
        <p className="font-semibold">{tm("notAvailable")}</p>
        <p className="mt-1">{tm("staffOnly")}</p>
      </div>
    );
  }

  const device = phone?.device ?? null;
  const permit = phone?.permit ?? null;
  const lockMissing = appSupported && appInfo != null && appInfo.auth !== "ok";

  const tone = thisPhone
    ? "border-green-200 bg-green-50"
    : permit
      ? "border-indigo-300 bg-indigo-50"
      : "border-amber-200 bg-amber-50";

  return (
    <section className={`rounded-xl border-2 p-4 sm:p-5 space-y-3 ${tone}`} aria-labelledby="attendance-phone">
      <div className="flex items-start gap-3">
        <div className={`flex size-9 shrink-0 items-center justify-center rounded-full ${thisPhone ? "bg-green-100 text-green-700" : "bg-white/70 text-gray-700"}`}>
          {thisPhone ? <CheckCircle2 className="size-5" aria-hidden /> : <Smartphone className="size-5" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="attendance-phone" className="text-sm font-semibold text-gray-900">{tm("app.phoneTitle")}</h2>

          {/* Which phone is registered */}
          {device ? (
            <p className="mt-0.5 text-xs text-gray-700">
              {thisPhone
                ? tm("app.thisPhone", { model: device.deviceModel ?? "Android" })
                : tm("app.otherPhone", { model: device.deviceModel ?? "Android" })}
              {" · "}
              {tm("app.registeredOn", { date: date(device.registeredAt) })}
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-gray-700">{tm("app.noPhone")}</p>
          )}
        </div>
      </div>

      {/* Not in the app: where to mark attendance */}
      {!appSupported && (
        <div className="rounded-lg border border-amber-300 bg-white/70 px-3 py-2.5 text-xs text-amber-900 space-y-1.5">
          <p className="font-semibold">{inOldApp ? tm("app.updateApp") : tm("app.useApp")}</p>
          <p>{inOldApp ? tm("app.updateAppBody") : tm("app.useAppBody")}</p>
          {!inOldApp && (
            <a
              href={nativeAppDownloadUrl(getSchoolSlug())}
              target="_blank"
              rel="noreferrer"
              className="inline-block font-semibold text-brand underline underline-offset-2"
            >
              {tm("app.getApp")}
            </a>
          )}
        </div>
      )}

      {/* In the app, on another phone than the registered one */}
      {appSupported && device && !thisPhone && (
        <p className="rounded-lg border border-amber-300 bg-white/70 px-3 py-2.5 text-xs text-amber-900">
          {tm("app.otherPhoneBody")}
        </p>
      )}

      {appSupported && lockMissing && (
        <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {tm("app.err.noLock")}
        </p>
      )}

      {/* Register or move: only with HR's permit, only in the app */}
      {appSupported && !thisPhone && (
        permit ? (
          <div className="space-y-2">
            <p className="text-xs text-green-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              {tm("app.permitted", { date: dateTime(permit.expiresAt) })}
            </p>
            {device && <p className="text-xs text-amber-800">{tm("app.moveWarning")}</p>}
            <button
              type="button"
              onClick={onRegister}
              disabled={regState === "registering" || lockMissing}
              className="w-full sm:w-auto rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              {regState === "registering" ? tm("app.registering") : device ? tm("app.moveHere") : tm("app.register")}
            </button>
          </div>
        ) : (
          <p className="text-xs text-amber-900">
            {t.rich("myAttendance.app.askHr", { strong: (c) => <strong>{c}</strong> })}
          </p>
        )
      )}

      {regMsg && (
        <p className={`text-xs ${regState === "done" ? "text-green-700" : regState === "error" ? "text-red-700" : "text-blue-700"}`} role="status">
          {regMsg}
        </p>
      )}

      <p className="flex items-start gap-2 text-[11px] leading-relaxed text-gray-600">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>{t.rich("myAttendance.app.onePhone", { strong: (c) => <strong>{c}</strong> })}</span>
      </p>
    </section>
  );
}
