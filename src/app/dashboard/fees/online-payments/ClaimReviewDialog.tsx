'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Landmark, Phone } from 'lucide-react';
import { INTL_LOCALE, type Locale } from '@/i18n/config';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { StatusChip } from '@/components/ui/StatusChip';
import { Money } from '@/components/ui/Money';
import { Detail, DetailGrid, Note } from '@/components/ui/Panel';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { ErrorState } from '@/components/ui/EmptyState';
import { Loader } from '@/components/ui/Loader';
import { useReadOnlySession, READ_ONLY_TITLE } from '@/lib/support-session';
import { directUpi, formatFeeMonths, type ClaimDetail } from '@/lib/direct-upi';
import { CLAIM_PIGMENT } from './claim-pigment';

type Excess = 'NEXT_DUE' | 'REFUND';

const METHODS: string[] = ['DIRECT_UPI', 'RAZORPAY', 'UPI', 'CASH', 'CARD', 'CHEQUE', 'ONLINE'];
type MethodKey = 'DIRECT_UPI' | 'RAZORPAY' | 'UPI' | 'CASH' | 'CARD' | 'CHEQUE' | 'ONLINE';
const ACTIONS: string[] = ['CREATED', 'UTR_SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'REMINDED'];
type ActionKey = 'CREATED' | 'UTR_SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED' | 'REMINDED';

/**
 * One Direct UPI claim: what the parent says they paid, what those months owe
 * now, the student's recent payments and the claim's full history; plus the
 * approve (with amount actually received) and reject actions. Less money
 * than owed is a part payment: staff are asked to call the parent first. A
 * payment still without its UTR can only be cancelled (with a reason the
 * parent sees); money that did arrive is collected at Fee collection with
 * its UTR.
 */
export default function ClaimReviewDialog({
    claimId,
    onClose,
    onDecided,
    toastSuccess,
}: {
    claimId: number;
    onClose: () => void;
    onDecided: () => void;
    toastSuccess: (message: string) => void;
}) {
    const t = useTranslations('directUpi.detail');
    const ts = useTranslations('directUpi.staff');
    const tr = useTranslations('directUpi');
    const locale = useLocale() as Locale;
    const readOnly = useReadOnlySession();
    const fmt = useCallback(
        (iso: string | null | undefined, withTime = true) =>
            iso
                ? new Date(iso).toLocaleString(
                      INTL_LOCALE[locale],
                      withTime
                          ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }
                          : { day: 'numeric', month: 'short', year: 'numeric' },
                  )
                : '—',
        [locale],
    );

    const [claim, setClaim] = useState<ClaimDetail | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [received, setReceived] = useState('');
    const [excess, setExcess] = useState<Excess | ''>('');
    const [note, setNote] = useState('');
    const [reason, setReason] = useState('');
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState<'approve' | 'reject' | 'cancel' | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const c = await directUpi.detail(claimId);
            setLoadError(null);
            setClaim(c);
            setReceived(String(c.amount));
        } catch (e) {
            setLoadError(e instanceof Error ? e.message : String(e));
        }
    }, [claimId]);

    useEffect(() => {
        // Fetching from the API; state is only set after the response.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void load();
    }, [load]);

    const receivedNum = Number(received);
    const receivedValid = received.trim() !== '' && Number.isFinite(receivedNum) && receivedNum > 0;
    const diff = claim && receivedValid ? Math.round((receivedNum - claim.owedNow) * 100) / 100 : 0;
    const needsExcessChoice = claim?.status === 'PENDING' && diff > 0;
    const canApprove = receivedValid && (!needsExcessChoice || excess !== '') && !busy && !readOnly;

    const approve = async () => {
        if (!claim) return;
        setBusy('approve');
        setActionError(null);
        try {
            const c = await directUpi.approve(claim.id, {
                amountReceived: receivedNum,
                excessHandling: needsExcessChoice ? (excess as Excess) : undefined,
                note: note.trim() || undefined,
            });
            setClaim(c);
            setConfirming(false);
            toastSuccess(t('approvedToast', { number: c.receiptNumber ?? '' }));
            onDecided();
        } catch (e) {
            setActionError(e instanceof Error ? e.message : String(e));
            setConfirming(false);
        } finally {
            setBusy(null);
        }
    };

    const reject = async () => {
        if (!claim) return;
        setBusy('reject');
        setActionError(null);
        try {
            const c = await directUpi.reject(claim.id, reason.trim());
            setClaim(c);
            toastSuccess(t('rejectedToast'));
            onDecided();
        } catch (e) {
            setActionError(e instanceof Error ? e.message : String(e));
        } finally {
            setBusy(null);
        }
    };

    const cancelClaim = async () => {
        if (!claim) return;
        setBusy('cancel');
        setActionError(null);
        try {
            await directUpi.cancel(claim.id, reason.trim());
            setClaim(await directUpi.detail(claim.id));
            toastSuccess(t('cancelledToast'));
            onDecided();
        } catch (e) {
            setActionError(e instanceof Error ? e.message : String(e));
        } finally {
            setBusy(null);
        }
    };

    const excessLabel = useMemo(
        () => ({ NEXT_DUE: t('nextDue'), REFUND: t('refund') }),
        [t],
    );

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-2xl max-h-[92dvh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex flex-wrap items-center gap-2">
                        {claim ? t('title', { ref: claim.ref }) : ts('title')}
                        {claim && (
                            <StatusChip pigment={CLAIM_PIGMENT[claim.status]} label={ts(`status.${claim.status}`)} size="sm" />
                        )}
                    </DialogTitle>
                </DialogHeader>

                {loadError ? (
                    <ErrorState description={loadError} onRetry={() => void load()} />
                ) : !claim ? (
                    <div className="grid place-items-center py-10">
                        <Loader />
                    </div>
                ) : (
                    <div className="space-y-5">
                        <DetailGrid columns={2}>
                            <Detail label={t('student')}>
                                {claim.student.name}
                                {claim.student.className ? ` · ${claim.student.className}` : ''}
                                {claim.student.sectionName ? ` ${claim.student.sectionName}` : ''}
                            </Detail>
                            <Detail label={t('months')} mono>
                                {formatFeeMonths(claim.feeMonths, INTL_LOCALE[locale], tr('annualFee'))}
                            </Detail>
                            <Detail label={t('claimed')}>
                                <Money symbol amount={claim.amount} />
                            </Detail>
                            {claim.status === 'PENDING' && (
                                <Detail label={t('owedNow')}>
                                    <Money symbol amount={claim.owedNow} tone={claim.owedNow < claim.amount ? 'owing' : 'default'} />
                                </Detail>
                            )}
                            <Detail label={t('utr')} mono>
                                {claim.utr ?? '—'}
                            </Detail>
                            <Detail label={t('submitted')} mono>
                                {fmt(claim.utrSubmittedAt)}
                            </Detail>
                            {claim.parentPhones.length > 0 && (
                                <Detail label={t('parentPhone')} mono>
                                    <span className="flex flex-wrap gap-x-3 gap-y-1">
                                        {claim.parentPhones.map((p) => (
                                            <a key={p} href={`tel:${p}`} className="inline-flex min-h-8 items-center gap-1 text-brand hover:underline">
                                                <Phone className="size-3.5" aria-hidden />
                                                {p}
                                            </a>
                                        ))}
                                    </span>
                                </Detail>
                            )}
                        </DetailGrid>

                        {claim.payerNote && (
                            <Note pigment="info" title={t('payerNote')}>
                                {claim.payerNote}
                            </Note>
                        )}

                        {claim.warnings.map((w) => (
                            <Note key={w} pigment="attn" icon={<AlertTriangle />}>
                                {w}
                            </Note>
                        ))}

                        {claim.status === 'PENDING' && claim.utr && (
                            <Note pigment="info" icon={<Landmark />}>
                                {t('checkHint', {
                                    utr: claim.utr,
                                    amount: claim.amount.toLocaleString(INTL_LOCALE[locale]),
                                    date: fmt(claim.createdAt, false),
                                })}
                            </Note>
                        )}

                        {/* Decision already taken */}
                        {claim.status === 'APPROVED' && (
                            <Note pigment="success" title={t('receipt', { number: claim.receiptNumber ?? '' })}>
                                <div>{t('approvedBy', { name: claim.decidedBy?.name ?? '—', date: fmt(claim.decidedAt) })}</div>
                                <div>
                                    {ts('colAmount')}: <Money symbol amount={claim.amountReceived} />
                                </div>
                                {claim.excessAmount > 0 && claim.excessHandling && (
                                    <div>
                                        {t('excessDone', {
                                            amount: claim.excessAmount.toLocaleString(INTL_LOCALE[locale]),
                                            how: excessLabel[claim.excessHandling],
                                        })}
                                    </div>
                                )}
                                {claim.decisionNote && <div className="italic">{claim.decisionNote}</div>}
                            </Note>
                        )}
                        {claim.status === 'REJECTED' && (
                            <Note pigment="danger" title={t('rejectedBy', { name: claim.decidedBy?.name ?? '—', date: fmt(claim.decidedAt) })}>
                                {claim.rejectReason}
                                <div className="mt-1">{t('collectLater')}</div>
                            </Note>
                        )}
                        {claim.status === 'CANCELLED' && claim.decidedBy && (
                            <Note pigment="info" title={t('cancelledBy', { name: claim.decidedBy.name, date: fmt(claim.decidedAt) })}>
                                {claim.decisionNote}
                            </Note>
                        )}
                        {claim.status === 'EXPIRED' && <Note pigment="info">{t('expiredNote')}</Note>}

                        {actionError && <Note pigment="danger">{actionError}</Note>}

                        {/* Decide */}
                        {claim.status === 'PENDING' && (
                            <div className="grid gap-5 md:grid-cols-2">
                                <div className="space-y-3 rounded-lg border border-line p-4">
                                    <Field label={t('amountReceived')} htmlFor="upi-received" required>
                                        <Input
                                            id="upi-received"
                                            inputMode="decimal"
                                            className="tabular"
                                            value={received}
                                            onChange={(e) => {
                                                setReceived(e.target.value.replace(/[^0-9.]/g, ''));
                                                setConfirming(false);
                                            }}
                                        />
                                    </Field>
                                    {receivedValid && diff < 0 && (
                                        <Note pigment="attn" icon={<AlertTriangle />} title={t('partialTitle')}>
                                            {t('partialWarn', {
                                                received: receivedNum.toLocaleString(INTL_LOCALE[locale]),
                                                owed: claim.owedNow.toLocaleString(INTL_LOCALE[locale]),
                                                short: Math.abs(diff).toLocaleString(INTL_LOCALE[locale]),
                                            })}
                                        </Note>
                                    )}
                                    {needsExcessChoice && (
                                        <fieldset className="space-y-2">
                                            <legend className="text-[13px] text-ink">
                                                {t('excessQuestion', { amount: diff.toLocaleString(INTL_LOCALE[locale]) })}
                                            </legend>
                                            {(['NEXT_DUE', 'REFUND'] as Excess[]).map((opt) => (
                                                <label key={opt} className="flex min-h-11 cursor-pointer items-center gap-2 text-[13.5px]">
                                                    <input
                                                        type="radio"
                                                        name="upi-excess"
                                                        value={opt}
                                                        checked={excess === opt}
                                                        onChange={() => {
                                                            setExcess(opt);
                                                            setConfirming(false);
                                                        }}
                                                    />
                                                    {excessLabel[opt]}
                                                </label>
                                            ))}
                                        </fieldset>
                                    )}
                                    <Field label={t('note')} htmlFor="upi-note">
                                        <Input id="upi-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
                                    </Field>
                                    {confirming ? (
                                        <div className="space-y-2">
                                            <p className="text-[13px]">
                                                {t('confirmApprove', {
                                                    amount: receivedNum.toLocaleString(INTL_LOCALE[locale]),
                                                    name: claim.student.name ?? '',
                                                })}
                                            </p>
                                            <div className="flex gap-2">
                                                <Button variant="primary" onClick={approve} disabled={!canApprove}>
                                                    {busy === 'approve' ? t('approving') : t('approve')}
                                                </Button>
                                                <Button variant="ghost" onClick={() => setConfirming(false)} disabled={!!busy}>
                                                    {t('close')}
                                                </Button>
                                            </div>
                                        </div>
                                    ) : (
                                        <Button
                                            variant="primary"
                                            block
                                            disabled={!canApprove}
                                            title={readOnly ? READ_ONLY_TITLE : undefined}
                                            onClick={() => setConfirming(true)}
                                        >
                                            {t('approve')}
                                        </Button>
                                    )}
                                </div>
                                <div className="space-y-3 rounded-lg border border-line p-4">
                                    <Field label={t('rejectReason')} htmlFor="upi-reason">
                                        <Textarea
                                            id="upi-reason"
                                            rows={3}
                                            maxLength={500}
                                            placeholder={t('rejectPlaceholder')}
                                            value={reason}
                                            onChange={(e) => setReason(e.target.value)}
                                        />
                                    </Field>
                                    <Button
                                        variant="destructive"
                                        block
                                        disabled={reason.trim().length < 3 || !!busy || readOnly}
                                        title={readOnly ? READ_ONLY_TITLE : undefined}
                                        onClick={reject}
                                    >
                                        {busy === 'reject' ? t('rejecting') : t('reject')}
                                    </Button>
                                    <p className="text-[12px] text-ink-muted">{t('rejectHint')}</p>
                                </div>
                            </div>
                        )}

                        {/* No UTR yet: the parent completes or cancels it; staff can only cancel */}
                        {claim.status === 'AWAITING_UTR' && (
                            <div className="space-y-3 rounded-lg border border-line p-4">
                                <p className="text-[13px] text-ink">
                                    {t('awaitingNote', { time: fmt(claim.expiresAt) })}
                                </p>
                                <Field label={t('cancelReason')} htmlFor="upi-cancel-reason">
                                    <Textarea
                                        id="upi-cancel-reason"
                                        rows={2}
                                        maxLength={500}
                                        placeholder={t('cancelPlaceholder')}
                                        value={reason}
                                        onChange={(e) => setReason(e.target.value)}
                                    />
                                </Field>
                                <Button
                                    variant="destructive"
                                    disabled={reason.trim().length < 3 || !!busy || readOnly}
                                    title={readOnly ? READ_ONLY_TITLE : undefined}
                                    onClick={cancelClaim}
                                >
                                    {busy === 'cancel' ? t('cancelling') : t('cancelPayment')}
                                </Button>
                            </div>
                        )}

                        {/* Context for the decision */}
                        <section>
                            <h3 className="eyebrow mb-2">{t('recentPayments')}</h3>
                            {claim.recentPayments.length === 0 ? (
                                <p className="text-[13px] text-ink-muted">{t('noRecent')}</p>
                            ) : (
                                <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
                                    {claim.recentPayments.map((p, i) => (
                                        <li key={`${p.receiptNumber}-${p.feeMonth}-${i}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                                            <span className="tabular">
                                                {formatFeeMonths([p.feeMonth], INTL_LOCALE[locale], tr('annualFee'))} · {p.receiptNumber}
                                            </span>
                                            <span className="text-ink-muted">
                                                {p.upiClaimId
                                                    ? ts('method.DIRECT_UPI')
                                                    : METHODS.includes(p.paymentMethod)
                                                      ? ts(`method.${p.paymentMethod as MethodKey}`)
                                                      : p.paymentMethod}
                                                {p.utr ? ` · ${p.utr}` : ''}
                                            </span>
                                            <span className="tabular">
                                                <Money symbol amount={p.amountPaid} /> · {fmt(p.paymentDate, false)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>

                        {claim.utrHistory.length > 1 && (
                            <section>
                                <h3 className="eyebrow mb-2">{t('utrHistory')}</h3>
                                <ul className="space-y-1 text-[13px]">
                                    {claim.utrHistory.map((h, i) => (
                                        <li key={i} className="tabular">
                                            {fmt(h.createdAt)} · {t(`source.${h.source}`)}
                                            {h.receiptNumber ? ` · ${h.receiptNumber}` : ''}
                                            {h.releasedAt ? ` · ${t('released', { reason: h.releasedReason ?? '' })}` : ''}
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}

                        <section>
                            <h3 className="eyebrow mb-2">{t('history')}</h3>
                            <ol className="space-y-1.5 text-[13px]">
                                {claim.events.map((e, i) => (
                                    <li key={i} className="flex flex-wrap gap-x-2">
                                        <span className="tabular text-ink-muted">{fmt(e.at)}</span>
                                        <span className="font-medium">
                                            {e.action === 'REMINDED' && e.details?.to === 'parent'
                                                ? t('action.REMINDED_PARENT')
                                                : ACTIONS.includes(e.action)
                                                  ? t(`action.${e.action as ActionKey}`)
                                                  : e.action}
                                        </span>
                                        <span className="text-ink-muted">
                                            {e.actorName ? t('by', { name: e.actorName }) : t('system')}
                                            {e.actorRole ? ` (${e.actorRole})` : ''}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </section>
                    </div>
                )}

                <DialogFooter className="mt-2">
                    <Button variant="ghost" onClick={onClose}>
                        {t('close')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
