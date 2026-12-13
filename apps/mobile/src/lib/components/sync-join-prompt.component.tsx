import { useEffect, useRef } from 'react';

import { useSyncStatus } from '@/lib/hooks';
import { authStore, type JoinPrompt, syncStore } from '@/lib/supabase';
import { type DialogApi, useDialog } from '@/lib/ui';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Cash", "Cash and Wallet", "Cash, Wallet and Bank Account". */
function listNames(names: readonly string[]): string {
  const quoted = names.map((name) => `“${name}”`);
  return quoted.length <= 1 ? (quoted[0] ?? '') : `${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]}`;
}

/**
 * Asks what to do with records made without an account when an account syncs on this phone
 * for the first time (sync status `joining`):
 * 1. Add them to the account, or not.
 * 2. Adding, with accounts of the same name on both sides: merge them, or keep both (the
 *    phone's copy is renamed "… (this phone)").
 * 3. Not adding: remove them from this phone (the account's records come down instead), or
 *    log out and keep them here.
 * Mounted once in the root layout; the dialogs can't be dismissed, so a choice is always made.
 */
export function SyncJoinPrompt() {
  const sync = useSyncStatus();
  const dialog = useDialog();
  const asking = useRef(false);

  useEffect(() => {
    if (sync.status !== 'joining' || !sync.joining || asking.current) return;
    asking.current = true;
    void askToJoin(dialog, sync.joining).finally(() => {
      asking.current = false;
    });
  }, [dialog, sync.status, sync.joining]);

  return null;
}

/** The dialogs, one after another; resolves once the choice is carried out. */
async function askToJoin(dialog: DialogApi, prompt: JoinPrompt) {
  const what = `${plural(prompt.accounts, 'account', 'accounts')} and ${plural(prompt.entries, 'entry', 'entries')}`;
  const add = await dialog.show({
    title: 'Add your records to your account?',
    message: `You recorded ${what} on this phone without an account. Add them to ${prompt.email || 'your account'}? They'll be saved in your account and sync to your other phones.`,
    tone: 'info',
    dismissible: false,
    actions: [
      { label: "Don't add", value: 'no', variant: 'secondary' },
      { label: 'Add to account', value: 'add', variant: 'primary' },
    ],
  });

  if (add === 'add') {
    let merge = true;
    if (prompt.sameNames.length > 0) {
      const names = listNames(prompt.sameNames.map((a) => a.name));
      const one = prompt.sameNames.length === 1;
      const answer = await dialog.show({
        title: one ? 'Merge the account with the same name?' : 'Merge accounts with the same name?',
        message: `${names} ${one ? 'is' : 'are'} on this phone and in your account. Merge: this phone's entries move into the ${one ? 'one' : 'ones'} already in your account, whose opening ${one ? 'balance and date stay' : 'balances and dates stay'} as they are. Keep both: this phone's ${one ? 'copy is' : 'copies are'} renamed “… (this phone)”.`,
        tone: 'default',
        dismissible: false,
        actions: [
          { label: 'Keep both', value: 'keep', variant: 'secondary' },
          { label: 'Merge', value: 'merge', variant: 'primary' },
        ],
      });
      merge = answer !== 'keep';
    }
    await syncStore.join({ add: true, merge });
    const result = syncStore.getSnapshot();
    if (result.status === 'idle') {
      await dialog.alert({
        title: 'Added to your account',
        message: merge && prompt.sameNames.length > 0
          ? `Your records are in your account now. Check the balance of the merged ${prompt.sameNames.length === 1 ? 'account' : 'accounts'} (Check balance on its page).`
          : 'Your records are in your account now and sync to your other phones.',
        tone: 'success',
      });
    }
    return;
  }

  const next = await dialog.show({
    title: 'Keep these records out of your account?',
    message:
      "Your account can't sync while this phone holds records that aren't in it. Remove them from this phone and get your account's records instead, or log out and keep them here (you can back them up to a file in Settings).",
    tone: 'warning',
    dismissible: false,
    actions: [
      { label: 'Log out and keep them', value: 'log-out', variant: 'secondary' },
      { label: 'Remove them from this phone', value: 'remove', variant: 'destructive' },
    ],
  });
  if (next === 'remove') {
    await syncStore.join({ add: false });
    return;
  }
  // Records stay, and so does the profile they were made with; the phone keeps working offline.
  await authStore.signOut({ restoreProfile: true }).catch(() => undefined);
}
