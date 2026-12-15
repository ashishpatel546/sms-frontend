'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import QRCode from 'react-qr-code';
import { Check, Copy, Download, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { copyText, saveDataUrl, shareImage, upiQrPng } from '@/lib/upi-qr';

/**
 * A UPI payment QR with the ways to pay that work with every bank: typing
 * the UPI ID and amount (Copy buttons), scanning the QR (from this screen,
 * or after Share QR on another person's phone), or Save QR then Scan →
 * gallery in the UPI app (some apps cap that at ₹2,000). There is no "Open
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
    const [busy, setBusy] = useState<'save' | 'share' | null>(null);
    const [notice, setNotice] = useState<'saveFailed' | 'sharedAsSave' | null>(null);

    const copy = async (what: 'vpa' | 'amount') => {
        const text = what === 'vpa' ? vpa : Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
        if (await copyText(text)) {
            setCopied(what);
            setTimeout(() => setCopied((c) => (c === what ? null : c)), 1500);
        }
    };

    const picture = () => upiQrPng({ link, payeeName, vpa, amount: amountText, ref: refCode });
    const fileName = `upi-${refCode}.png`;

    const save = async () => {
        setBusy('save');
        setNotice(null);
        try {
            saveDataUrl(await picture(), fileName);
        } catch {
            setNotice('saveFailed');
        } finally {
            setBusy(null);
        }
    };

    const share = async () => {
        setBusy('share');
        setNotice(null);
        try {
            const png = await picture();
            const text = t('shareText', { amount: amountText, name: payeeName, vpa, ref: refCode });
            if ((await shareImage(png, fileName, text)) === 'unsupported') {
                // Older app or a desktop: save it, to send from the gallery.
                saveDataUrl(png, fileName);
                setNotice('sharedAsSave');
            }
        } catch {
            setNotice('saveFailed');
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="space-y-3">
            <div className="mx-auto w-fit rounded-lg bg-white p-3">
                <QRCode value={link} size={size} aria-label={t('qrLabel')} />
            </div>
            <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" onClick={() => void copy('vpa')}>
                    {copied === 'vpa' ? <Check /> : <Copy />} {copied === 'vpa' ? t('copied') : t('copyVpa')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => void copy('amount')}>
                    {copied === 'amount' ? <Check /> : <Copy />} {copied === 'amount' ? t('copied') : t('copyAmount')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => void share()} disabled={busy !== null}>
                    <Share2 /> {busy === 'share' ? t('preparing') : t('shareQr')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => void save()} disabled={busy !== null}>
                    <Download /> {busy === 'save' ? t('saving') : t('saveQr')}
                </Button>
            </div>
            {notice && <p className="text-[12px] text-ink-muted">{t(notice)}</p>}
        </div>
    );
}
