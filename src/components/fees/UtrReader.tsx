'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Camera, ImageUp, Loader2, ScanText, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Note } from '@/components/ui/Panel';
import { findUtr, prepareReader, readText, type UtrReading } from '@/lib/utr-read';

type Outcome = { kind: 'read'; reading: UtrReading } | { kind: 'failed' } | { kind: 'noCamera' };

/**
 * Fills the UTR from the payment's success screen: a screenshot (picked
 * from the gallery) or a photo taken with the camera (when the payment was
 * made on another phone). Reading happens on this device; the picture is
 * not uploaded or kept. The parent still sees and submits the UTR.
 *
 * The camera opens full screen over the pay dialog, so the shutter is
 * always in view; the picture being read is shown with the result and
 * scrolled into view, so the parent sees what happened.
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
    const streamRef = useRef<MediaStream | null>(null);
    const statusRef = useRef<HTMLDivElement>(null);
    const [camera, setCamera] = useState(false);
    const [cameraReady, setCameraReady] = useState(false);
    const [reading, setReading] = useState(false);
    const [preview, setPreview] = useState<string | null>(null);
    const [outcome, setOutcome] = useState<Outcome | null>(null);

    const stopCamera = () => {
        streamRef.current?.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        setCamera(false);
        setCameraReady(false);
    };
    useEffect(() => () => streamRef.current?.getTracks().forEach((tr) => tr.stop()), []);

    // Object URLs of picked screenshots are freed when replaced or on close.
    useEffect(
        () => () => {
            if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview);
        },
        [preview],
    );

    // Keep the picture and its result in view inside the scrolling dialog.
    useEffect(() => {
        if (reading || outcome) statusRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [reading, outcome]);

    // The <video> mounts inside the camera dialog's portal; attach the stream then.
    const videoRef = useCallback((v: HTMLVideoElement | null) => {
        if (v && streamRef.current && v.srcObject !== streamRef.current) {
            v.srcObject = streamRef.current;
            void v.play().catch(() => {});
        }
    }, []);

    const read = async (image: Blob | HTMLCanvasElement) => {
        setPreview(image instanceof Blob ? URL.createObjectURL(image) : image.toDataURL('image/jpeg', 0.7));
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
        prepareReader();
        if (!navigator.mediaDevices?.getUserMedia) {
            setOutcome({ kind: 'noCamera' });
            return;
        }
        try {
            streamRef.current = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
                audio: false,
            });
            setCamera(true);
        } catch {
            setOutcome({ kind: 'noCamera' });
        }
    };

    const capture = () => {
        const v = document.getElementById('utr-camera') as HTMLVideoElement | null;
        if (!v || !v.videoWidth) return;
        const c = document.createElement('canvas');
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        c.getContext('2d')?.drawImage(v, 0, 0);
        stopCamera();
        void read(c);
    };

    const pickScreenshot = () => {
        stopCamera();
        prepareReader();
        fileRef.current?.click();
    };

    const r = outcome?.kind === 'read' ? outcome.reading : null;

    return (
        <div className="space-y-3">
            <div className="rounded-xl border border-dashed border-line-strong bg-surface-secondary p-3">
                <div className="flex items-start gap-3">
                    <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-tint text-accent-warn-deep">
                        <ScanText className="size-5" aria-hidden />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-ink">{t('idleTitle')}</p>
                        <p className="text-[12px] text-ink-muted">{t('idleHint')}</p>
                    </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button variant="outline" size="sm" onClick={pickScreenshot} disabled={reading}>
                        <ImageUp /> {t('upload')}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => void openCamera()} disabled={reading}>
                        <Camera /> {t('scan')}
                    </Button>
                </div>
            </div>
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

            {(reading || outcome) && (
                <div ref={statusRef} className="scroll-my-4 space-y-2" aria-live="polite">
                    {preview && (reading || r) && (
                        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-2">
                            <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-md bg-surface-inset">
                                {/* eslint-disable-next-line @next/next/no-img-element -- a local blob/data URL, never fetched */}
                                <img src={preview} alt="" className="size-full object-cover" />
                                {reading && <span className="scan-sweep" aria-hidden />}
                            </div>
                            <div className="min-w-0 text-[13px]">
                                {reading ? (
                                    <p className="flex items-center gap-2 text-ink-muted">
                                        <Loader2 className="size-4 animate-spin" aria-hidden /> {t('reading')}
                                    </p>
                                ) : r?.utr ? (
                                    <>
                                        <p className="text-[12px] text-ink-muted">{t('foundLabel')}</p>
                                        <p className="tabular text-[17px] font-semibold tracking-wide text-ink">{r.utr}</p>
                                    </>
                                ) : (
                                    <p className="text-ink-muted">{t('notFoundShort')}</p>
                                )}
                            </div>
                        </div>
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
            )}

            {/* Full-screen camera, over the pay dialog */}
            <Dialog open={camera} onOpenChange={(open) => !open && stopCamera()}>
                <DialogContent
                    showCloseButton={false}
                    className="top-0 left-0 block h-dvh w-screen max-w-none translate-x-0 translate-y-0 overflow-hidden rounded-none bg-black p-0 text-white ring-0 sm:max-w-none"
                >
                    <DialogTitle className="sr-only">{t('scan')}</DialogTitle>
                    <video
                        id="utr-camera"
                        ref={videoRef}
                        playsInline
                        muted
                        onLoadedMetadata={() => setCameraReady(true)}
                        className="absolute inset-0 size-full object-cover"
                    />

                    {/* Frame to line the success screen up in; the rest is dimmed. */}
                    <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 pt-24 pb-40">
                        <div className="relative aspect-[3/4] max-h-full w-full max-w-sm rounded-2xl shadow-[0_0_0_100vmax_rgba(0,0,0,0.55)]">
                            <span className="absolute -top-0.5 -left-0.5 size-8 rounded-tl-2xl border-t-4 border-l-4 border-white" />
                            <span className="absolute -top-0.5 -right-0.5 size-8 rounded-tr-2xl border-t-4 border-r-4 border-white" />
                            <span className="absolute -bottom-0.5 -left-0.5 size-8 rounded-bl-2xl border-b-4 border-l-4 border-white" />
                            <span className="absolute -right-0.5 -bottom-0.5 size-8 rounded-br-2xl border-r-4 border-b-4 border-white" />
                            {cameraReady && <span className="scan-sweep opacity-70" aria-hidden />}
                        </div>
                    </div>

                    {/* Top: hint and close */}
                    <div className="absolute inset-x-0 top-0 flex items-start gap-3 bg-gradient-to-b from-black/80 to-transparent px-4 pt-[calc(env(safe-area-inset-top)+14px)] pb-8">
                        <p className="min-w-0 flex-1 text-[14px] leading-snug">{t('cameraHint')}</p>
                        <button
                            type="button"
                            onClick={stopCamera}
                            aria-label={t('closeCamera')}
                            className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15 backdrop-blur-sm transition-colors hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                        >
                            <X className="size-5" aria-hidden />
                        </button>
                    </div>

                    {/* Bottom: screenshot instead, shutter */}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-6 pt-10 pb-[calc(env(safe-area-inset-bottom)+20px)]">
                        <div className="mx-auto grid max-w-sm grid-cols-3 items-center">
                            <button
                                type="button"
                                onClick={pickScreenshot}
                                className="flex flex-col items-center gap-1 justify-self-start text-[11.5px] text-white/85 focus-visible:outline-none"
                            >
                                <span className="grid size-11 place-items-center rounded-full bg-white/15 backdrop-blur-sm">
                                    <ImageUp className="size-5" aria-hidden />
                                </span>
                                {t('screenshotShort')}
                            </button>
                            <button
                                type="button"
                                onClick={capture}
                                disabled={!cameraReady}
                                aria-label={t('capture')}
                                className="group flex flex-col items-center gap-1.5 justify-self-center focus-visible:outline-none disabled:opacity-50"
                            >
                                <span className="grid size-[72px] place-items-center rounded-full border-4 border-white transition-transform group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-white group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-black">
                                    {cameraReady ? (
                                        <span className="size-14 rounded-full bg-white" />
                                    ) : (
                                        <Loader2 className="size-6 animate-spin" aria-hidden />
                                    )}
                                </span>
                                <span className="text-[13px] font-medium">{t('capture')}</span>
                            </button>
                            <span />
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
