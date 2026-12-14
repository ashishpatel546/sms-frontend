'use client';

import { useEffect } from 'react';

import { getSchoolSlug } from '@/lib/env';
import { nativeAppDownloadUrl } from '@/lib/native-app';

/**
 * Old address of the app download page, kept for links already shared. The
 * app is the same for every school, so its download page is on colegios.in.
 */
export default function GetAppRedirect() {
  useEffect(() => {
    window.location.replace(nativeAppDownloadUrl(getSchoolSlug()));
  }, []);
  return null;
}
