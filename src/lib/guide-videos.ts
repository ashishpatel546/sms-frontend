/**
 * Short how-to videos, kept in the public app-downloads bucket (the same one
 * the Android app is downloaded from). The bus video is also the one Google
 * Play's foreground-service declaration links to, so keep the file at this
 * path when it is re-recorded.
 */
const VIDEOS = 'https://colegios-app-downloads.s3.ap-south-1.amazonaws.com/school-app/videos/';

/** A driver starts a trip and shares the bus location from the Colegios app. */
export const BUS_SHARING_VIDEO_URL = `${VIDEOS}bus-location-sharing.mp4`;
