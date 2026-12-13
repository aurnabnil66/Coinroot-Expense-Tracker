import { z } from 'zod';

import { ACCOUNT_TYPES } from '@/lib/types';
import { isDateKey, parseTaka, todayKey } from '@/lib/utils';

const takaAmount = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const poisha = value === '' ? 0 : parseTaka(value);
    if (poisha === null) {
      ctx.addIssue({ code: 'custom', message: 'Enter an amount like 5000 or 1250.50' });
      return z.NEVER;
    }
    return poisha;
  });

/**
 * Where a new savings account's money comes from: moved from another account (`account`,
 * saved as a transfer, so that account's balance goes down) or already saved (`opening`, an
 * opening balance like any other account; "Standalone" in the form).
 */
export const SAVINGS_FUNDING = ['account', 'opening'] as const;
export type SavingsFunding = (typeof SAVINGS_FUNDING)[number];

export const accountFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Give the account a name').max(40, 'Keep the name under 40 characters'),
    type: z.enum(ACCOUNT_TYPES),
    openingBalance: takaAmount,
    openingDate: z.string().refine(isDateKey, 'Pick a valid date'),
    archived: z.boolean(),
    /** New savings accounts only; ignored otherwise. */
    funding: z.enum(SAVINGS_FUNDING),
    /** The account the money comes from (`funding: 'account'`). */
    fromId: z.string(),
    /** How much moves into the new savings account (`funding: 'account'`). */
    deposit: takaAmount,
  })
  .superRefine((values, ctx) => {
    if (values.type !== 'savings' || values.funding !== 'account') return;
    if (!values.fromId) ctx.addIssue({ code: 'custom', path: ['fromId'], message: 'Choose the account the money comes from' });
    if (values.deposit <= 0) ctx.addIssue({ code: 'custom', path: ['deposit'], message: 'Enter how much you are moving' });
  });

export type AccountFormInput = z.input<typeof accountFormSchema>;
export type AccountFormValues = z.output<typeof accountFormSchema>;

export const accountFormDefaults = (): AccountFormInput => ({
  name: '',
  type: 'bank',
  openingBalance: '',
  openingDate: todayKey(),
  archived: false,
  funding: 'account',
  fromId: '',
  deposit: '',
});
