import { useState } from 'react';

import { HStack } from '@/lib/gluestack-ui/hstack';
import { Text } from '@/lib/gluestack-ui/text';
import { VStack } from '@/lib/gluestack-ui/vstack';
import { AuthError, authStore, isCloudConfigured } from '@/lib/supabase';
import { Button, GoogleLogo } from '@/lib/ui';

type GoogleSignInButtonProps = {
  /** After signing in; awaited with the button still loading (setup waits for the first sync). */
  onDone: () => void | Promise<void>;
};

/**
 * An "or" divider and "Continue with Google", under the email form's own button. Logs in, or
 * creates the account on the first sign-in; an email that already has a Coinroot account is
 * linked to it, so it's the same account either way. Hidden when this copy has no Supabase
 * settings.
 */
export function GoogleSignInButton({ onDone }: GoogleSignInButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isCloudConfigured) return null;

  const signIn = async () => {
    setError(null);
    setBusy(true);
    try {
      const session = await authStore.signInWithGoogle();
      // Closed the browser: nothing happened.
      if (session) await onDone();
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Could not log in with Google. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <VStack className="gap-5">
      <HStack className="items-center gap-3">
        <HStack className="h-px flex-1 bg-border" />
        <Text className="text-xs font-medium uppercase tracking-wider text-muted-foreground">or</Text>
        <HStack className="h-px flex-1 bg-border" />
      </HStack>
      <VStack className="gap-2">
        <Button
          label="Continue with Google"
          variant="outline"
          color="muted"
          size="lg"
          leading={<GoogleLogo size={20} />}
          loading={busy}
          loadingLabel="Waiting for Google…"
          onPress={() => void signIn()}
        />
        {error ? <Text className="text-sm text-destructive">{error}</Text> : null}
      </VStack>
    </VStack>
  );
}
