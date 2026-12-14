// The fee collection dashboard: money received in a period, by the day it was
// paid (IST). Backend: sms-backend `fees/collections` (SUB_ADMIN and above).
import { API_BASE_URL } from "@/lib/api";
import { authFetch } from "@/lib/auth";

/** How the money came in. Counter UPI is `UPI`; parent-submitted UPI is `DIRECT_UPI`. */
export type CollectionMethod =
    | "CASH"
    | "UPI"
    | "DIRECT_UPI"
    | "RAZORPAY"
    | "CHEQUE"
    | "CARD"
    | "ONLINE";

/**
 * Fixed order: the chart colour of a method is its index here (chartTokens'
 * categorical ramp), so a method keeps its colour whichever ones a period has.
 * The third step of the ramp is red, so it goes to the rarely used cheque
 * rather than to Direct UPI, where red would read as "something is wrong".
 */
export const METHOD_ORDER: CollectionMethod[] = ["CASH", "UPI", "CHEQUE", "DIRECT_UPI", "RAZORPAY", "CARD", "ONLINE"];

interface Money {
    count: number;
    amount: number;
}

export interface CollectionsSummary {
    period: { from: string; to: string; bucket: "day" | "month" };
    totals: { amount: number; receipts: number; students: number; online: number };
    adjustments: { refunds: Money; waiveOffs: Money };
    byMethod: { method: string; receipts: number; amount: number }[];
    trend: { date: string; method: string; amount: number }[];
    byClass: { classId: number | null; className: string | null; students: number; receipts: number; amount: number }[];
    byCollector: { userId: number | null; name: string | null; method: string; receipts: number; amount: number }[];
    online: {
        pending: { count: number; amount: number; oldestSubmittedAt: string | null; olderThan2Days: number };
        approved: Money & { avgHoursToDecide: number | null };
        rejected: Money;
        unpaid: Money;
        razorpay: { state: string; count: number; amount: number }[];
    };
}

export interface CollectionReceipt {
    receiptNumber: string;
    paidAt: string;
    method: string;
    amount: number;
    months: string | null;
    academicYear: string | null;
    admissionNumber: string | null;
    student: string | null;
    className: string | null;
    collectedBy: string | null;
    reference: string | null;
}

async function get<T>(path: string): Promise<T> {
    const res = await authFetch(`${API_BASE_URL}${path}`);
    if (!res.ok) {
        let message: string | string[] | undefined;
        try {
            message = (await res.json()).message;
        } catch {
            /* empty body */
        }
        throw new Error((Array.isArray(message) ? message.join(", ") : message) || `Request failed (${res.status})`);
    }
    return res.json() as Promise<T>;
}

export const collections = {
    summary: (from: string, to: string) =>
        get<CollectionsSummary>(`/fees/collections?${new URLSearchParams({ from, to })}`),
    receipts: (from: string, to: string) =>
        get<CollectionReceipt[]>(`/fees/collections/receipts?${new URLSearchParams({ from, to })}`),
};

/** Today in India as YYYY-MM-DD, whatever the device's time zone. */
export function todayIST(): string {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function shift(iso: string, days: number): string {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

export type PeriodPreset = "today" | "week" | "month" | "session" | "custom";

/** The date range of a preset, ending today (IST). Weeks start on Monday; sessions on 1 April. */
export function presetRange(preset: Exclude<PeriodPreset, "custom">): { from: string; to: string } {
    const to = todayIST();
    const [y, m] = to.split("-").map(Number);
    switch (preset) {
        case "today":
            return { from: to, to };
        case "week": {
            const dow = new Date(`${to}T00:00:00Z`).getUTCDay(); // 0 = Sunday
            return { from: shift(to, -((dow + 6) % 7)), to };
        }
        case "month":
            return { from: `${to.slice(0, 7)}-01`, to };
        case "session":
            return { from: `${m >= 4 ? y : y - 1}-04-01`, to };
    }
}

/** Every bucket start between from and to, so days or months with no money still get a bar. */
export function buckets(from: string, to: string, bucket: "day" | "month"): string[] {
    const out: string[] = [];
    if (bucket === "day") {
        for (let d = from; d <= to; d = shift(d, 1)) out.push(d);
        return out;
    }
    let [y, m] = from.split("-").map(Number);
    const end = to.slice(0, 7);
    for (;;) {
        const key = `${y}-${String(m).padStart(2, "0")}`;
        if (key > end) break;
        out.push(`${key}-01`);
        if (++m > 12) {
            m = 1;
            y++;
        }
    }
    return out;
}

/** The days a range covers, both ends included. */
export function rangeDays(from: string, to: string): number {
    return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
}

const CSV_COLUMNS: [keyof CollectionReceipt, string][] = [
    ["receiptNumber", "Receipt"],
    ["paidAt", "Paid at (IST)"],
    ["method", "Method"],
    ["amount", "Amount"],
    ["student", "Student"],
    ["admissionNumber", "Admission number"],
    ["className", "Class"],
    ["months", "Fee months"],
    ["academicYear", "Academic year"],
    ["collectedBy", "Collected by"],
    ["reference", "UTR / reference"],
];

/** The receipts as a CSV file. Headers stay English, like every CSV export here. */
export function receiptsCsv(rows: CollectionReceipt[]): string {
    const cell = (v: unknown) => {
        const s = v == null ? "" : String(v);
        // Quote everything; a leading = + - @ would run as a formula in a spreadsheet.
        return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
    };
    const lines = [CSV_COLUMNS.map(([, h]) => cell(h)).join(",")];
    for (const r of rows) lines.push(CSV_COLUMNS.map(([k]) => cell(r[k])).join(","));
    return "﻿" + lines.join("\r\n");
}
