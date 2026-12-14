'use client';

import { useEffect, useRef } from 'react';

import { API_BASE_URL } from '@/lib/api';
import { authFetch } from '@/lib/auth';
import { nativeApp, useNativeAppStatus } from '@/lib/native-app';

const ASKED_KEY = 'app-push-asked';

/**
 * Notifications inside the school app (sms-school-app). A WebView cannot
 * take web push, so the app hands over its Firebase token and this saves it
 * as the user's push subscription (`fcm:<token>`); sms-backend then sends
 * the same notices to it (FcmService). Saved on every portal load (the
 * server keeps one row per token, last login wins); logout removes it
 * (push-notifications.ts). Renders nothing; does nothing in a browser.
 */
export function NativeAppPush() {
  const status = useNativeAppStatus();
  const saved = useRef<string | null>(null);

  // Ask for the notification permission once per install.
  useEffect(() => {
    const app = nativeApp();
    if (!app) return;
    let asked = false;
    try {
      asked = localStorage.getItem(ASKED_KEY) === '1';
      localStorage.setItem(ASKED_KEY, '1');
    } catch {
      // Storage unavailable: asking again is harmless.
    }
    if (!asked) app.enablePush();
  }, []);

  const token = status?.pushToken ?? null;
  useEffect(() => {
    if (!token || saved.current === token) return;
    saved.current = token;
    authFetch(`${API_BASE_URL}/api/app-notifications/subscriptions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: `fcm:${token}`, keys: { p256dh: '', auth: '' } }),
    }).catch(() => {
      saved.current = null;
    });
  }, [token]);

  return null;
}
