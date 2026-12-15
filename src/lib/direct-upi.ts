// Direct UPI fee payments: the parent pays the school's own UPI ID, enters the
// 12-digit UTR, and fee staff approve it against the bank statement.
// Backend: sms-backend `fees/upi/*` (DirectUpiController).
import { API_BASE_URL } from "@/lib/api";
import { authFetch } from "@/lib/auth";

export type UpiClaimStatus =
    | "AWAITING_UTR"
    | "PENDING"
    | "APPROVED"
    | "REJECTED"
    | "CANCELLED"
    | "EXPIRED";

/** The school's UPI account, as its super admin sees it in Settings. */
export interface UpiAccountSettings {
    gateway: "RAZORPAY" | "DIRECT_UPI";
    upiVpa: string | null;
    upiPayeeName: string | null;
    upiBankName: string | null;
}

export interface GatewayConfig {
    gateway: "RAZORPAY" | "DIRECT_UPI";
    directUpiReady: boolean;
    upiVpa: string | null;
    upiPayeeName: string | null;
}

/** What a parent sees of their own payment. */
export interface ParentClaim {
    id: number;
    ref: string;
    studentId: number;
    academicYear: string;
    feeMonths: string[];
    amount: number;
    payeeVpa: string;
    payeeName: string;
    status: UpiClaimStatus;
    utr: string | null;
    utrSubmittedAt: string | null;
    amountReceived: number | null;
    receiptNumber: string | null;
    rejectReason: string | null;
    /** Only when the school cancelled it: their reason. */
    cancelReason: string | null;
    expiresAt: string;
    createdAt: string;
    decidedAt: string | null;
    /** upi://pay link; only while the claim is waiting for its UTR. */
    upiLink: string | null;
}

export interface StaffClaim {
    id: number;
    ref: string;
    status: UpiClaimStatus;
    student: {
        id: number;
        name?: string;
        admissionNumber?: string | null;
        className?: string | null;
        sectionName?: string | null;
    };
    academicYear: string;
    feeMonths: string[];
    amount: number;
    payeeVpa: string;
    utr: string | null;
    utrSubmittedAt: string | null;
    createdAt: string;
    expiresAt: string;
    amountReceived: number | null;
    excessAmount: number;
    excessHandling: "NEXT_DUE" | "REFUND" | null;
    receiptNumber: string | null;
    rejectReason: string | null;
    decisionNote: string | null;
    decidedAt: string | null;
    decidedBy: { id: number; name: string } | null;
}

export interface ClaimDetail extends StaffClaim {
    /** The child's registered mobiles, to call the parent before deciding. */
    parentPhones: string[];
    payerNote: string | null;
    dues: { monthKey: string; label: string; outstanding: number; status: string }[];
    duesError: string | null;
    owedNow: number;
    warnings: string[];
    recentPayments: {
        receiptNumber: string;
        feeMonth: string;
        amountPaid: number;
        paymentMethod: string;
        paymentDate: string;
        utr: string | null;
        upiClaimId: number | null;
    }[];
    utrHistory: {
        source: "ONLINE_CLAIM" | "COUNTER";
        upiClaimId: number | null;
        receiptNumber: string | null;
        createdAt: string;
        releasedAt: string | null;
        releasedReason: string | null;
    }[];
    events: {
        action: string;
        actorName: string | null;
        actorRole: string | null;
        ip: string | null;
        details: Record<string, unknown>;
        at: string;
    }[];
}

export interface UpiSummary {
    period: { from: string | null; to: string | null };
    pending: { count: number; amount: number; oldestSubmittedAt: string | null; olderThan2Days: number };
    approved: { count: number; amount: number; avgHoursToDecide: number | null };
    rejected: { count: number; amount: number };
    collectionByMethod: { method: string; receipts: number; amount: number }[];
}

