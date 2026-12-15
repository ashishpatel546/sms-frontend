'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import QRCode from 'react-qr-code';
import { Check, Copy, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { copyText, saveDataUrl, upiQrPng } from '@/lib/upi-qr';

/**
 * A UPI payment QR with the two ways to pay that work with every bank:
 * scanning the QR (on a phone: Save QR, then Scan → gallery in the UPI
 * app) or typing the UPI ID and amount (Copy buttons). There is no "Open
 * UPI app" button on purpose: a UPI app opened by another app is refused
 * for many school UPI IDs.
 */
export default function UpiQrBlock({
    link,
    payeeName,
    vpa,
    amount,
    amountText,
    refCode,
    size = 180,
}: {
    link: string;
    payeeName: string;
    vpa: string;
    /** Rupees, copied as plain digits ("4500" or "4500.50"). */
    amount: number;
    /** Amount as shown, e.g. "₹4,500". */
    amountText: string;
    refCode: string;
    size?: number;
}) {
    const t = useTranslations('directUpi.qr');
    const [copied, setCopied] = useState<'vpa' | 'amount' | null>(null);
    const [saving, setSaving] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);

    const copy = async (what: 'vpa' | 'amount') => {
        const text = what === 'vpa' ? vpa : Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
        if (await copyText(text)) {
            setCopied(what);
            setTimeout(() => setCopied((c) => (c === what ? null : c)), 1500);
        }
    };

    const save = async () => {
        setSaving(true);
        setSaveFailed(false);
        try {
            const png = await upiQrPng({ link, payeeName, vpa, amount: amountText, ref: refCode });
            saveDataUrl(png, `upi-${refCode}.png`);
        } catch {
            setSaveFailed(true);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-3">
            <div className="mx-auto w-fit rounded-lg bg-white p-3">
                <QRCode value={link} size={size} aria-label={t('qrLabel')} />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Button variant="outline" size="sm" onClick={save} disabled={saving}>
                    <Download /> {saving ? t('saving') : t('saveQr')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => void copy('vpa')}>
                    {copied === 'vpa' ? <Check /> : <Copy />} {copied === 'vpa' ? t('copied') : t('copyVpa')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => void copy('amount')}>
                    {copied === 'amount' ? <Check /> : <Copy />} {copied === 'amount' ? t('copied') : t('copyAmount')}
                </Button>
            </div>
            {saveFailed && <p className="text-[12px] text-accent-danger">{t('saveFailed')}</p>}
        </div>
    );
}
