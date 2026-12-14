"use client";

import { useState, useEffect, useCallback } from "react";
import { hrApi, DeviceRegistrationRow } from "@/lib/hr-api";
import { useRbac } from "@/lib/rbac";
import toast, { Toaster } from "react-hot-toast";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { INTL_LOCALE, type Locale } from "@/i18n/config";

const PAGE_SIZE = 25;

export default function DeviceRegistrationsPage() {
  const rbac = useRbac();
  const t = useTranslations("hr.devices");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;

  const [rows, setRows]           = useState<DeviceRegistrationRow[]>([]);
  const [total, setTotal]         = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage]           = useState(1);
  const [loading, setLoading]     = useState(true);

  const [draft,  setDraft]  = useState({ name: "", mobile: "", employeeCode: "", staffId: "" });
  const [active, setActive] = useState({ name: "", mobile: "", employeeCode: "", staffId: "" });
  const [statusFilter, setStatusFilter] = useState<"all" | "registered" | "unregistered">("all");

  const [grantingId, setGrantingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hrApi.attendance.webauthn.deviceRegistrations({
        page, limit: PAGE_SIZE,
        name:         active.name         || undefined,
        mobile:       active.mobile       || undefined,
        employeeCode: active.employeeCode || undefined,
        staffId:      active.staffId      || undefined,
        status:       statusFilter,
      });
      setRows(res.data);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch {
      toast.error(t("loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [page, active, statusFilter, t]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [active, statusFilter]);

  const applySearch = () => setActive({ ...draft });
  const clearSearch = () => {
    const empty = { name: "", mobile: "", employeeCode: "", staffId: "" };
    setDraft(empty);
    setActive(empty);
  };

  const handleGrantPermit = async (staffId: number, name: string) => {
    setGrantingId(staffId);
    try {
      await hrApi.attendance.webauthn.grantPermit(staffId);
      toast.success(t("permitGranted", { name }));
      load();
    } catch (e: any) {
      toast.error(e?.info?.message ?? t("permitFailed"));
    } finally { setGrantingId(null); }
  };

  const handleDeleteDevice = async (appDeviceId: number, name: string) => {
    if (!confirm(t("removeConfirm", { name }))) return;
    setDeletingId(appDeviceId);
    try {
      await hrApi.attendance.app.revoke(appDeviceId);
      toast.success(t("removed", { name }));
      load();
    } catch (e: any) {
      toast.error(e?.info?.message ?? t("removeFailed"));
    } finally { setDeletingId(null); }
  };

  const hasSearch = Object.values(active).some(Boolean) || statusFilter !== "all";

  const STATUS_OPTIONS = [
    { value: "all",          label: t("filterAll"),        activeClass: "bg-gray-700 border-gray-700 text-white" },
    { value: "registered",   label: t("registeredBadge"),   activeClass: "bg-green-600 border-green-600 text-white" },
    { value: "unregistered", label: t("notRegisteredBadge"), activeClass: "bg-amber-500 border-amber-500 text-white" },
  ] as const;

  return (
    <div className="p-3 sm:p-5 lg:p-6 space-y-4">
      <Toaster />

      {/* ── Header ─────────────────────────────────────────────────── */}
      <div>
        <Link href="/dashboard/hr/staff-attendance" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-2">
          {t("back")}
        </Link>
        <h1 className="font-display text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-ink">{t("title")}</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {t("subtitle")}
        </p>
      </div>

      {/* ── Summary stat cards (3-col on all sizes, cards shrink gracefully) ── */}
      {!loading && (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {([
            { key: "all",          label: t("totalStaff"),    value: total,                                                                         activeRing: "ring-gray-400 bg-gray-100",   numClass: "text-gray-800"   },
            { key: "registered",   label: t("registered"),     value: statusFilter === "registered" ? total : rows.filter(r => r.isRegistered).length,  activeRing: "ring-green-400 bg-green-100", numClass: "text-green-700"  },
            { key: "unregistered", label: t("notRegistered"), value: statusFilter === "unregistered" ? total : rows.filter(r => !r.isRegistered).length, activeRing: "ring-amber-400 bg-amber-100", numClass: "text-amber-700"  },
          ] as const).map(({ key, label, value, activeRing, numClass }) => (
            <div
              key={key}
              onClick={() => setStatusFilter(key)}
              className={`border rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 cursor-pointer transition-all select-none
                ${statusFilter === key ? `${activeRing} ring-2` : "bg-white border-gray-200 hover:bg-gray-50"}`}
            >
              <p className={`text-xl sm:text-2xl font-bold leading-none ${numClass}`}>{value}</p>
              <p className="text-xs text-gray-500 mt-1 leading-tight">{label}{key !== "all" && statusFilter !== key ? <span className="hidden sm:inline"> {t("pageSuffix")}</span> : ""}</p>
            </div>
          ))}
        </div>
      )}

      {/* ── Search + filter form ───────────────────────────────────── */}
      <form
        onSubmit={(e) => { e.preventDefault(); applySearch(); }}
        className="bg-white border border-gray-200 rounded-xl p-3 sm:p-4 space-y-3"
      >
        {/* 4-field grid: 1-col mobile → 2-col tablet → 4-col desktop */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { key: "name",         label: tc("field.name"),     type: "text",   placeholder: t("namePlaceholder")   },
            { key: "mobile",       label: t("mobileNumber"),   type: "tel",    placeholder: t("mobilePlaceholder") },
            { key: "employeeCode", label: t("employeeCode"),   type: "number", placeholder: t("codePlaceholder")   },
            { key: "staffId",      label: t("staffId"),        type: "number", placeholder: t("staffIdPlaceholder") },
          ].map(({ key, label, type, placeholder }) => (
            <div key={key}>
              <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
              <input
                type={type}
                value={draft[key as keyof typeof draft]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                placeholder={placeholder}
                className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
              />
            </div>
          ))}
        </div>

        {/* Buttons + status pills — flex-wrap so they stack on narrow screens */}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg">
            {tc("action.search")}
          </button>
          <button type="button" onClick={clearSearch} className="border border-gray-300 hover:bg-gray-50 text-gray-700 text-sm font-medium px-4 py-2 rounded-lg">
            {tc("action.clear")}
          </button>
          {/* divider visible only when there's room */}
          <span className="hidden sm:inline text-gray-300">|</span>
          {/* Status pills — wrap onto new line on very narrow screens */}
          {STATUS_OPTIONS.map(({ value, label, activeClass }) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatusFilter(value)}
              className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors whitespace-nowrap
                ${statusFilter === value ? activeClass : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </form>

      {/* ── Content ───────────────────────────────────────────────── */}
      {loading ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-sm text-gray-400">{tc("state.loading")}</div>
      ) : rows.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-sm text-gray-400">
          {hasSearch ? t("noMatch") : t("noStaff")}
        </div>
      ) : (
        <>
          {/* ── Desktop / Tablet-landscape table (md = 768px+) ── */}
          <div className="hidden md:block bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{t("staff")}</th>
                    {/* Employee Code + Mobile hidden on tablet, shown on laptop+ */}
                    <th className="hidden lg:table-cell px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{t("empCode")}</th>
                    <th className="hidden lg:table-cell px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{tc("field.mobile")}</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{t("device")}</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{t("registeredOn")}</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{tc("field.status")}</th>
                    {rbac.canManageHR && (
                      <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{tc("action.actions")}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map((row) => (
                    <tr key={row.staffId} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-900">{row.name}</p>
                        <p className="text-xs text-gray-400">#{row.staffId}</p>
                      </td>
                      <td className="hidden lg:table-cell px-4 py-3 text-gray-600 tabular-nums">{row.employeeCode ?? "—"}</td>
                      <td className="hidden lg:table-cell px-4 py-3 text-gray-600 tabular-nums">{row.mobile ?? "—"}</td>
                      <td className="px-4 py-3 text-gray-700 max-w-40 truncate" title={row.deviceName ?? undefined}>
                        {row.deviceName ?? <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-500 tabular-nums text-xs whitespace-nowrap">
                        {row.registeredAt
                          ? new Date(row.registeredAt).toLocaleDateString(INTL_LOCALE[locale], { day: "2-digit", month: "short", year: "numeric" })
                          : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        {row.isRegistered
                          ? <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-green-100 text-green-700 whitespace-nowrap">{t("registeredBadge")}</span>
                          : <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 whitespace-nowrap">{t("notRegisteredBadge")}</span>}
                        {row.permitExpiresAt && (
                          <p className="text-[11px] text-indigo-600 mt-1 whitespace-nowrap">{t("permitOpen")}</p>
                        )}
                      </td>
                      {rbac.canManageHR && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-2 flex-wrap">
                            <button
                              onClick={() => handleGrantPermit(row.staffId, row.name)}
                              disabled={grantingId === row.staffId}
                              className="text-xs border border-indigo-300 text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap"
                            >
                              {grantingId === row.staffId ? t("granting") : t("grantPermit")}
                            </button>
                            {row.isRegistered && row.appDeviceId != null && (
                              <button
                                onClick={() => handleDeleteDevice(row.appDeviceId!, row.name)}
                                disabled={deletingId === row.appDeviceId}
                                className="text-xs border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap"
                              >
                                {deletingId === row.appDeviceId ? t("removing") : t("removeDevice")}
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── Mobile + Tablet-portrait cards (< 768px) ── */}
          <div className="md:hidden space-y-2.5">
            {rows.map((row) => (
              <div key={row.staffId} className="bg-white border border-gray-200 rounded-xl p-4">
                {/* Top row: name + status badge */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{row.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {row.employeeCode ? t("codeNo", { code: row.employeeCode }) : t("noCode")}
                      {row.mobile ? ` · ${row.mobile}` : ""}
                    </p>
                  </div>
                  {row.isRegistered
                    ? <span className="shrink-0 text-xs font-medium px-2 py-0.5 rounded-full bg-green-100 text-green-700 whitespace-nowrap">{t("registeredBadge")}</span>
                    : <span className="shrink-0 text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 whitespace-nowrap">{t("notRegisteredBadge")}</span>}
                </div>
                {row.permitExpiresAt && (
                  <p className="text-xs text-indigo-600 mt-1">{t("permitOpen")}</p>
                )}

                {/* Device info */}
                {row.isRegistered && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
                    <span>📱</span>
                    <span className="font-medium text-gray-700">{row.deviceName || t("unnamedDevice")}</span>
                    {row.registeredAt && (
                      <span className="text-gray-400">
                        · {new Date(row.registeredAt).toLocaleDateString(INTL_LOCALE[locale], { day: "2-digit", month: "short", year: "numeric" })}
                      </span>
                    )}
                  </div>
                )}

                {/* Actions */}
                {rbac.canManageHR && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => handleGrantPermit(row.staffId, row.name)}
                      disabled={grantingId === row.staffId}
                      className="text-xs border border-indigo-300 text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 px-3 py-1.5 rounded-lg transition-colors"
                    >
                      {grantingId === row.staffId ? t("granting") : t("grantPermit")}
                    </button>
                    {row.isRegistered && row.appDeviceId != null && (
                      <button
                        onClick={() => handleDeleteDevice(row.appDeviceId!, row.name)}
                        disabled={deletingId === row.appDeviceId}
                        className="text-xs border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 px-3 py-1.5 rounded-lg transition-colors"
                      >
                        {deletingId === row.appDeviceId ? t("removing") : t("removeDevice")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* ── Pagination ── */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-gray-500 pt-1">
              <span>{t("pagination", { total, page, totalPages })}</span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="border rounded-lg px-3 py-1.5 hover:bg-gray-50 disabled:opacity-40 transition-colors"
                >
                  ← {tc("action.previous")}
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="border rounded-lg px-3 py-1.5 hover:bg-gray-50 disabled:opacity-40 transition-colors"
                >
                  {tc("action.next")} →
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}


