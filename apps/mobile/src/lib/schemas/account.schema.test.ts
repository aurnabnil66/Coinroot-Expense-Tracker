import { describe, expect, it } from '@jest/globals';

import { type AccountFormInput, accountFormDefaults, accountFormSchema } from './account.schema';

const form = (fields: Partial<AccountFormInput>): AccountFormInput => ({ ...accountFormDefaults(), name: 'Savings', ...fields });

const errorPaths = (input: AccountFormInput) => {
  const result = accountFormSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
};

describe('accountFormSchema', () => {
  it('asks for the account and amount when a savings account is opened from another account', () => {
    expect(errorPaths(form({ type: 'savings', funding: 'account' }))).toEqual(['fromId', 'deposit']);
  });

  it('reads the moved amount in poisha', () => {
    const result = accountFormSchema.parse(form({ type: 'savings', funding: 'account', fromId: 'bank', deposit: '1,000.50' }));
    expect(result).toMatchObject({ funding: 'account', fromId: 'bank', deposit: 100050 });
  });

  it('ignores the funding fields for an already-saved savings account and other types', () => {
    expect(errorPaths(form({ type: 'savings', funding: 'opening', openingBalance: '5000' }))).toEqual([]);
    expect(errorPaths(form({ type: 'bank', funding: 'account' }))).toEqual([]);
  });

  it('still checks the amount typed', () => {
    expect(errorPaths(form({ type: 'savings', funding: 'account', fromId: 'bank', deposit: 'abc' }))).toEqual(['deposit']);
  });
});
