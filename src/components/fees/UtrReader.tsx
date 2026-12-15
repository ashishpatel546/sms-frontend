'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Camera, ImageUp, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Note } from '@/components/ui/Panel';
import { findUtr, readText, type UtrReading } from '@/lib/utr-read';

type Outcome = { kind: 'read'; reading: UtrReading } | { kind: 'failed' } | { kind: 'noCamera' };

/**
 * Fills the UTR from the payment's success screen: a screenshot (picked
 * from the gallery) or a photo taken with the camera (when the payment was
 * made on another phone). Reading happens on this device; the picture is
 * not uploaded or kept. The parent still sees and submits the UTR.
 */
export default function UtrReader({
    amount,
    amountText,
    onUtr,
}: {
    amount: number;
    amountText: string;
    onUtr: (utr: string) => void;
}) {
    const t = useTranslations('directUpi.utrScan');
    const fileRef = useRef<HTMLInputElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const [camera, setCamera] = useState(false);
    const [reading, setReading] = useState(false);
    const [outcome, setOutcome] = useState<Outcome | null>(null);

    const stopCamera = () => {
        streamRef.current?.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        setCamera(false);
    };
    useEffect(() => () => streamRef.current?.getTracks().forEach((tr) => tr.stop()), []);

    const read = async (image: Blob | HTMLCanvasElement) => {
        setReading(true);
        setOutcome(null);
        try {
            const reading = findUtr(await readText(image), amount);
            if (reading.utr) onUtr(reading.utr);
            setOutcome({ kind: 'read', reading });
        } catch {
            setOutcome({ kind: 'failed' });
        } finally {
            setReading(false);
        }
    };

    const openCamera = async () => {
        setOutcome(null);
        if (!navigator.mediaDevices?.getUserMedia) {
            setOutcome({ kind: 'noCamera' });
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
                audio: false,
            });
            streamRef.current = stream;
            setCamera(true);
            // The <video> renders after this state change.
            requestAnimationFrame(() => {
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    void videoRef.current.play().catch(() => {});
                }
            });
        } catch {
            setOutcome({ kind: 'noCamera' });
        }
    };

    const capture = () => {
        const v = videoRef.current;
        if (!v || !v.videoWidth) return;
        const c = document.createElement('canvas');
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        c.getContext('2d')?.drawImage(v, 0, 0);
        stopCamera();
        void read(c);
    };

    const r = outcome?.kind === 'read' ? outcome.reading : null;

    return (
        <div className="space-y-2">
            {camera ? (
                <div className="space-y-2">
                    <p className="text-[12.5px] text-ink-muted">{t('cameraHint')}</p>
                    <video
                        ref={videoRef}
                        playsInline
                        muted
                        className="aspect-[3/4] max-h-[50dvh] w-full rounded-lg bg-black object-cover sm:aspect-video"
                    />
                    <div className="grid grid-cols-2 gap-2">
                        <Button variant="ghost" size="sm" onClick={stopCamera}>
                            <X /> {t('closeCamera')}
                        </Button>
                        <Button variant="primary" size="sm" onClick={capture}>
                            <Camera /> {t('capture')}
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={reading}>
                        <ImageUp /> {t('upload')}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => void openCamera()} disabled={reading}>
                        <Camera /> {t('scan')}
                    </Button>
                </div>
            )}
            <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void read(f);
                }}
            />

            {reading && (
                <p className="flex items-center gap-2 text-[12.5px] text-ink-muted">
                    <Loader2 className="size-4 animate-spin" aria-hidden /> {t('reading')}
                </p>
            )}
            {r?.utr && (
                <Note pigment={r.unsure ? 'attn' : 'success'}>
                    {r.unsure ? t('foundUnsure', { utr: r.utr }) : t('found', { utr: r.utr })}
                </Note>
            )}
            {r?.utr && r.amountSeen === false && <Note pigment="attn">{t('amountNotSeen', { amount: amountText })}</Note>}
            {r && !r.utr && <Note pigment="attn">{t('notFound')}</Note>}
            {outcome?.kind === 'failed' && <Note pigment="attn">{t('failed')}</Note>}
            {outcome?.kind === 'noCamera' && <Note pigment="attn">{t('noCamera')}</Note>}
        </div>
    );
}
