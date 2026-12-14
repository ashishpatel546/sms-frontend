'use client';

import { RefreshCw, School, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { GetNativeAppCard } from '@/components/GetNativeApp';
import { Button } from '@/components/ui/button';
import { nativeApp, useInNativeApp, useNativeAppStatus, useNativeAppUpdate } from '@/lib/native-app';

/**
 * On the profile pages, inside the school app only: the app's version,
 * "Check for updates" (the app shows its own update dialog when there is a
 * newer build) and "Change school". In a browser, a link to the app's
 * download page instead.
 */
export function NativeAppCard() {
  const t = useTranslations('publicPages.schoolApp.card');
  const inApp = useInNativeApp();
  const status = useNativeAppStatus();
  const { update, check } = useNativeAppUpdate();
  if (!inApp) return <GetNativeAppCard />;

  const checking = update?.state === 'checking';
  const note =
    update?.state === 'none'
      ? t('upToDate')
      : update?.state === 'available'
        ? t('available', { version: update.version ?? '' })
        : update?.state === 'failed'
          ? t('failed')
          : null;

  return (
    <div className="bg-white/80 dark:bg-surface/80 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-2xl p-4 sm:p-5 mb-6 flex flex-col gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="h-10 w-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center flex-shrink-0">
          <Smartphone className="w-5 h-5" aria-hidden />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{t('title')}</h2>
          <p className="text-xs text-ink-muted">
            {status?.app ? t('version', { version: status.app }) : ' '}
          </p>
        </div>
      </div>
      {note && (
        <p role="status" className="text-sm text-ink-soft">
          {note}
        </p>
      )}
      <div className="flex flex-col sm:flex-row gap-2">
        {check && (
          <Button variant="outline" onClick={check} disabled={checking} className="sm:flex-1">
            <RefreshCw className={checking ? 'animate-spin' : undefined} aria-hidden />
            {checking ? t('checking') : t('check')}
          </Button>
        )}
        <Button
          variant="outline"
          className="sm:flex-1"
          onClick={() => {
            if (window.confirm(t('changeSchoolConfirm'))) nativeApp()?.changeSchool();
          }}
        >
          <School aria-hidden />
          {t('changeSchool')}
        </Button>
      </div>
    </div>
  );
}
