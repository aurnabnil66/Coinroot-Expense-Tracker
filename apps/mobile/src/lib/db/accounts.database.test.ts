import { describe, expect, it } from '@jest/globals';
import { isNull } from 'drizzle-orm';

import type { Account, Transaction } from '@/lib/types';
import { monthlySummary } from '@/lib/utils';

import { countAccountEntries, deleteAccount, insertAccount, OpeningDepositError } from './accounts.database';
import { rowToAccount, rowToTransaction, transactionToRow } from './mappers.database';
import { getAccountBalances } from './queries.database';
import { accounts, transactions } from './schema.database';
import { createTestDatabase } from './testing.database';

const NOW = '2026-12-01T10:00:00.000Z';
const LATER = '2026-12-14T09:00:00.000Z';

const account = (fields: Partial<Account> & Pick<Account, 'id' | 'name' | 'type'>): Account => ({
  openingBalance: 0,
  openingDate: '2026-11-01',
  archived: false,
  sortOrder: 0,
  savings: null,
  ...fields,
});

const bank = account({ id: 'bank', name: 'Primary Bank', type: 'bank', openingBalance: 500_000_00 });
const savings = account({ id: 'savings', name: 'Savings', type: 'savings', openingDate: '2026-12-01', sortOrder: 1 });

function withBank() {
  const database = createTestDatabase();
  insertAccount(database, bank, { now: NOW });
  return database;
}

describe('insertAccount', () => {
  it('adds an account without a transfer', () => {
    const database = withBank();
    expect(database.select().from(accounts).all().map(rowToAccount)).toEqual([bank]);
    expect(database.select().from(transactions).all()).toEqual([]);
  });

  it('opens a savings account with money moved from the bank: the bank goes down, nothing is spent', () => {
    const database = withBank();
    const transfer = insertAccount(database, savings, {
      now: NOW,
      deposit: { fromId: 'bank', amount: 100_000_00, transferId: 'deposit' },
    });

    expect(transfer).toMatchObject({
      id: 'deposit',
      type: 'transfer',
      fromId: 'bank',
      toId: 'savings',
      amount: 100_000_00,
      date: '2026-12-01',
      note: 'Opened Savings',
    });
    const balances = getAccountBalances(database);
    expect(balances.get('bank')).toBe(400_000_00);
    expect(balances.get('savings')).toBe(100_000_00);

    const all = database.select().from(transactions).all().map(rowToTransaction);
    const summary = monthlySummary('2026-12', all, [bank, savings]);
    expect(summary).toMatchObject({ income: 0, expenses: 0, movedToSavings: 100_000_00 });
  });

  it('writes nothing when the deposit is refused', () => {
    const database = withBank();
    const refuse = (deposit: Parameters<typeof insertAccount>[2]['deposit'], target: Account = savings) =>
      expect(() => insertAccount(database, target, { now: NOW, deposit })).toThrow(OpeningDepositError);

    refuse({ fromId: 'missing', amount: 100, transferId: 't1' });
    refuse({ fromId: 'bank', amount: 0, transferId: 't2' });
    refuse({ fromId: 'bank', amount: 10.5, transferId: 't3' });
    refuse({ fromId: 'savings', amount: 100, transferId: 't4' });
    // Only savings accounts are opened this way.
    refuse({ fromId: 'bank', amount: 100, transferId: 't5' }, account({ id: 'cash', name: 'Cash', type: 'cash' }));
    // Before the bank's opening date the money would never leave the bank.
    refuse({ fromId: 'bank', amount: 100, transferId: 't6' }, { ...savings, openingDate: '2026-10-31' });

    expect(database.select().from(accounts).all()).toHaveLength(1);
    expect(database.select().from(transactions).all()).toEqual([]);
  });
});

describe('deleteAccount', () => {
  const cash = account({ id: 'cash', name: 'Cash', type: 'cash', openingBalance: 1_000_00, sortOrder: 2 });
  const entry = (fields: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'fromId' | 'toId' | 'amount'>): Transaction => ({
    date: '2026-12-02',
    note: '',
    parentId: null,
    receivedFrom: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...fields,
  });

  function ledger() {
    const database = withBank();
    insertAccount(database, cash, { now: NOW });
    insertAccount(database, savings, { now: NOW, deposit: { fromId: 'bank', amount: 50_000_00, transferId: 'to-savings' } });
    const rows = [
      entry({ id: 'salary', type: 'income', fromId: 'salary-source', toId: 'bank', amount: 80_000_00 }),
      entry({ id: 'atm', type: 'transfer', fromId: 'bank', toId: 'cash', amount: 5_000_00 }),
      entry({ id: 'fee', type: 'expense', fromId: 'bank', toId: 'bank-charges', amount: 15_00 }),
      // Paid from the ATM cash: stays when the bank goes, without the link.
      entry({ id: 'cng', type: 'expense', fromId: 'cash', toId: 'transport', amount: 300_00, parentId: 'atm' }),
      entry({ id: 'lunch', type: 'expense', fromId: 'cash', toId: 'food', amount: 200_00 }),
    ];
    for (const row of rows) database.insert(transactions).values(transactionToRow(row)).run();
    return database;
  }

  it('counts the entries that use the account', () => {
    const database = ledger();
    // salary, ATM, fee and the savings deposit.
    expect(countAccountEntries(database, 'bank')).toBe(4);
    expect(countAccountEntries(database, 'cash')).toBe(3);
  });

  it('removes the account and its entries, unlinks entries that came from them, and keeps the rest', () => {
    const database = ledger();
    expect(deleteAccount(database, 'bank', LATER)).toBe(4);

    const live = database.select().from(transactions).where(isNull(transactions.deletedAt)).all().map(rowToTransaction);
    expect(live.map((tx) => tx.id).sort()).toEqual(['cng', 'lunch']);
    expect(live.find((tx) => tx.id === 'cng')).toMatchObject({ parentId: null, updatedAt: LATER });
    expect(live.find((tx) => tx.id === 'lunch')?.updatedAt).toBe(NOW);

    const balances = getAccountBalances(database);
    expect(balances.has('bank')).toBe(false);
    // The ATM withdrawal and the savings deposit went with the bank.
    expect(balances.get('cash')).toBe(1_000_00 - 300_00 - 200_00);
    expect(balances.get('savings')).toBe(0);

    // Soft deletes with a new updated_at, so they sync.
    const bankRow = database.select().from(accounts).all().find((row) => row.id === 'bank');
    expect(bankRow).toMatchObject({ deletedAt: LATER, updatedAt: LATER });
    expect(countAccountEntries(database, 'bank')).toBe(0);
  });

  it('deletes an account with no entries', () => {
    const database = withBank();
    expect(deleteAccount(database, 'bank', LATER)).toBe(0);
    expect(getAccountBalances(database).size).toBe(0);
  });
});
