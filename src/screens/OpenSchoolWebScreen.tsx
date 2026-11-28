import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, BackHandler, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { getAuthToken, refreshSession, SessionExpiredError } from '../api/client';
import type { Session } from '../api/authStorage';
import { OPEN_SCHOOL_WEB_ORIGIN, OPEN_SCHOOL_WEB_URL } from '../config/openSchoolWeb';
import { useAuth } from '../context/AuthContext';
import { useSchoolId } from '../context/SchoolContext';
import {
  HOST_BACK_GLOBAL,
  HOST_BOOT_GLOBAL,
  HOST_REPLY_GLOBAL,
  type HostBoot,
  type HostMessage,
  type HostSessionReply,
} from '../embed/host';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import { LANGUAGE_STORAGE_KEY } from '../i18n';
import { useLanguage } from '../i18n/useLanguage';
import { colors, radius, spacing } from '../theme/colors';
import { fonts } from '../theme/typography';

/** The web view never holds the refresh token: only this app can renew the login. */
function withoutRefreshToken(session: Session): Session {
  const { refreshToken: _refreshToken, refreshTokenExpiresAt: _expiresAt, ...rest } = session;
  return rest as Session;
}

/** A JS literal that is safe inside an injected script, whatever the strings in it contain. */
function literal(value: unknown): string {
  return JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029').replace(/</g, '\\u003c');
}

function isOurPage(url: string): boolean {
  return url === OPEN_SCHOOL_WEB_ORIGIN || url.startsWith(`${OPEN_SCHOOL_WEB_ORIGIN}/`);
}

/**
 * The Open School's home: the web build of the app (smartgurukul.org/app) in a web view, signed in
 * as this app's session. What a public learner sees therefore changes with a web deploy, not a
 * Play Store build. This screen is only the shell around it:
 *  - it signs the page in by handing it the access token before its scripts run;
 *  - it renews the login when the page asks (the refresh token never leaves the app);
 *  - it reads tutor replies aloud, handles the back button, and logs out when the page says so.
 * The page's side of this is src/embed/host.ts.
 */
