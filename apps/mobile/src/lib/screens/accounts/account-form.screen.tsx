import { zodResolver } from '@hookform/resolvers/zod';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';

import { Text } from '@/lib/gluestack-ui/text';
import { VStack } from '@/lib/gluestack-ui/vstack';
import { LedgerPending } from '@/lib/components';
import { ACCOUNT_TYPE_COLORS } from '@/lib/constants';
import { useCategoryColors, useLedger, useLedgerQuery } from '@/lib/hooks';
import { countAccountEntries, db, getAccountBalances, ledgerStore, OpeningDepositError } from '@/lib/db';
import {
  type AccountFormInput,
  type AccountFormValues,
  accountFormDefaults,
  accountFormSchema,
  type SavingsFunding,
} from '@/lib/schemas';
import type { AccountType } from '@/lib/types';
import {
  Button,
  DateField,
  FieldShell,
  InitialBadge,
  ModalHeader,
  ScreenContainer,
  SegmentedControl,
  SelectField,
  type SelectOption,
  SwitchRow,
  TextField,
  useDialog,
} from '@/lib/ui';
import { deleteAccountMessage, formatTaka, formatTakaInput, parseTaka } from '@/lib/utils';

const TYPE_OPTIONS: { value: AccountType; label: string }[] = [
  { value: 'bank', label: 'Bank' },
  { value: 'cash', label: 'Cash' },
  { value: 'mobile_wallet', label: 'Wallet' },
  { value: 'savings', label: 'Savings' },
];

const FUNDING_OPTIONS: { value: SavingsFunding; label: string }[] = [
  { value: 'account', label: 'From an account' },
  { value: 'opening', label: 'Standalone' },
];

const NO_BALANCES = new Map<string, number>();

export function AccountFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { status, error } = useLedger();
  if (status === 'ready') return <AccountForm />;
  return (
    <View className="flex-1 bg-background">
      <ModalHeader title={id ? 'Edit account' : 'New account'} onClose={() => router.back()} />
      <LedgerPending status={status} error={error} />
    </View>
  );
}

