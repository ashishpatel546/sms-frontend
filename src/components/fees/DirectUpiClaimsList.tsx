'use client';

import { useLocale, useTranslations } from 'next-intl';
import { INTL_LOCALE, type Locale } from '@/i18n/config';
import { StatusChip } from '@/components/ui/StatusChip';
import { Money } from '@/components/ui/Money';
import { Button } from '@/components/ui/button';
import type { Pigment } from '@/components/ui/pigment';
import { formatFeeMonths, type ParentClaim, type UpiClaimStatus } from '@/lib/direct-upi';

const PIGMENT: Record<UpiClaimStatus, Pigment> = {
    AWAITING_UTR: 'attn',
    PENDING: 'info',
    APPROVED: 'success',
    REJECTED: 'danger',
    CANCELLED: 'neutral',
    EXPIRED: 'neutral',
};

/**
 * A parent's recent Direct UPI payments for one child, newest first: what is
 * waiting for the school, what was approved (with its receipt) and what was
 * not verified (with the school's reason). A payment still missing its UTR
 * can be resumed (enter the UTR, or pay again from its QR) or cancelled. An
 * expired one says what to do if money was taken.
 */
export default function DirectUpiClaimsList({
    claims,
    onResume,
}: {
    claims: ParentClaim[];
    /** `cancel`: open it straight at "cancel this payment?". */
    onResume: (claim: ParentClaim, cancel?: boolean) => void;
}) {
    const t = useTranslations('directUpi.parent');
    const tr = useTranslations('directUpi');
    const locale = useLocale() as Locale;
    if (claims.length === 0) return null;

    return (
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-soft">
            <h2 className="mb-3 font-bold text-ink">{t('recentTitle')}</h2>
            <ul className="divide-y divide-line">
                {claims.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <Money symbol amount={c.amountReceived ?? c.amount} className="font-semibold" />
                                <StatusChip pigment={PIGMENT[c.status]} label={t(`status.${c.status}`)} size="sm" />
                            </div>
                            <div className="tabular text-[12px] text-ink-muted">
                                {formatFeeMonths(c.feeMonths, INTL_LOCALE[locale], tr('annualFee'))} ·{' '}
                                {new Date(c.utrSubmittedAt ?? c.createdAt).toLocaleDateString(INTL_LOCALE[locale], {
                                    day: 'numeric',
                                    month: 'short',
                                })}
                                {c.utr ? ` · UTR ${c.utr}` : ''}
                            </div>
                            {c.status === 'APPROVED' && c.receiptNumber && (
                                <div className="text-[12px] text-accent-success-deep">{t('receipt', { number: c.receiptNumber })}</div>
                            )}
                            {c.status === 'REJECTED' && c.rejectReason && (
                                <div className="text-[12px] text-accent-danger-deep">{t('reason', { reason: c.rejectReason })}</div>
                            )}
                            {c.status === 'AWAITING_UTR' && (
                                <div className="text-[12px] text-accent-warn-deep">
                                    {t('awaitingHint', {
                                        time: new Date(c.expiresAt).toLocaleString(INTL_LOCALE[locale], {
                                            day: 'numeric',
                                            month: 'short',
                                            hour: 'numeric',
                                            minute: '2-digit',
                                        }),
                                    })}
                                </div>
                            )}
                            {c.status === 'EXPIRED' && (
                                <div className="text-[12px] text-ink-muted">{t('expiredHint')}</div>
                            )}
                            {c.status === 'CANCELLED' && c.cancelReason && (
                                <div className="text-[12px] text-ink-muted">{t('cancelledBySchool', { reason: c.cancelReason })}</div>
                            )}
                        </div>
                        {c.status === 'AWAITING_UTR' && (
                            <div className="flex gap-2">
                                <Button size="sm" variant="ghost" onClick={() => onResume(c, true)}>
                                    {t('cancel')}
                                </Button>
                                <Button size="sm" variant="attn" onClick={() => onResume(c)}>
                                    {t('enterUtr')}
                                </Button>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}
