'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';

/**
 * Our Android school app (sms-school-app) shows the portal in a WebView
 * and exposes `window.ColegiosApp` on this school's pages only. Calls
 * answer with window events:
 *   - `colegios-app`: the app's status (below).
 *   - `colegios-app-upi`: what the parent's UPI app reported for a claim.
 *   - `colegios-app-update`: the answer to "Check for updates".
 * The crew app (transport/live/crewApp.ts) is a different app with its own
 * bridge.
 */
export interface NativeAppStatus {
  /** Version name, e.g. 1.0.1-test. */
  app: string;
  versionCode?: number;
  /** The build looks for updates (absent in builds before 1.0.1). */
  updates?: boolean;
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
  /** Looks for a newer build and offers it (absent in builds before 1.0.1). */
  checkUpdate?(): void;
}

export interface NativeAppUpdate {
  state: 'checking' | 'none' | 'available' | 'failed';
  /** The published version, when the app could read it. */
  version: string | null;
}

const STATUS_EVENT = 'colegios-app';
const UPI_EVENT = 'colegios-app-upi';
const UPDATE_EVENT = 'colegios-app-update';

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
 * "Check for updates": `check` asks the app, which answers here and, when
 * there is a newer build, offers it in its own dialog (download, then
 * Android's installer). `update` is the last answer, null before one.
 */
export function useNativeAppUpdate(): { update: NativeAppUpdate | null; check: (() => void) | null } {
  const [update, setUpdate] = useState<NativeAppUpdate | null>(null);
  const [canCheck, setCanCheck] = useState(false);
  useEffect(() => {
    const app = nativeApp();
    if (!app?.checkUpdate) return;
    queueMicrotask(() => setCanCheck(true));
    const on = (e: Event) => setUpdate((e as CustomEvent<NativeAppUpdate>).detail);
    window.addEventListener(UPDATE_EVENT, on);
    return () => window.removeEventListener(UPDATE_EVENT, on);
  }, []);
  return { update, check: canCheck ? () => nativeApp()?.checkUpdate?.() : null };
}

/**
 * The app is not in a store: sms-school-app `scripts/release.sh` publishes
 * each build to the S3 bucket colegios-app-downloads, with a version file
 * per channel that the app also reads to update itself. The stage portal
 * offers the test build, production the real one.
 */
export const NATIVE_APP_DOWNLOADS = 'https://colegios-app-downloads.s3.ap-south-1.amazonaws.com/school-app/';

export interface NativeAppRelease {
  versionCode: number;
  versionName: string;
  /** Full URL of the APK. */
  apk: string;
  /** Bytes. */
  size: number;
  sha256?: string;
}

export function nativeAppChannel(): 'app' | 'app-test' | 'app-dev' {
  const host = typeof window === 'undefined' ? '' : window.location.hostname;
  if (host.endsWith('.test.colegios.in')) return 'app-test';
  if (host.endsWith('.colegios.in')) return 'app';
  return 'app-dev';
}

async function fetchNativeAppRelease(): Promise<NativeAppRelease | null> {
  const url = `${NATIVE_APP_DOWNLOADS}${nativeAppChannel()}.json`;
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) return null;
  const j = (await r.json()) as NativeAppRelease;
  return { ...j, apk: new URL(j.apk, url).toString() };
}

/** The build on offer here: undefined while loading, null when there is none. */
export function useNativeAppRelease(): NativeAppRelease | null | undefined {
  const { data, error } = useSWR('native-app-release', fetchNativeAppRelease, { revalidateOnFocus: false });
  return error ? null : data;
}
