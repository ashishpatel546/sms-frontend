'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, School, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import { getSchoolSlug } from '@/lib/env';
import { nativeApp, nativeAppDownloadUrl, useInNativeApp } from '@/lib/native-app';
import { useSchoolInfo } from '@/lib/useSchoolInfo';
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

/**
 * Inside the app, on the sign-in page: which school this is, and a way to
 * pick another (the app then shows its own school ID and sign-in page).
 * Renders nothing in a browser, where the address already names the school.
 */
export function NativeAppSchoolBar({ className }: { className?: string }) {
  const t = useTranslations('publicPages.schoolApp.card');
  const inApp = useInNativeApp();
  const info = useSchoolInfo();
  if (!inApp) return null;
  const name = info?.name || getSchoolSlug();
  return (
    <div className={cn('flex items-center gap-3 rounded-lg border border-line bg-surface-secondary px-3 py-2', className)}>
      {info?.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={info.logoUrl} alt="" className="size-8 shrink-0 rounded-md bg-white object-contain" />
      ) : (
        <School className="size-5 shrink-0 text-ink-muted" aria-hidden />
      )}
      <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">{name}</span>
      <button
        type="button"
        onClick={() => nativeApp()?.changeSchool()}
        className="shrink-0 cursor-pointer text-[13px] font-semibold text-brand hover:underline"
      >
        {t('changeSchool')}
      </button>
    </div>
  );
}
