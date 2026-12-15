'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CheckCircle2 } from 'lucide-react';
import { INTL_LOCALE, type Locale } from '@/i18n/config';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Money } from '@/components/ui/Money';
import { Field, Input } from '@/components/ui/Field';
import { Note } from '@/components/ui/Panel';
import { Loader } from '@/components/ui/Loader';
import { canOpenUpiApp, cleanUtr, directUpi, type ParentClaim } from '@/lib/direct-upi';
import UpiQrBlock from './UpiQrBlock';
import UtrReader from './UtrReader';

/**
 * Parent pays the school's own UPI ID (no gateway), then enters the UTR.
 * Paying is by the QR (scanned, or saved and picked from the gallery in the
 * UPI app on the same phone) or by typing the UPI ID and amount: both work
 * with every bank. There is no "Open UPI app" button: a UPI app opened by
 * another app was refused for the school's merchant UPI ID (IDFC) and for
 * personal ones (PhonePe, GPay), 2026-12-15. The UTR can be read from a
 * screenshot or a camera photo of the success screen; it only fills the box
 * for the parent to check. Opening this either starts a new payment for
 * `feeMonths` (amount locked by the backend) or resumes `resume`, a payment
 * still waiting for its UTR.
 */
export default function DirectUpiPayModal({
    studentId,
    academicYear,
    feeMonths,
    resume,
    startWithCancel = false,
    onClose,
    onChanged,
}: {
    studentId: number;
    academicYear: string;
    feeMonths: string[];
    resume?: ParentClaim | null;
    /** Open a resumed payment straight at "cancel it?". */
    startWithCancel?: boolean;
    onClose: () => void;
    /** Called after the payment was created, submitted or cancelled. */
    onChanged: () => void;
}) {
    const t = useTranslations('directUpi.pay');
    const locale = useLocale() as Locale;
    const [claim, setClaim] = useState<ParentClaim | null>(resume ?? null);
    const [error, setError] = useState<string | null>(null);
    const [utr, setUtr] = useState('');
    const [utrTouched, setUtrTouched] = useState(false);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [confirmCancel, setConfirmCancel] = useState(startWithCancel && !!resume);
    const mobile = canOpenUpiApp();
    const started = useRef(false);
    const cancelNote = useRef<HTMLDivElement>(null);

    // "Cancel this payment" sits at the bottom; its warning is at the top.
    useEffect(() => {
        if (confirmCancel) cancelNote.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [confirmCancel]);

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
                        {confirmCancel && (
                            <div ref={cancelNote}>
                                <Note pigment="attn" title={t('cancelTitle')}>
                                    {t('cancelWarn')}
                                </Note>
                            </div>
                        )}

                        {/* Who and how much */}
                        <div className="rounded-lg border border-line bg-surface-secondary p-4">
                            <div className="text-[13px] text-ink-muted">{t('payTo', { name: claim.payeeName })}</div>
                            <div className="mt-1 font-display text-2xl">
                                <Money symbol amount={claim.amount} />
                            </div>
                            <div className="tabular mt-2 break-all text-[13px]">
                                {t('upiId')}: {claim.payeeVpa}
                            </div>
                            <div className="tabular text-[12px] text-ink-muted">
                                {t('ref')}: {claim.ref}
                            </div>
                            <p className="mt-2 text-[12.5px] text-ink">{t('exactAmount')}</p>
                        </div>

                        {/* Step 1: pay */}
                        {claim.upiLink && (
                            <div className="space-y-3">
                                <p className="text-[13.5px] text-ink">1. {mobile ? t('stepSaveQr') : t('stepScan')}</p>
                                <UpiQrBlock
                                    link={claim.upiLink}
                                    payeeName={claim.payeeName}
                                    vpa={claim.payeeVpa}
                                    amount={claim.amount}
                                    amountText={`₹${claim.amount.toLocaleString('en-IN')}`}
                                    refCode={claim.ref}
                                    size={mobile ? 160 : 200}
                                />
                            </div>
                        )}

                        {/* Step 2: UTR */}
                        <div className="space-y-3">
                            <p className="text-[13.5px] text-ink">2. {t('stepUtr')}</p>
                            <UtrReader
                                amount={claim.amount}
                                amountText={`₹${claim.amount.toLocaleString(INTL_LOCALE[locale])}`}
                                onUtr={(u) => {
                                    setUtr(u);
                                    setUtrTouched(true);
                                }}
                            />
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
                                    onChange={(e) => setUtr(e.target.value)}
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
                    {claim && !submitted && confirmCancel && (
                        <>
                            <Button variant="ghost" onClick={() => setConfirmCancel(false)} disabled={busy}>
                                {t('cancelBack')}
                            </Button>
                            <Button variant="destructive" onClick={cancel} disabled={busy}>
                                {t('cancelYes')}
                            </Button>
                        </>
                    )}
                    {claim && !submitted && !confirmCancel && (
                        <>
                            <Button variant="ghost" onClick={() => setConfirmCancel(true)} disabled={busy}>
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
