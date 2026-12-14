'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';

/**
 * Our Android school app (sms-school-app) shows the portal in a WebView
 * and exposes `window.ColegiosApp` on this school's pages only. Calls
 * answer with window events:
 *   - `colegios-app`: the app's status (below).
 *   - `colegios-app-upi`: what the parent's UPI app reported for a claim.
 * The crew app (transport/live/crewApp.ts) is a different app with its own
 * bridge.
 */
export interface NativeAppStatus {
  app: string;
  /** This install's Firebase token, null when unavailable. */
  pushToken: string | null;
  /** The phone lets the app show notifications. */
  notifications: boolean;
  /** UPI apps installed on the phone. */
  upiApps: number;
}

/**
 * The UPI app's answer. `utr` is only set when it sent a 12-digit
 * reference; it is a suggestion for the parent to check, never proof.
 */
export interface NativeUpiResult {
  ref: string;
  status: 'SUCCESS' | 'PENDING' | 'FAILED' | 'CANCELLED' | 'UNKNOWN' | 'NO_APP';
  utr: string | null;
  at: number;
}

interface NativeBridge {
  version(): string;
  status(): void;
  enablePush(): void;
  /** Last token from the status, or '' (synchronous, for logout). */
  pushToken(): string;
  openAppSettings(): void;
  changeSchool(): void;
  /** Opens the parent's UPI app with a claim's upi:// link. */
  payUpi(link: string, ref: string): void;
  /** Asks for a kept result of an earlier payment of this claim. */
  upiResult(ref: string): void;
}

const STATUS_EVENT = 'colegios-app';
const UPI_EVENT = 'colegios-app-upi';

export function nativeApp(): NativeBridge | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { ColegiosApp?: NativeBridge }).ColegiosApp ?? null;
}

/** True inside the school app. Client-only (false during server render). */
export function useInNativeApp(): boolean {
  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    queueMicrotask(() => setInApp(nativeApp() !== null));
  }, []);
  return inApp;
}

/** The app's latest status; asks for it on mount. Null until it answers. */
export function useNativeAppStatus(): NativeAppStatus | null {
  const [status, setStatus] = useState<NativeAppStatus | null>(null);
  useEffect(() => {
    const app = nativeApp();
    if (!app) return;
    const on = (e: Event) => setStatus((e as CustomEvent<NativeAppStatus>).detail);
    window.addEventListener(STATUS_EVENT, on);
    app.status();
    return () => window.removeEventListener(STATUS_EVENT, on);
  }, []);
  return status;
}

/**
 * Results from the UPI app for claim `ref`: the latest one, or null. On
 * mount it asks for a kept result, so a payment the phone interrupted
 * (app closed while paying) still brings its UTR back.
 */
export function useNativeUpiResult(ref: string | null | undefined): NativeUpiResult | null {
  const [result, setResult] = useState<NativeUpiResult | null>(null);
  useEffect(() => {
    const app = nativeApp();
    if (!app || !ref) return;
    const on = (e: Event) => {
      const r = (e as CustomEvent<NativeUpiResult>).detail;
      if (r?.ref === ref) setResult(r);
    };
    window.addEventListener(UPI_EVENT, on);
    app.upiResult(ref);
    return () => window.removeEventListener(UPI_EVENT, on);
  }, [ref]);
  return result;
}

/**
 * The app is not in a store: each portal serves its build from
 * public/downloads/ (written by sms-school-app `scripts/release.sh`). The
 * stage portal offers the test build, production the real one; the app
 * reads the same file to offer updates.
 */
export interface NativeAppRelease {
  versionCode: number;
  versionName: string;
  /** Path of the APK on this portal. */
  apk: string;
  /** Bytes. */
  size: number;
}

export function nativeAppChannel(): 'app' | 'app-test' | 'app-dev' {
  const host = typeof window === 'undefined' ? '' : window.location.hostname;
  if (host.endsWith('.test.colegios.in')) return 'app-test';
  if (host.endsWith('.colegios.in')) return 'app';
  return 'app-dev';
}

async function fetchNativeAppRelease(): Promise<NativeAppRelease | null> {
  const r = await fetch(`/downloads/${nativeAppChannel()}.json`, { cache: 'no-store' });
  return r.ok ? r.json() : null;
}

/** The build on offer here: undefined while loading, null when there is none. */
export function useNativeAppRelease(): NativeAppRelease | null | undefined {
  const { data, error } = useSWR('native-app-release', fetchNativeAppRelease, { revalidateOnFocus: false });
  return error ? null : data;
}
