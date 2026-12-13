import { and, count, eq, inArray, isNull, not, or } from 'drizzle-orm';

import type { Account, Transaction } from '@/lib/types';
import { formatFullDate } from '@/lib/utils';

import { accountToRow, rowToAccount, transactionToRow } from './mappers.database';
import type { LedgerDatabase } from './queries.database';
import { accounts, transactions } from './schema.database';

/**
 * Money moved from one of the user's accounts into a new savings account when it's opened,
 * e.g. the first deposit from the primary bank account. Saved as a transfer, so the source
 * account's balance goes down and it's never counted as spending.
 */
export type OpeningDeposit = {
  /** The account the money comes from. */
  fromId: string;
  /** Poisha, more than 0. */
  amount: number;
  /** The new transfer's id (`newId()` in the app). */
  transferId: string;
};

/** Why an opening deposit can't be saved; the message can be shown as is. */
export class OpeningDepositError extends Error {}

/**
 * Adds an account and, for a savings account opened with money from another account, the
 * transfer that moves it there, dated the new account's opening date. Both are written in one
 * database transaction, so the money never leaves one account without reaching the other.
 * Returns the transfer, or `null` without a deposit.
 */
export function insertAccount(
  database: LedgerDatabase,
  account: Account,
  { now, deposit = null }: { now: string; deposit?: OpeningDeposit | null }
): Transaction | null {
  const transfer = deposit ? openingTransfer(database, account, deposit, now) : null;
  database.transaction((tx) => {
    tx.insert(accounts)
      .values({ ...accountToRow(account), createdAt: now, updatedAt: now })
      .run();
    if (transfer) tx.insert(transactions).values(transactionToRow(transfer)).run();
  });
  return transfer;
}

/** Checks the deposit against the source account and builds its transfer. */
function openingTransfer(database: LedgerDatabase, account: Account, deposit: OpeningDeposit, now: string): Transaction {
  if (account.type !== 'savings') throw new OpeningDepositError('Only a savings account can be opened with money from another account.');
  if (!Number.isSafeInteger(deposit.amount) || deposit.amount <= 0) throw new OpeningDepositError('Enter how much you are moving.');
  if (deposit.fromId === account.id) throw new OpeningDepositError('Choose another account to move the money from.');

  const [row] = database
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, deposit.fromId), isNull(accounts.deletedAt)))
    .all();
  if (!row) throw new OpeningDepositError('The account the money comes from no longer exists.');
  const source = rowToAccount(row);
  // Balances only count entries on or after an account's opening date, so an earlier
  // transfer would add to the savings account without leaving the source.
  if (account.openingDate < source.openingDate) {
    throw new OpeningDepositError(`${source.name} starts on ${formatFullDate(source.openingDate)}. Pick that day or later.`);
  }

  return {
    id: deposit.transferId,
    date: account.openingDate,
    type: 'transfer',
    fromId: source.id,
    toId: account.id,
    amount: deposit.amount,
    note: `Opened ${account.name}`,
    parentId: null,
    receivedFrom: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** Live entries that move money in or out of the account. */
const entriesOf = (accountId: string) =>
  and(isNull(transactions.deletedAt), or(eq(transactions.fromId, accountId), eq(transactions.toId, accountId)));

/** How many live entries use the account (as from or to): what deleting it would remove. */
export function countAccountEntries(database: LedgerDatabase, accountId: string): number {
  return database.select({ n: count() }).from(transactions).where(entriesOf(accountId)).get()?.n ?? 0;
}

/**
 * Deletes an account (soft delete, so the deletion syncs) together with every entry that uses
 * it, in one database transaction: its income and expenses, and transfers to or from other
 * accounts, which changes those accounts' balances. Entries elsewhere that were linked to a
 * deleted one keep their money and lose the link, like deleting a single transaction.
 * Returns how many entries were deleted.
 */
export function deleteAccount(database: LedgerDatabase, accountId: string, now: string): number {
  return database.transaction((tx) => {
    const deleted = tx.select({ id: transactions.id }).from(transactions).where(entriesOf(accountId));
    tx.update(transactions)
      .set({ parentId: null, updatedAt: now })
      .where(and(isNull(transactions.deletedAt), inArray(transactions.parentId, deleted), not(or(eq(transactions.fromId, accountId), eq(transactions.toId, accountId))!)))
      .run();
    const entries = tx.select({ n: count() }).from(transactions).where(entriesOf(accountId)).get()?.n ?? 0;
    tx.update(transactions).set({ deletedAt: now, updatedAt: now }).where(entriesOf(accountId)).run();
    tx.update(accounts)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(accounts.id, accountId), isNull(accounts.deletedAt)))
      .run();
    return entries;
  });
}
