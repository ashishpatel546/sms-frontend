'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import { getSchoolSlug } from '@/lib/env';
import { nativeApp, nativeAppDownloadUrl } from '@/lib/native-app';
import { cn } from '@/lib/utils';

/**
 * The colegios.in download page for the Android app, with this school's ID
 * filled in. Null inside the app itself, on iPhones and iPads (the app is
 * Android only) and during the server render.
 */
export function useNativeAppDownloadHref(): string | null {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    if (nativeApp() || /iphone|ipad|ipod/i.test(navigator.userAgent)) return;
    const url = nativeAppDownloadUrl(getSchoolSlug());
    queueMicrotask(() => setHref(url));
  }, []);
  return href;
}

/** A one-line "Get the Android app" link, for the login page and the staff menu. */
export function GetNativeAppLink({ className, onClick }: { className?: string; onClick?: () => void }) {
  const t = useTranslations('publicPages.schoolApp.get');
  const href = useNativeAppDownloadHref();
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={className}>
      <Smartphone className="size-3.5 shrink-0" aria-hidden />
      {t('action')}
    </a>
  );
}

/** The profile-page card shown in a browser, in place of the in-app card. */
export function GetNativeAppCard() {
  const t = useTranslations('publicPages.schoolApp');
  const href = useNativeAppDownloadHref();
  if (!href) return null;
  return (
    <div className="bg-white/80 dark:bg-surface/80 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-2xl p-4 sm:p-5 mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <div className="h-10 w-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center flex-shrink-0">
          <Smartphone className="w-5 h-5" aria-hidden />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{t('card.title')}</h2>
          <p className="text-sm text-ink-muted">{t('get.body')}</p>
        </div>
      </div>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants({ variant: 'outline' }), 'shrink-0')}
      >
        {t('get.action')}
        <ExternalLink aria-hidden />
      </a>
    </div>
  );
}
