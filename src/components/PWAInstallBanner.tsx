'use client';

import { useState, useEffect } from 'react';
import { X, Share } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSchoolInfo } from "@/lib/useSchoolInfo";

const DISMISSED_KEY = 'pwa-banner-dismissed';
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

/** iPhone and iPad, including iPadOS, which reports itself as a Mac. */
function isIOSDevice(): boolean {
    const ua = navigator.userAgent;
    return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** Inside our school or crew Android app (a WebView with its own bridge). */
function inOurApp(): boolean {
    const w = window as unknown as { ColegiosApp?: unknown; ColegiosCrew?: unknown };
    return !!(w.ColegiosApp || w.ColegiosCrew) || /ColegiosApp\/|; wv\)/.test(navigator.userAgent);
}

/**
 * "Add to Home Screen" for iPhone and iPad only: we have no iOS app, so the
 * PWA is how they get one, and Safari has no install prompt of its own.
 *
 * Android has the Colegios app on Google Play, so the portal does not push
 * the PWA there: Chrome's own install pop-up is held back too. Anyone who
 * still wants the PWA can use Chrome's menu → "Add to Home screen" /
 * "Install app". Desktop browsers keep their address-bar install icon.
 */
export default function PWAInstallBanner() {
    const t = useTranslations('ui');
    const [showBanner, setShowBanner] = useState(false);

    // What the user is installing is *their school's* app, so the name comes
    // from the resolved tenant rather than a build-time env var.
    const schoolName = useSchoolInfo()?.name || t('pwa.fallbackName');

    useEffect(() => {
        if (window.matchMedia('(display-mode: standalone)').matches || inOurApp()) return;

        if (!isIOSDevice()) {
            // Keep Chrome's install mini-bar from appearing on Android phones; the
            // menu entry stays. Desktop is left alone (the event there only feeds
            // the address-bar icon, which preventDefault does not hide anyway).
            if (!/Android/.test(navigator.userAgent)) return;
            const hold = (e: Event) => e.preventDefault();
            window.addEventListener('beforeinstallprompt', hold);
            return () => window.removeEventListener('beforeinstallprompt', hold);
        }

        let dismissedAt = 0;
        try {
            dismissedAt = parseInt(localStorage.getItem(DISMISSED_KEY) ?? '0', 10) || 0;
        } catch {
            // Storage unavailable (private mode): show it.
        }
        if (Date.now() - dismissedAt < SEVEN_DAYS) return;
        const id = setTimeout(() => setShowBanner(true), 3000);
        return () => clearTimeout(id);
    }, []);

    const handleDismiss = () => {
        setShowBanner(false);
        try {
            localStorage.setItem(DISMISSED_KEY, Date.now().toString());
        } catch {
            // Nothing to remember it in: it comes back next visit.
        }
    };

    if (!showBanner) return null;

    return (
        <div
            style={{
                position: 'fixed',
                bottom: 'calc(1rem + env(safe-area-inset-bottom))',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 9999,
                width: 'calc(100% - 2rem)',
                maxWidth: '480px',
                background: 'linear-gradient(135deg, #1e3a5f 0%, #2d5a8e 100%)',
                borderRadius: '16px',
                padding: '16px',
                boxShadow: '0 8px 32px rgba(30, 58, 95, 0.4)',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                animation: 'slideUp 0.4s ease-out',
                color: 'white',
            }}
        >
            <style>{`
        @keyframes slideUp {
          from { transform: translateX(-50%) translateY(100px); opacity: 0; }
          to { transform: translateX(-50%) translateY(0); opacity: 1; }
        }
      `}</style>

            <img
                src={'/colegios/pwa-logo.png'}
                alt={schoolName}
                style={{ width: '48px', height: '48px', borderRadius: '12px', flexShrink: 0 }}
            />

            <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontWeight: 700, fontSize: '14px', lineHeight: 1.3 }}>
                    {t('pwa.installName', { name: schoolName })}
                </p>
                <p style={{ margin: '4px 0 0', fontSize: '12px', opacity: 0.85, lineHeight: 1.4 }}>
                    {t.rich('pwa.iosHint', {
                        share: () => <Share size={12} style={{ display: 'inline', verticalAlign: 'middle' }} />,
                    })}
                </p>
            </div>

            <button
                onClick={handleDismiss}
                style={{
                    background: 'rgba(255,255,255,0.15)',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '8px',
                    cursor: 'pointer',
                    color: 'white',
                    display: 'flex',
                    flexShrink: 0,
                }}
                aria-label={t('pwa.dismissAria')}
            >
                <X size={16} />
            </button>
        </div>
    );
}