/** Error carrying the backend's message (already readable) and code. */
export class UpiApiError extends Error {
    constructor(message: string, readonly status: number, readonly code?: string) {
        super(message);
    }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await authFetch(`${API_BASE_URL}${path}`, init);
    if (!res.ok) {
        let body: { message?: string | string[]; code?: string } = {};
        try {
            body = await res.json();
        } catch {
            /* empty body */
        }
        const msg = Array.isArray(body.message) ? body.message.join(", ") : body.message;
        throw new UpiApiError(msg || `Request failed (${res.status})`, res.status, body.code);
    }
    return res.json() as Promise<T>;
}

const post = (body?: unknown): RequestInit => ({
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
});

export const directUpi = {
    config: () => call<GatewayConfig>("/fees/upi/config"),
    settings: () => call<UpiAccountSettings>("/fees/upi/settings"),
    updateSettings: (body: { upiVpa: string; upiPayeeName: string; upiBankName: string }) =>
        call<UpiAccountSettings>("/fees/upi/settings", { method: "PATCH", body: JSON.stringify(body) }),
    recordCheck: (upiVpa: string, nameMatched: boolean) =>
        call<{ ok: true }>("/fees/upi/settings/check", post({ upiVpa, nameMatched })),
    createClaim: (studentId: number, academicYear: string, feeMonths: string[]) =>
        call<ParentClaim>("/fees/upi/claims", post({ studentId, academicYear, feeMonths })),
    submitUtr: (id: number, utr: string, payerNote?: string) =>
        call<ParentClaim>(`/fees/upi/claims/${id}/utr`, post({ utr, payerNote: payerNote || undefined })),
    /** Parent: no reason needed. Fee staff: a reason the parent sees. */
    cancel: (id: number, reason?: string) =>
        call<ParentClaim>(`/fees/upi/claims/${id}/cancel`, post(reason ? { reason } : {})),
    forStudent: (studentId: number) => call<ParentClaim[]>(`/fees/upi/claims/student/${studentId}`),

    list: (q: { status?: string; from?: string; to?: string; search?: string; page?: number; limit?: number }) => {
        const p = new URLSearchParams();
        Object.entries(q).forEach(([k, v]) => {
            if (v !== undefined && v !== "") p.set(k, String(v));
        });
        return call<{ total: number; page: number; limit: number; items: StaffClaim[] }>(`/fees/upi/claims?${p}`);
    },
    detail: (id: number) => call<ClaimDetail>(`/fees/upi/claims/${id}`),
    approve: (id: number, body: { amountReceived: number; excessHandling?: "NEXT_DUE" | "REFUND"; note?: string }) =>
        call<ClaimDetail>(`/fees/upi/claims/${id}/approve`, post(body)),
    reject: (id: number, reason: string) => call<ClaimDetail>(`/fees/upi/claims/${id}/reject`, post({ reason })),
    summary: (from?: string, to?: string) => {
        const p = new URLSearchParams();
        if (from) p.set("from", from);
        if (to) p.set("to", to);
        return call<UpiSummary>(`/fees/upi/summary?${p}`);
    },
};

/** Exactly 12 digits once spaces and dashes are removed. */
export function cleanUtr(input: string): string | null {
    const d = input.replace(/[\s-]/g, "");
    return /^[0-9]{12}$/.test(d) ? d : null;
}

/** Phones and tablets can open a UPI app from a upi:// link; desktops cannot. */
export function canOpenUpiApp(): boolean {
    if (typeof navigator === "undefined") return false;
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/**
 * "2026-11" → "Nov 2026" in the reader's language; the one-time fee key
 * (ANNUAL-<year>) reads as `annualLabel`.
 */
export function formatFeeMonths(keys: string[], intlLocale: string, annualLabel: string): string {
    return keys
        .map((k) => {
            const m = /^(\d{4})-(\d{2})$/.exec(k);
            if (!m) return k.startsWith("ANNUAL") ? annualLabel : k;
            return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleDateString(intlLocale, {
                month: "short",
                year: "numeric",
            });
        })
        .join(", ");
}
