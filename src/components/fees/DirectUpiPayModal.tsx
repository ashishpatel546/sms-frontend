'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import QRCode from 'react-qr-code';
import { CheckCircle2, Copy, Smartphone } from 'lucide-react';
import { INTL_LOCALE, type Locale } from '@/i18n/config';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Money } from '@/components/ui/Money';
import { Field, Input } from '@/components/ui/Field';
import { Note } from '@/components/ui/Panel';
import type { Pigment } from '@/components/ui/pigment';
import { Loader } from '@/components/ui/Loader';
import { canOpenUpiApp, cleanUtr, directUpi, type ParentClaim } from '@/lib/direct-upi';
import { nativeApp, useInNativeApp, useNativeUpiResult, type NativeUpiResult } from '@/lib/native-app';

/** How each answer from the UPI app is shown (inside our Android app). */
const RESULT_NOTE: Record<
    NativeUpiResult['status'],
    { pigment: Pigment; key: 'success' | 'pending' | 'failed' | 'cancelled' | 'noApp' | 'unknown' }
> = {
    SUCCESS: { pigment: 'success', key: 'success' },
    PENDING: { pigment: 'attn', key: 'pending' },
    FAILED: { pigment: 'danger', key: 'failed' },
    CANCELLED: { pigment: 'attn', key: 'cancelled' },
    NO_APP: { pigment: 'danger', key: 'noApp' },
    UNKNOWN: { pigment: 'attn', key: 'unknown' },
};

/**
 * Parent pays the school's own UPI ID (no gateway), then enters the UTR.
 * Inside our Android app the button hands the payment to the parent's UPI
 * app through the app, which brings back the UTR when the UPI app shares
 * one; it is filled in for the parent to check, never submitted on its own.
 * Opening it either starts a new payment for `feeMonths` (amount locked by
 * the backend) or resumes `resume`, a payment still waiting for its UTR.
 */
