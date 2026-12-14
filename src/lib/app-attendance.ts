'use client';

import { hrApi, type AppProof, type AppRegistration } from './hr-api';
import { nativeApp } from './native-app';

/**
 * Staff self-attendance through the Colegios Android app (sms-school-app
 * Attendance.kt). The app holds a key in the phone's secure hardware, finds
 * the phone precisely, asks for the fingerprint (or screen lock) and signs;
 * this page only carries the server's challenge to it and its signed answer
 * back. Nothing the page itself says about location is trusted by the server.
 */

/** What the app says about this phone. */
export interface AppAttendanceInfo {
  /** A key for this school exists on this phone. */
  hasKey: boolean;
  /** ok, not_enrolled (no fingerprint/screen lock), no_hardware, … */
  auth: string;
  /** ok, denied, approximate, off */
  location: string;
  /** This install's id; compared with the registered phone's. */
  device: string;
  model: string;
}

export type AppAction = 'check_in' | 'check_out' | 'resolve_pending';

/** An error from the app or the server, with a code the page can explain. */
export class AppAttendanceError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

interface AttendanceBridge {
  attendance?: (op: string, args?: Record<string, string>) => Promise<unknown>;
}

function bridge(): AttendanceBridge['attendance'] | null {
  return (nativeApp() as unknown as AttendanceBridge | null)?.attendance ?? null;
}

/** True inside an app build that can do attendance. */
export function appAttendanceSupported(): boolean {
  return typeof bridge() === 'function';
}

async function call<T>(op: string, args?: Record<string, string>): Promise<T> {
  const fn = bridge();
  if (!fn) throw new AppAttendanceError('no_app', 'Open this page in the Colegios app.');
  try {
    return (await fn(op, args)) as T;
  } catch (e) {
    const err = e as { code?: string; message?: string };
    throw new AppAttendanceError(err.code ?? 'app_error', err.message ?? '');
  }
}

/** Turns a failed hr-api request into an AppAttendanceError with its code. */
function fromServer(e: unknown): AppAttendanceError {
  const info = (e as { info?: { code?: string; message?: string | string[] } })?.info;
  const message = Array.isArray(info?.message) ? info.message.join(', ') : info?.message;
  return new AppAttendanceError(info?.code ?? 'server_error', message ?? '');
}

export const appAttendance = {
  info: () => call<AppAttendanceInfo>('info'),

  askLocation: () => call<{ location: string }>('askLocation'),

  openLocationSettings: () => call<Record<string, never>>('locationSettings'),

  /**
   * Registers this phone (needs an HR permit): the server issues a challenge,
   * the app makes an attested key for it, the server checks and stores it,
   * and only then does the app switch to the new key.
   */
  async register(): Promise<void> {
    let challenge: string;
    try {
      ({ challenge } = await hrApi.attendance.app.registerChallenge());
    } catch (e) {
      throw fromServer(e);
    }
    const reg = await call<AppRegistration>('register', { challenge });
    try {
      await hrApi.attendance.app.register(reg);
    } catch (e) {
      throw fromServer(e);
    }
    await call('commit');
  },

  /**
   * A signed proof for one check-in, check-out or resolve. `title` and
   * `subtitle` are shown on the phone's fingerprint prompt.
   */
  async prove(
    action: AppAction,
    prompt: { title: string; subtitle: string },
  ): Promise<{ proof: AppProof; accuracy: number }> {
    let challenge: string;
    let device: string;
    try {
      ({ challenge, device } = await hrApi.attendance.app.challenge());
    } catch (e) {
      throw fromServer(e);
    }
    const r = await call<{ payload: string; signature: string; accuracy: number }>('sign', {
      action,
      challenge,
      device,
      title: prompt.title,
      subtitle: prompt.subtitle,
    });
    return { proof: { payload: r.payload, signature: r.signature }, accuracy: r.accuracy };
  },

  fromServer,
};
