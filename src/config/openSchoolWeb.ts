import { Platform } from 'react-native';

import { FEATURE_FLAGS } from './featureFlags';
import { isPublicSchool } from './publicSchool';

/**
 * The Open School runs from the web: the app shows the web build of itself (smartgurukul.org/app,
 * `npm run build:web`) in a web view, so a change to what public learners see ships with a web
 * deploy and needs no new Play Store build. See src/screens/OpenSchoolWebScreen.tsx.
 */
export const OPEN_SCHOOL_WEB_URL = 'https://smartgurukul.org/app/';

/** Pages the web view may show; anything else opens in the phone's browser. */
export const OPEN_SCHOOL_WEB_ORIGIN = 'https://smartgurukul.org';

/** Whether this session's home is the web view. Never on web itself: that is the page being shown. */
export function usesOpenSchoolWebView(schoolId: string | null | undefined, ownerType: string | undefined): boolean {
  return FEATURE_FLAGS.openSchoolWebView && Platform.OS !== 'web' && ownerType === 'STUDENT' && isPublicSchool(schoolId);
}