/** Mounted once the ledger is loaded, so the default values come from real data. */
function AccountForm() {
  const { id, name } = useLocalSearchParams<{ id?: string; name?: string }>();
  const { accounts } = useLedger();
  const existing = id ? accounts.find((a) => a.id === id) : undefined;
  const palette = useCategoryColors();
  const dialog = useDialog();
  const balances = useLedgerQuery(getAccountBalances, []) ?? NO_BALANCES;
  // Accounts a new savings account can be opened from.
  const sources = accounts.filter((a) => !a.archived).sort((a, b) => a.sortOrder - b.sortOrder);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AccountFormInput, unknown, AccountFormValues>({
    resolver: zodResolver(accountFormSchema),
    defaultValues: existing
      ? {
          name: existing.name,
          type: existing.type,
          openingBalance: formatTakaInput(existing.openingBalance),
          openingDate: existing.openingDate,
          archived: existing.archived,
          funding: 'opening',
          fromId: '',
          deposit: '',
        }
      : { ...accountFormDefaults(), name: name ?? '', funding: sources.length > 0 ? 'account' : 'opening' },
    mode: 'onTouched',
  });
  const [type, funding, fromId, deposit] = useWatch({ control, name: ['type', 'funding', 'fromId', 'deposit'] });
  // A new savings account opened with money moved from another account.
  const fundedFromAccount = !existing && type === 'savings' && funding === 'account';

  const sourceOptions: SelectOption[] = sources.map((a) => ({
    value: a.id,
    label: a.name,
    trailing: formatTaka(balances.get(a.id) ?? 0),
    leading: <InitialBadge label={a.name} color={palette[ACCOUNT_TYPE_COLORS[a.type]]} size="sm" />,
  }));
  const source = sources.find((a) => a.id === fromId);
  const depositHint = (() => {
    if (!source) return 'Saved as a transfer, so it isn’t counted as spending.';
    const left = (balances.get(source.id) ?? 0) - (parseTaka(deposit ?? '') ?? 0);
    return left < 0
      ? `That’s more than ${source.name} has (${formatTaka(balances.get(source.id) ?? 0)}).`
      : `Leaves ${formatTaka(left)} in ${source.name}. Not counted as spending.`;
  })();

  const onSubmit = async ({ funding: fundingChoice, fromId: sourceId, deposit: amount, ...values }: AccountFormValues) => {
    const funded = !existing && values.type === 'savings' && fundingChoice === 'account';
    try {
      // A funded account starts empty: its money arrives with the transfer.
      const input = { ...values, openingBalance: funded ? 0 : values.openingBalance, savings: existing?.savings ?? null };
      if (existing) await ledgerStore.updateAccount(existing.id, input);
      else await ledgerStore.addAccount(input, funded ? { fromId: sourceId, amount } : undefined);
      router.back();
    } catch (e) {
      setError('root', { message: e instanceof OpeningDepositError ? e.message : 'Could not save. Please try again.' });
    }
  };

  /**
   * Deletes the account and every entry that uses it, after a warning. With entries, an active
   * account can be archived instead (hidden, history kept). Then back to the Accounts tab, since
   * the account's detail screen below this one is gone.
   */
  const confirmDelete = async () => {
    if (!existing) return;
    const entries = countAccountEntries(db, existing.id);
    const remove = () => ledgerStore.deleteAccount(existing.id);
    const choice = await dialog.show({
      title: `Delete ${existing.name}?`,
      message: deleteAccountMessage(existing.name, entries),
      tone: 'danger',
      errorMessage: 'Could not delete the account. Please try again.',
      actions:
        entries > 0 && !existing.archived
          ? [
              { label: entries === 1 ? 'Delete account and 1 entry' : `Delete account and ${entries} entries`, value: 'delete', variant: 'destructive', onPress: remove },
              {
                label: 'Archive instead',
                value: 'archive',
                variant: 'secondary',
                onPress: () => ledgerStore.updateAccount(existing.id, { ...existing, archived: true }),
              },
              { label: 'Cancel', value: 'cancel', variant: 'ghost' },
            ]
          : [
              { label: 'Cancel', value: 'cancel', variant: 'secondary' },
              { label: 'Delete', value: 'delete', variant: 'destructive', onPress: remove },
            ],
    });
    if (choice === 'delete') router.dismissAll();
    else if (choice === 'archive') router.back();
  };

  return (
    <View className="flex-1 bg-background">
      <ModalHeader title={existing ? 'Edit account' : 'New account'} onClose={() => router.back()} />
      <ScreenContainer>
        <VStack className="gap-5 pt-5">
          <Controller
            control={control}
            name="name"
            render={({ field, fieldState }) => (
              <TextField
                label="Name"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={fieldState.error?.message}
                placeholder="e.g. Main Bank, Cash, Mobile Wallet"
                autoFocus={!existing && !name}
                maxLength={40}
              />
            )}
          />

          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <FieldShell label="Type" hint={field.value === 'savings' ? 'Savings schemes, fixed deposits and savings accounts. Deposits show as “moved to savings”, not spending.' : undefined}>
                <SegmentedControl options={TYPE_OPTIONS} value={field.value} onChange={field.onChange} />
              </FieldShell>
            )}
          />

          {!existing && type === 'savings' && sources.length > 0 ? (
            <Controller
              control={control}
              name="funding"
              render={({ field }) => (
                <FieldShell label="Where does the money come from?">
                  <SegmentedControl options={FUNDING_OPTIONS} value={field.value} onChange={field.onChange} />
                </FieldShell>
              )}
            />
          ) : null}

          {fundedFromAccount ? (
            <>
              <Controller
                control={control}
                name="fromId"
                render={({ field, fieldState }) => (
                  <SelectField
                    label="Move money from"
                    sheetTitle="Move money from"
                    value={field.value || null}
                    options={sourceOptions}
                    onChange={(value) => field.onChange(value ?? '')}
                    onBlur={field.onBlur}
                    error={fieldState.error?.message}
                    placeholder="Choose an account"
                  />
                )}
              />
              <Controller
                control={control}
                name="deposit"
                render={({ field, fieldState }) => (
                  <TextField
                    label="Amount to move (৳)"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    error={fieldState.error?.message}
                    hint={depositHint}
                    placeholder="0"
                    type="money"
                  />
                )}
              />
            </>
          ) : (
            <Controller
              control={control}
              name="openingBalance"
              render={({ field, fieldState }) => (
                <TextField
                  label={type === 'savings' && !existing ? 'Current balance (৳)' : 'Opening balance (৳)'}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={fieldState.error?.message}
                  hint="Money in the account at the start of the date below. Not counted as income."
                  placeholder="0"
                  type="money"
                />
              )}
            />
          )}

          <Controller
            control={control}
            name="openingDate"
            render={({ field, fieldState }) => (
              <DateField
                label={fundedFromAccount ? 'Opened on' : 'As of'}
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />

          {existing ? (
            <Controller
              control={control}
              name="archived"
              render={({ field }) => (
                <SwitchRow
                  label="Archived"
                  description="Hidden from pickers and totals. History stays."
                  value={field.value}
                  onValueChange={field.onChange}
                />
              )}
            />
          ) : null}

          {errors.root ? <Text className="text-sm text-destructive">{errors.root.message}</Text> : null}

          <Button
            label={existing ? 'Save changes' : fundedFromAccount ? 'Open savings account' : 'Add account'}
            loading={isSubmitting}
            onPress={() => void handleSubmit(onSubmit)()}
          />

          {existing ? (
            <Button label="Delete account" variant="ghost" color="danger" disabled={isSubmitting} onPress={() => void confirmDelete()} />
          ) : null}
        </VStack>
      </ScreenContainer>
    </View>
  );
}
