import { Directory, File, Paths } from 'expo-file-system';

import { createSetting } from './settings.storage';

export type Profile = {
  /** One-word name used to greet the user; empty until the profile is created. */
  nickname: string;
  /** `file://` URI of the profile photo in the app's documents folder, or `null` for the initial. */
  photo: string | null;
  /** Contact email; with an account it's the sign-in email. Empty when not given. */
  email: string;
  /** Bangladeshi mobile number as `+8801XXXXXXXXX`, or `null`. */
  phone: string | null;
};

const EMPTY_PROFILE: Profile = { nickname: '', photo: null, email: '', phone: null };

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** The user's profile, on this device only (stored as JSON in MMKV). */
export const profileSetting = createSetting<Profile>({
  key: 'profile',
  fallback: EMPTY_PROFILE,
  read: (storage, key) => parseProfile(storage.getString(key)),
  write: (storage, key, value) => storage.set(key, JSON.stringify(value)),
});

/** A stored profile, or `undefined` when there's none or it can't be read. */
function parseProfile(raw: string | undefined): Profile | undefined {
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    return {
      // Earlier versions stored a full `name`; its first word becomes the nickname.
      nickname: text(value.nickname) || text(value.name).trim().split(/\s+/)[0] || '',
      photo: typeof value.photo === 'string' ? value.photo : null,
      email: text(value.email),
      phone: typeof value.phone === 'string' ? value.phone : null,
    };
  } catch {
    return undefined;
  }
}

/**
 * The profile the phone had before the last log-in replaced it with the account's (its photo
 * copied to its own file), kept until the account syncs. "Log out and keep them" (records made
 * without an account that the user kept out of the account) brings it back.
 */
const profileBeforeLogInSetting = createSetting<Profile | null>({
  key: 'profile-before-log-in',
  fallback: null,
  read: (storage, key) => parseProfile(storage.getString(key)),
  write: (storage, key, value) => {
    if (value) storage.set(key, JSON.stringify(value));
    else storage.remove(key);
  },
});

/**
 * The account (its sign-in email, lower case) whose photo change on this phone hasn't reached
 * the cloud yet: set before every upload or removal and cleared only when it worked, so a
 * failed one is sent again on the next profile save or log-in (and the account's older photo
 * isn't downloaded over it). `null` when nothing is waiting.
 */
export const photoPendingSetting = createSetting<string | null>({
  key: 'profile-photo-pending',
  fallback: null,
  read: (storage, key) => storage.getString(key) || undefined,
  write: (storage, key, value) => {
    if (value) storage.set(key, value);
    else storage.remove(key);
  },
});

const PHOTO_FOLDER = 'profile';

/**
 * Saves the profile. A newly picked photo (in the picker's temporary cache) is copied into
 * the app's documents folder so it survives cache clean-ups; the previous photo is deleted.
 */
export async function saveProfile(next: Profile): Promise<Profile> {
  const previous = profileSetting.get().photo;
  let photo = next.photo;

  if (photo && photo !== previous) {
    const folder = new Directory(Paths.document, PHOTO_FOLDER);
    folder.create({ intermediates: true, idempotent: true });
    const source = new File(photo);
    const extension = source.extension || '.jpg';
    const target = new File(folder, `photo-${Date.now()}${extension}`);
    await source.copy(target);
    photo = target.uri;
  }

  const saved = { ...next, photo };
  profileSetting.set(saved);

  if (previous && previous !== photo) deleteQuietly(previous);
  return saved;
}

/** Keeps a copy of the phone's profile (and its photo) before a log-in replaces it. Never throws. */
export async function keepProfileBeforeLogIn(): Promise<void> {
  forgetProfileBeforeLogIn();
  const current = profileSetting.get();
  if (!current.nickname && !current.photo) return;
  let photo: string | null = null;
  if (current.photo) {
    try {
      const folder = new Directory(Paths.document, PHOTO_FOLDER);
      folder.create({ intermediates: true, idempotent: true });
      const source = new File(current.photo);
      const target = new File(folder, `before-log-in-${Date.now()}${source.extension || '.jpg'}`);
      await source.copy(target);
      photo = target.uri;
    } catch {
      // Keep the rest of the profile without the photo.
    }
  }
  profileBeforeLogInSetting.set({ ...current, photo });
}

/** Puts back the profile kept by `keepProfileBeforeLogIn`, if any. Never throws. */
export async function restoreProfileBeforeLogIn(): Promise<void> {
  const kept = profileBeforeLogInSetting.get();
  if (!kept) return;
  try {
    await saveProfile(kept);
  } catch {
    profileSetting.set({ ...kept, photo: null });
  }
  forgetProfileBeforeLogIn();
}

/** Drops the kept profile (the account took over the phone's records, or a normal log-out). */
export function forgetProfileBeforeLogIn(): void {
  const kept = profileBeforeLogInSetting.get();
  if (!kept) return;
  if (kept.photo) deleteQuietly(kept.photo);
  profileBeforeLogInSetting.set(null);
}

function deleteQuietly(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // An orphaned photo file is harmless.
  }
}
