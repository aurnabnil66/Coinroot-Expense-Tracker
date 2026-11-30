import type { PropsWithChildren, ReactNode } from 'react';
import { View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomTabInset, MaxContentWidth } from '@/lib/constants';

type ScreenContainerProps = PropsWithChildren<{
  /** Add the status bar height on top (tab screens). */
  safeTop?: boolean;
  /** Leave room for the tab bar at the bottom. */
  tabBar?: boolean;
  /** Extra bottom space, e.g. for a floating button or a pinned footer. */
  extraBottom?: number;
  /** Wrap children in a ScrollView (turn off for screens that render their own list). */
  scroll?: boolean;
  /** Pinned above the scrolling content (e.g. the title and a summary card); only children scroll. */
  header?: ReactNode;
}>;

/**
 * Space kept between the focused field and the top of the keyboard, so its label, hint or error
 * below it stay visible too.
 */
const KEYBOARD_GAP = 32;

/**
 * Full-screen background with the app's horizontal padding and max content width. The scroll
 * view is keyboard-aware: with Android edge-to-edge the window no longer shrinks for the
 * keyboard, so it scrolls the focused field (a note, an amount, a name…) above the keyboard.
 */
export function ScreenContainer({
  children,
  safeTop = false,
  tabBar = false,
  extraBottom = 0,
  scroll = true,
  header,
}: ScreenContainerProps) {
  const insets = useSafeAreaInsets();
  const paddingTop = safeTop ? insets.top : 0;
  const paddingBottom = (tabBar ? insets.bottom + BottomTabInset : insets.bottom) + 24 + extraBottom;

  if (!scroll) {
    return <View className="flex-1 bg-background" style={{ paddingTop }}>{children}</View>;
  }

  // The status bar space stays outside the scroll view, so content never scrolls under the
  // status bar (it's transparent with edge-to-edge).
  const scrollView = (
    <View className="flex-1 bg-background" style={{ paddingTop: header ? 0 : paddingTop }}>
      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        bottomOffset={KEYBOARD_GAP}
        contentContainerStyle={{ paddingBottom, alignItems: 'center' }}
        keyboardShouldPersistTaps="handled">
        <View className="w-full px-5" style={{ maxWidth: MaxContentWidth }}>
          {children}
        </View>
      </KeyboardAwareScrollView>
    </View>
  );

  if (!header) return scrollView;

  return (
    <View className="flex-1 bg-background" style={{ paddingTop }}>
      <View className="w-full self-center px-5 pb-1" style={{ maxWidth: MaxContentWidth }}>
        {header}
      </View>
      {scrollView}
    </View>
  );
}
