import type * as GoogleSignInLibrary from '@react-native-google-signin/google-signin';
import { Platform, TurboModuleRegistry } from 'react-native';

/**
 * Android's own Google account picker (`@react-native-google-signin/google-signin`, the free
 * "Original" API). It says "Coinroot" instead of the Supabase address Google's web page shows,
 * and needs no browser. The picker gives a Google ID token, which `signInWithIdToken` turns
 * into a Supabase session (see `authStore.signInWithGoogle`).
 *
 * Needs, outside the code: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (the Web OAuth client Supabase
 * uses), and in Google Cloud an Android OAuth client per signing key (package
 * `com.mnemonicshq.coinroot` + the key's SHA-1: the debug keystore and the EAS release key).
 * A key without one fails with DEVELOPER_ERROR.
 */

/** The Web OAuth client ID: the ID token is issued for it, and Supabase accepts it. Public. */
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || null;

/** Google's code for a sign-in the OAuth clients don't allow (package / SHA-1 not registered). */
const DEVELOPER_ERROR = '10';

/** A failure with a message that can be shown to the user as is. */
export class NativeGoogleError extends Error {}

let library: typeof GoogleSignInLibrary | null | undefined;

/**
 * The library, configured, or `null` where it can't run: not Android, no web client ID, or an
 * APK built before the library was added (importing it there would throw).
 */
function loadLibrary(): typeof GoogleSignInLibrary | null {
  if (library !== undefined) return library;
  library = null;
  if (Platform.OS !== 'android' || !webClientId || !TurboModuleRegistry.get('RNGoogleSignin')) return library;
  try {
    // Loaded only once the native module is known to exist: its import fails without it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loaded = require('@react-native-google-signin/google-signin') as typeof GoogleSignInLibrary;
    loaded.GoogleSignin.configure({ webClientId, offlineAccess: false });
    library = loaded;
  } catch {
    library = null;
  }
  return library;
}

/** Whether Continue with Google uses Android's account picker (else the browser). */
export function hasNativeGoogleSignIn(): boolean {
  return loadLibrary() !== null;
}

/**
 * Shows Android's Google account picker and returns the picked account's ID token, or `null`
 * when the user closed it. Throws `NativeGoogleError` with a message to show.
 */
export async function pickGoogleAccount(): Promise<string | null> {
  const lib = loadLibrary();
  if (!lib) throw new NativeGoogleError('Google sign-in is not available on this phone.');
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = lib;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Forget the account picked last time, so the picker always asks (another account can be chosen).
    await GoogleSignin.signOut().catch(() => null);
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null;
    if (!response.data.idToken) throw new NativeGoogleError("Google didn't confirm the account. Please try again.");
    return response.data.idToken;
  } catch (error) {
    if (error instanceof NativeGoogleError) throw error;
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS) return null;
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new NativeGoogleError('Google sign-in needs Google Play services. Update them, then try again.');
      }
      if (error.code === DEVELOPER_ERROR) {
        throw new NativeGoogleError("Google sign-in isn't set up for this version of the app yet.");
      }
    }
    throw new NativeGoogleError('Could not sign in with Google. Check your connection and try again.');
  }
}
