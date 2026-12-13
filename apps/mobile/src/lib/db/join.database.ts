import { and, asc, count, eq, isNull } from 'drizzle-orm';

import { ACCOUNT_TYPES, type AccountType } from '@/lib/types';

import type { LedgerDatabase } from './queries.database';
import { accounts, transactions } from './schema.database';
import type { RemoteRow, SyncCursor, SyncRemote } from './sync.database';

/**
 * Joining an account: a phone with records made without an account (no sync owner) signs in.
 * Before its first sync the user decides whether those records go into the account, and
 * whether accounts with the same name (and type) on both sides become one. Pure and tested.
 */

/** An account that's already in the cloud for the signed-in user. */
export type RemoteAccount = { id: string; name: string; type: AccountType };

/** A phone account with the same name and type as one in the cloud. */
export type SameNameAccount = { localId: string; remoteId: string; name: string; type: AccountType };

export type JoinSummary = {
  /** Live accounts and entries on the phone. */
  accounts: number;
  entries: number;
  sameNames: SameNameAccount[];
};

const PAGE = 500;
/** Account names are at most 40 characters (the account form's limit). */
const NAME_MAX = 40;
const THIS_PHONE = ' (this phone)';

/** Every live account in the cloud, paging through `pull` from the start. */
export async function readRemoteAccounts(remote: SyncRemote, pageSize = PAGE): Promise<RemoteAccount[]> {
  const found: RemoteAccount[] = [];
  let after: SyncCursor | null = null;
  for (;;) {
    const rows: RemoteRow[] = await remote.pull('accounts', after, pageSize);
    for (const row of rows) {
      const type = ACCOUNT_TYPES.find((t) => t === row.type);
      if (!row.deleted_at && typeof row.id === 'string' && typeof row.name === 'string' && type) {
        found.push({ id: row.id, name: row.name, type });
      }
    }
    if (rows.length < pageSize) return found;
    const last = rows[rows.length - 1];
    after = { at: String(last.server_updated_at), id: String(last.id) };
  }
}

/** Names match ignoring case and extra spaces: "Cash", " cash ", "CASH". */
const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * What the phone would bring into the account, and which of its accounts match one in the
 * cloud by name and type. Each side matches at most once (two "Cash" on the phone: only the
 * first matches), so a transfer between two phone accounts never ends up on one account.
 */
export function joinSummary(database: LedgerDatabase, remoteAccounts: readonly RemoteAccount[]): JoinSummary {
  const local = database.select().from(accounts).where(isNull(accounts.deletedAt)).orderBy(asc(accounts.sortOrder), asc(accounts.createdAt)).all();
  const entries = database.select({ n: count() }).from(transactions).where(isNull(transactions.deletedAt)).get()?.n ?? 0;
  const used = new Set<string>();
  const sameNames: SameNameAccount[] = [];
  for (const account of local) {
    const match = remoteAccounts.find((r) => !used.has(r.id) && r.type === account.type && nameKey(r.name) === nameKey(account.name));
    if (!match || match.id === account.id) continue;
    used.add(match.id);
    sameNames.push({ localId: account.id, remoteId: match.id, name: match.name, type: match.type });
  }
  return { accounts: local.length, entries, sameNames };
}

/**
 * "Merge": each phone account's entries move to the account's version of it (same id as in the
 * cloud, which the sync then pulls), and the phone's copy is removed. The account's opening
 * balance and date stay; the phone's are dropped (both counted the same money). These rows
 * never synced, so the phone's copies are removed for good, not marked deleted.
 */
export function mergeSameNameAccounts(database: LedgerDatabase, matches: readonly SameNameAccount[], now: string): void {
  database.transaction((tx) => {
    for (const { localId, remoteId } of matches) {
      tx.update(transactions).set({ fromId: remoteId, updatedAt: now }).where(eq(transactions.fromId, localId)).run();
      tx.update(transactions).set({ toId: remoteId, updatedAt: now }).where(eq(transactions.toId, localId)).run();
      tx.delete(accounts).where(eq(accounts.id, localId)).run();
    }
  });
}

/** "Keep both": the phone's copies are renamed "Cash (this phone)", so the two are told apart. */
export function renameSameNameAccounts(database: LedgerDatabase, matches: readonly SameNameAccount[], now: string): void {
  database.transaction((tx) => {
    for (const { localId } of matches) {
      const row = tx.select({ name: accounts.name }).from(accounts).where(and(eq(accounts.id, localId), isNull(accounts.deletedAt))).get();
      if (!row) continue;
      const base = row.name.trim().slice(0, NAME_MAX - THIS_PHONE.length).trimEnd();
      tx.update(accounts).set({ name: `${base}${THIS_PHONE}`, updatedAt: now }).where(eq(accounts.id, localId)).run();
    }
  });
}