export default function DirectUpiPayModal({
    studentId,
    academicYear,
    feeMonths,
    resume,
    onClose,
    onChanged,
}: {
    studentId: number;
    academicYear: string;
    feeMonths: string[];
    resume?: ParentClaim | null;
    onClose: () => void;
    /** Called after the payment was created, submitted or cancelled. */
    onChanged: () => void;
}) {
    const t = useTranslations('directUpi.pay');
    const locale = useLocale() as Locale;
    const [claim, setClaim] = useState<ParentClaim | null>(resume ?? null);
    const [error, setError] = useState<string | null>(null);
    const [typedUtr, setTypedUtr] = useState<string | null>(null);
    const [utrTouched, setUtrTouched] = useState(false);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [copied, setCopied] = useState(false);
    const mobile = canOpenUpiApp();
    const inApp = useInNativeApp();
    const appResult = useNativeUpiResult(claim?.ref);
    const started = useRef(false);
    // What the parent typed wins; until they type, the UTR the UPI app sent.
    const utr = typedUtr ?? appResult?.utr ?? '';
    const resultNote = appResult ? RESULT_NOTE[appResult.status] : null;
    // A success without a UTR asks the parent to look it up in the app.
    const resultKey =
        resultNote && appResult?.status === 'SUCCESS' && !appResult.utr ? 'successNoUtr' : resultNote?.key;

    useEffect(() => {
        if (resume || started.current) return;
        started.current = true;
        directUpi
            .createClaim(studentId, academicYear, feeMonths)
            .then((c) => {
                setClaim(c);
                onChanged();
            })
            .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    }, [resume, studentId, academicYear, feeMonths, onChanged]);

    const cleaned = cleanUtr(utr);
    const submit = async () => {
        if (!claim || !cleaned) return;
        setBusy(true);
        setError(null);
        try {
            setClaim(await directUpi.submitUtr(claim.id, cleaned, note.trim() || undefined));
            onChanged();
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setBusy(false);
        }
    };

    const cancel = async () => {
        if (!claim) return;
        setBusy(true);
        try {
            await directUpi.cancel(claim.id);
            onChanged();
            onClose();
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
            setBusy(false);
        }
    };

    const copyVpa = async () => {
        if (!claim) return;
        try {
            await navigator.clipboard.writeText(claim.payeeVpa);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            /* clipboard blocked: the ID is on screen to type */
        }
    };

    const submitted = claim && claim.status !== 'AWAITING_UTR';

    return (
        <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
            <DialogContent className="sm:max-w-md max-h-[92dvh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{submitted ? t('doneTitle') : t('title')}</DialogTitle>
                </DialogHeader>

                {!claim ? (
                    error ? (
                        <Note pigment="danger">{error}</Note>
                    ) : (
                        <div className="grid place-items-center py-10">
                            <Loader text={t('creating')} />
                        </div>
                    )
                ) : submitted ? (
                    <div className="space-y-4 text-center">
                        <div className="mx-auto grid size-14 place-items-center rounded-full bg-accent-success-tint text-accent-success-deep">
                            <CheckCircle2 className="size-7" aria-hidden />
                        </div>
                        <p className="text-[14px] text-ink">
                            {t('doneBody', {
                                amount: claim.amount.toLocaleString(INTL_LOCALE[locale]),
                                utr: claim.utr ?? '',
                            })}
                        </p>
                        <p className="tabular text-[12px] text-ink-muted">
                            {t('ref')}: {claim.ref}
                        </p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {/* Who and how much */}
                        <div className="rounded-lg border border-line bg-surface-secondary p-4">
                            <div className="text-[13px] text-ink-muted">{t('payTo', { name: claim.payeeName })}</div>
                            <div className="mt-1 font-display text-2xl">
                                <Money symbol amount={claim.amount} />
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-2">
                                <span className="tabular truncate text-[13px]">
                                    {t('upiId')}: {claim.payeeVpa}
                                </span>
                                <Button variant="ghost" size="xs" onClick={copyVpa}>
                                    <Copy /> {copied ? t('copied') : t('copy')}
                                </Button>
                            </div>
                            <div className="tabular text-[12px] text-ink-muted">
                                {t('ref')}: {claim.ref}
                            </div>
                        </div>

                        {/* Step 1: pay */}
                        {claim.upiLink && (
                            <div className="space-y-3">
                                {mobile ? (
                                    <>
                                        <p className="text-[13.5px] text-ink">1. {t('stepOpenApp')}</p>
                                        {inApp ? (
                                            <Button
                                                variant="primary"
                                                size="lg"
                                                block
                                                onClick={() => nativeApp()?.payUpi(claim.upiLink!, claim.ref)}
                                            >
                                                <Smartphone /> {t('openApp')}
                                            </Button>
                                        ) : (
                                            <Button variant="primary" size="lg" block render={<a href={claim.upiLink} />}>
                                                <Smartphone /> {t('openApp')}
                                            </Button>
                                        )}
                                        {resultNote && resultKey && (
                                            <Note pigment={resultNote.pigment}>{t(`appResult.${resultKey}`)}</Note>
                                        )}
                                        <p className="text-center text-[12px] text-ink-muted">{t('orScan')}</p>
                                    </>
                                ) : (
                                    <p className="text-[13.5px] text-ink">1. {t('stepScan')}</p>
                                )}
                                <div className="mx-auto w-fit rounded-lg bg-white p-3">
                                    <QRCode value={claim.upiLink} size={mobile ? 150 : 200} aria-label={t('stepScan')} />
                                </div>
                            </div>
                        )}

                        {/* Step 2: UTR */}
                        <div className="space-y-3">
                            <p className="text-[13.5px] text-ink">2. {t('stepUtr')}</p>
                            <Field
                                label={t('utrLabel')}
                                htmlFor="upi-utr"
                                required
                                hint={t('utrHelp')}
                                error={utrTouched && utr && !cleaned ? t('utrInvalid') : undefined}
                            >
                                <Input
                                    id="upi-utr"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    className="tabular"
                                    placeholder={t('utrPlaceholder')}
                                    value={utr}
                                    maxLength={20}
                                    onChange={(e) => setTypedUtr(e.target.value)}
                                    onBlur={() => setUtrTouched(true)}
                                />
                            </Field>
                            <Field label={t('noteLabel')} htmlFor="upi-note">
                                <Input id="upi-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
                            </Field>
                            <p className="text-[12px] text-ink-muted">
                                {t('expiresAt', {
                                    time: new Date(claim.expiresAt).toLocaleString(INTL_LOCALE[locale], {
                                        day: 'numeric',
                                        month: 'short',
                                        hour: 'numeric',
                                        minute: '2-digit',
                                    }),
                                })}{' '}
                                {t('notPaidHint')}
                            </p>
                        </div>

                        {error && <Note pigment="danger">{error}</Note>}
                    </div>
                )}

                <DialogFooter className="mt-2 flex-col gap-2 sm:flex-row">
                    {claim && !submitted && (
                        <>
                            <Button variant="ghost" onClick={cancel} disabled={busy}>
                                {t('cancel')}
                            </Button>
                            <Button variant="primary" onClick={submit} disabled={!cleaned || busy}>
                                {busy ? t('submitting') : t('submit')}
                            </Button>
                        </>
                    )}
                    {(submitted || !claim) && (
                        <Button variant="outline" onClick={onClose}>
                            {t('close')}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