export function OpenSchoolWebScreen() {
  const { t } = useTranslation();
  const { session, logout } = useAuth();
  const schoolId = useSchoolId();
  const { language } = useLanguage();
  const keyboardInset = useKeyboardInset();
  const webView = useRef<WebView>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  // Set once the page's own code has started: only then can it answer the back button.
  const pageReady = useRef(false);

  // The page boots with the session and language as they are when this screen opens; later
  // renewals reach it through its own requests, so the script is built once.
  const [bootScript] = useState(() => {
    const boot: HostBoot = { session: withoutRefreshToken(session), schoolId };
    return `(function () {
  if (location.origin !== ${literal(OPEN_SCHOOL_WEB_ORIGIN)}) return;
  window[${literal(HOST_BOOT_GLOBAL)}] = ${literal(boot)};
  try {
    if (!localStorage.getItem(${literal(LANGUAGE_STORAGE_KEY)})) {
      localStorage.setItem(${literal(LANGUAGE_STORAGE_KEY)}, ${literal(language)});
    }
  } catch (e) {}
})();
true;`;
  });

  // App.tsx keeps `session` in step with every renewal, so this is always the live one.
  const latestSession = useRef(session);
  useEffect(() => {
    latestSession.current = session;
  }, [session]);

  const reply = useCallback((id: number, answer: HostSessionReply) => {
    webView.current?.injectJavaScript(
      `window[${literal(HOST_REPLY_GLOBAL)}] && window[${literal(HOST_REPLY_GLOBAL)}](${literal(id)}, ${literal(answer)}); true;`,
    );
  }, []);

  // The page's access token ran out. If this app has already moved on to a newer one, hand that
  // over; otherwise renew (refreshSession shares one request among all callers).
  const answerSessionRequest = useCallback(
    async (id: number, staleToken: string | null) => {
      try {
        const current = getAuthToken();
        const next = current && current !== staleToken ? null : await refreshSession();
        const fresh = next ?? latestSession.current;
        reply(id, { ok: true, session: withoutRefreshToken(fresh) });
      } catch (e) {
        // An expired login has already logged this app out (client.ts tells App.tsx), which takes
        // this screen away; the answer is for the page's request that is still waiting.
        reply(id, { ok: false, reason: e instanceof SessionExpiredError ? 'expired' : 'offline' });
      }
    },
    [reply],
  );

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      if (!isOurPage(event.nativeEvent.url)) return;
      let message: HostMessage;
      try {
        message = JSON.parse(event.nativeEvent.data) as HostMessage;
      } catch {
        return;
      }
      switch (message.type) {
        case 'ready':
          pageReady.current = true;
          break;
        case 'session':
          void answerSessionRequest(message.id, message.token);
          break;
        case 'logout':
          Speech.stop().catch(() => {});
          logout();
          break;
        case 'speak':
          Speech.stop().catch(() => {});
          if (typeof message.text === 'string' && message.text) {
            Speech.speak(message.text.slice(0, 4000), { language: message.language, rate: message.rate });
          }
          break;
        case 'stopSpeech':
          Speech.stop().catch(() => {});
          break;
        case 'exit':
          BackHandler.exitApp();
          break;
      }
    },
    [answerSessionRequest, logout],
  );

  // Back goes to the page first (it knows its own screens); it answers 'exit' from its home.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!pageReady.current || failed) return false;
      webView.current?.injectJavaScript(
        `window[${literal(HOST_BACK_GLOBAL)}] ? window[${literal(HOST_BACK_GLOBAL)}]() : window.ReactNativeWebView.postMessage('{"type":"exit"}'); true;`,
      );
      return true;
    });
    return () => subscription.remove();
  }, [failed]);

  useEffect(
    () => () => {
      Speech.stop().catch(() => {});
    },
    [],
  );

  const retry = () => {
    setFailed(false);
    setLoading(true);
    pageReady.current = false;
    webView.current?.reload();
  };

  return (
    <SafeAreaView style={[styles.root, { paddingBottom: keyboardInset }]} edges={['top', 'bottom']}>
      <WebView
        ref={webView}
        source={{ uri: OPEN_SCHOOL_WEB_URL }}
        style={failed ? styles.hidden : styles.web}
        originWhitelist={[OPEN_SCHOOL_WEB_ORIGIN]}
        injectedJavaScriptBeforeContentLoaded={bootScript}
        injectedJavaScriptForMainFrameOnly
        javaScriptEnabled
        domStorageEnabled
        // The tutor's voice input: the page records through the browser's recorder.
        mediaCapturePermissionGrantType="grant"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        setSupportMultipleWindows={false}
        overScrollMode="never"
        onMessage={onMessage}
        onLoadStart={() => {
          pageReady.current = false;
        }}
        onLoadEnd={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setFailed(true);
        }}
        onHttpError={({ nativeEvent }) => {
          if (isOurPage(nativeEvent.url) && nativeEvent.statusCode >= 500) setFailed(true);
        }}
        // The token is only ever handed to our own pages; links elsewhere open in the browser.
        onShouldStartLoadWithRequest={(request) => {
          if (isOurPage(request.url) || request.url === 'about:blank') return true;
          if (/^(https?|mailto|tel):/i.test(request.url)) Linking.openURL(request.url).catch(() => {});
          return false;
        }}
      />
      {loading && !failed && (
        <View style={styles.cover} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      )}
      {failed && (
        <View style={styles.cover}>
          <Text style={styles.title}>{t('openSchoolWeb.failedTitle')}</Text>
          <Text style={styles.body}>{t('openSchoolWeb.failedBody')}</Text>
          <Pressable style={styles.primary} onPress={retry} accessibilityRole="button">
            <Text style={styles.primaryText}>{t('common.retry')}</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={logout} accessibilityRole="button">
            <Text style={styles.secondaryText}>{t('common.logOut')}</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  web: { flex: 1, backgroundColor: colors.background },
  hidden: { flex: 0, height: 0, opacity: 0 },
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  title: { fontFamily: fonts.headingMedium, fontSize: 18, lineHeight: 24, color: colors.textPrimary, textAlign: 'center' },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  primary: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  primaryText: { fontFamily: fonts.bodySemibold, fontSize: 15, color: colors.surface },
  secondary: { marginTop: spacing.md, padding: spacing.sm },
  secondaryText: { fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.textSecondary },
});
