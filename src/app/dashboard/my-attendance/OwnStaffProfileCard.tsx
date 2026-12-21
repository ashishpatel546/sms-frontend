"use client";

import { useState } from "react";
import useSWR from "swr";
import { useTranslations } from "next-intl";
import { UserPlus } from "lucide-react";
import toast from "react-hot-toast";
import { fetcher } from "@/lib/api";
import { hrApi } from "@/lib/hr-api";
import { todayLocalDate } from "@/lib/utils";
import { AppDatePicker } from "@/components/ui/AppDatePicker";

interface Designation {
  id: number;
  title: string;
}

type ServerError = { info?: { message?: string | string[] } };

/**
 * Shown to a super admin who has no staff profile yet. It adds one to their
 * own login (POST /staff/me): same mobile, same password, still super admin.
 * After that, the phone, attendance, leaves and payroll work as for any staff.
 */
export function OwnStaffProfileCard({ onCreated }: { onCreated: () => void }) {
  const tm = useTranslations("hr.myAttendance.ownProfile");
  const ts = useTranslations("staff");
  const { data: designations = [] } = useSWR<Designation[]>("/designations", fetcher);

  const [staffCategory, setStaffCategory] = useState("Management");
  const [designationId, setDesignationId] = useState("");
  const [joiningDate, setJoiningDate] = useState(todayLocalDate());
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await hrApi.ownStaffProfile.create({
        staffCategory: staffCategory || undefined,
        designationId: designationId ? Number(designationId) : undefined,
        joiningDate: joiningDate || undefined,
      });
      toast.success(tm("created"));
      onCreated();
    } catch (err) {
      const raw = (err as ServerError)?.info?.message;
      toast.error((Array.isArray(raw) ? raw.join(", ") : raw) || tm("failed"));
    } finally {
      setSaving(false);
    }
  }

  const field =
    "block w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm text-gray-900 focus:border-brand focus:ring-brand/40";

  return (
    <form onSubmit={submit} className="rounded-xl border border-gray-200 bg-white p-4 space-y-4">
      <div className="flex items-start gap-3">
        <UserPlus aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
        <div>
          <p className="text-sm font-semibold text-gray-800">{tm("title")}</p>
          <p className="mt-1 text-xs text-gray-600 leading-relaxed">{tm("body")}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block text-xs font-medium text-gray-700">
          {ts("form.staffCategory")}
          <select value={staffCategory} onChange={(e) => setStaffCategory(e.target.value)} className={`${field} mt-1`}>
            <option value="Management">{ts("staffCategory.management")}</option>
            <option value="Admin Staff">{ts("staffCategory.admin")}</option>
            <option value="Teaching Staff">{ts("staffCategory.teaching")}</option>
            <option value="Support Staff">{ts("staffCategory.support")}</option>
          </select>
        </label>
        <label className="block text-xs font-medium text-gray-700">
          {ts("form.designation")}
          <select value={designationId} onChange={(e) => setDesignationId(e.target.value)} className={`${field} mt-1`}>
            <option value="">{ts("form.selectDesignation")}</option>
            {designations.map((d) => (
              <option key={d.id} value={d.id}>{d.title}</option>
            ))}
          </select>
        </label>
        <div className="text-xs font-medium text-gray-700">
          {ts("form.joiningDate")}
          <div className="mt-1">
            <AppDatePicker name="joiningDate" value={joiningDate} onChange={(v) => setJoiningDate(v)} />
          </div>
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-gray-500">{tm("sameLogin")}</p>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-brand-contrast hover:bg-brand-deep disabled:opacity-60"
        >
          {saving ? tm("creating") : tm("create")}
        </button>
      </div>
    </form>
  );
}
