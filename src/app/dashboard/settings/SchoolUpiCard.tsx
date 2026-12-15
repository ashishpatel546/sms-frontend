"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import QRCode from "react-qr-code";
import { BadgeCheck, IndianRupee, Loader2, Smartphone } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { READ_ONLY_TITLE } from "@/lib/support-session";
import { nativeApp, useInNativeApp } from "@/lib/native-app";
import { canOpenUpiApp, directUpi, UpiApiError, type UpiAccountSettings } from "@/lib/direct-upi";

// Same rule as sms-backend's isValidVpa (direct-upi.rules.ts).
const VPA_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,255}@[a-zA-Z]{2,64}$/;

/**
 * The UPI ID parents' Direct UPI payments go to. Super admin only, and only
 * once the platform has switched the school to Direct UPI (the gateway itself
 * is chosen in Colegio Hub). The backend audit-logs every change and tells
 * fee staff when the UPI ID moves. Renders nothing for schools on Razorpay or
 * without online fee payment.
 *
 * "Verify with ₹1" opens a ₹1 UPI payment to the typed UPI ID. The link has
 * no payee name on purpose, so the name the UPI app shows is the one the bank
 * registered. The admin's answer is activity-logged; saving does not need it.
 */

/** A ₹1 payment link with no `pn`: the UPI app fills in the bank's name. */
function checkLink(vpa: string): string {
    return `upi://pay?pa=${encodeURIComponent(vpa)}&am=1.00&cu=INR&tn=${encodeURIComponent("Colegios UPI check")}`;
}
export function SchoolUpiCard({ readOnly }: { readOnly: boolean }) {
    const t = useTranslations("settings.upi");
    const [saved, setSaved] = useState<UpiAccountSettings | null>(null);
    const [vpa, setVpa] = useState("");
    const [payee, setPayee] = useState("");
    const [bank, setBank] = useState("");
    const [busy, setBusy] = useState(false);
    const [checking, setChecking] = useState<string | null>(null);
    const [verifiedVpa, setVerifiedVpa] = useState<string | null>(null);
    const [recording, setRecording] = useState(false);
    const inApp = useInNativeApp();

    useEffect(() => {
        let cancelled = false;
        directUpi
            .settings()
            .then((s) => {
                if (cancelled) return;
                setSaved(s);
                setVpa(s.upiVpa ?? "");
                setPayee(s.upiPayeeName ?? "");
                setBank(s.upiBankName ?? "");
            })
            .catch(() => {
                /* no feature / not super admin: the card stays hidden */
            });
        return () => {
            cancelled = true;
        };
    }, []);

    if (!saved || saved.gateway !== "DIRECT_UPI") return null;

    const vpaTrim = vpa.trim().toLowerCase();
    const vpaInvalid = vpaTrim !== "" && !VPA_RE.test(vpaTrim);
    const changed =
        vpaTrim !== (saved.upiVpa ?? "") ||
        payee.trim() !== (saved.upiPayeeName ?? "") ||
        bank.trim() !== (saved.upiBankName ?? "");
    const canSave = !readOnly && !busy && changed && vpaTrim !== "" && !vpaInvalid && payee.trim() !== "";

    const save = async () => {
        if (!canSave) return;
        if (vpaTrim !== saved.upiVpa && !confirm(t("confirmChange", { vpa: vpaTrim }))) return;
        setBusy(true);
        try {
            const next = await directUpi.updateSettings({
                upiVpa: vpaTrim,
                upiPayeeName: payee.trim(),
                upiBankName: bank.trim(),
            });
            setSaved(next);
            setVpa(next.upiVpa ?? "");
            setPayee(next.upiPayeeName ?? "");
            setBank(next.upiBankName ?? "");
            toast.success(t("saved"));
        } catch (e) {
            toast.error(e instanceof UpiApiError && e.status === 400 ? e.message : t("saveFailed"));
        } finally {
            setBusy(false);
        }
    };

    const answer = async (nameMatched: boolean) => {
        if (!checking) return;
        setRecording(true);
        try {
            await directUpi.recordCheck(checking, nameMatched);
            if (nameMatched) {
                setVerifiedVpa(checking);
                toast.success(t("checkedOk", { vpa: checking }));
            } else {
                setVerifiedVpa(null);
                toast.error(t("checkedWrong"));
            }
            setChecking(null);
        } catch {
            toast.error(t("checkFailed"));
        } finally {
            setRecording(false);
        }
    };

    const mobile = canOpenUpiApp();
    const canVerify = !readOnly && !busy && vpaTrim !== "" && !vpaInvalid;

    const input =
        "mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-[14px] text-ink outline-none focus:border-brand disabled:opacity-60";

    return (
        <section className="rounded-xl border border-line bg-surface p-5 shadow-soft lg:col-span-2">
            <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand">
                    <IndianRupee className="size-4.5" aria-hidden />
                </span>
                <div className="min-w-0">
                    <h2 className="font-display text-[17px] font-semibold text-ink">{t("title")}</h2>
                    <p className="mt-0.5 max-w-2xl text-[13px] leading-relaxed text-ink-muted">{t("description")}</p>
                </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                <label className="block min-w-0">
                    <span className="text-[12.5px] font-semibold text-ink">{t("vpa")}</span>
                    <input
                        type="text"
                        inputMode="email"
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={vpa}
                        onChange={(e) => setVpa(e.target.value)}
                        placeholder="school@hdfcbank"
                        aria-invalid={vpaInvalid}
                        disabled={readOnly || busy}
                        className={input}
                    />
                    <span className={`mt-1 block text-[12px] ${vpaInvalid ? "text-red-600" : "text-ink-muted"}`}>
                        {vpaInvalid ? t("vpaInvalid") : t("vpaHint")}
                    </span>
                    {verifiedVpa === vpaTrim ? (
                        <span className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-accent-success">
                            <BadgeCheck className="size-4" aria-hidden /> {t("verified")}
                        </span>
                    ) : (
                        <Button
                            variant="outline"
                            size="sm"
                            className="mt-2"
                            disabled={!canVerify}
                            title={readOnly ? READ_ONLY_TITLE : t("verifyHint")}
                            onClick={() => setChecking(vpaTrim)}
                        >
                            {t("verify")}
                        </Button>
                    )}
                </label>
                <label className="block min-w-0">
                    <span className="text-[12.5px] font-semibold text-ink">{t("payee")}</span>
                    <input
                        type="text"
                        value={payee}
                        onChange={(e) => setPayee(e.target.value)}
                        disabled={readOnly || busy}
                        className={input}
                    />
                    <span className="mt-1 block text-[12px] text-ink-muted">{t("payeeHint")}</span>
                </label>
                <label className="block min-w-0">
                    <span className="text-[12.5px] font-semibold text-ink">{t("bank")}</span>
                    <input
                        type="text"
                        value={bank}
                        onChange={(e) => setBank(e.target.value)}
                        placeholder="HDFC Bank"
                        disabled={readOnly || busy}
                        className={input}
                    />
                </label>
            </div>

            <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[12.5px] text-ink-muted">{t("note")}</p>
                <button
                    type="button"
                    onClick={save}
                    disabled={!canSave}
                    title={readOnly ? READ_ONLY_TITLE : undefined}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand px-5 text-[14px] font-semibold text-white transition-opacity enabled:cursor-pointer disabled:opacity-50 sm:w-auto"
                >
                    {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                    {busy ? t("saving") : t("save")}
                </button>
            </div>

            {checking && (
                <Dialog open onOpenChange={(open) => !open && !recording && setChecking(null)}>
                    <DialogContent className="sm:max-w-md max-h-[92dvh] overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle>{t("verifyTitle")}</DialogTitle>
                        </DialogHeader>
                        <div className="space-y-4">
                            <p className="text-[13.5px] leading-relaxed text-ink">
                                {mobile ? t("verifyStepMobile", { vpa: checking }) : t("verifyStepScan", { vpa: checking })}
                            </p>
                            {mobile &&
                                (inApp ? (
                                    <Button
                                        variant="primary"
                                        size="lg"
                                        block
                                        onClick={() => nativeApp()?.payUpi(checkLink(checking), `CHECK-${Date.now()}`)}
                                    >
                                        <Smartphone /> {t("openApp")}
                                    </Button>
                                ) : (
                                    <Button variant="primary" size="lg" block render={<a href={checkLink(checking)} />}>
                                        <Smartphone /> {t("openApp")}
                                    </Button>
                                ))}
                            {!mobile && (
                                <div className="mx-auto w-fit rounded-lg bg-white p-3">
                                    <QRCode value={checkLink(checking)} size={180} aria-label={t("verifyTitle")} />
                                </div>
                            )}
                            <p className="text-[13px] leading-relaxed text-ink-muted">{t("verifyAsk")}</p>
                        </div>
                        <DialogFooter className="mt-2 flex-col gap-2 sm:flex-row">
                            <Button variant="ghost" onClick={() => setChecking(null)} disabled={recording}>
                                {t("cancel")}
                            </Button>
                            <Button variant="outline" onClick={() => answer(false)} disabled={recording}>
                                {t("nameWrong")}
                            </Button>
                            <Button variant="primary" onClick={() => answer(true)} disabled={recording}>
                                {recording && <Loader2 className="size-4 animate-spin" aria-hidden />}
                                {t("nameMatched")}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </section>
    );
}
