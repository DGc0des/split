import { useContext } from 'react';
import { SafeAreaInsetsContext, type EdgeInsets } from 'react-native-safe-area-context';

const ZERO_INSETS: EdgeInsets = { top: 0, bottom: 0, left: 0, right: 0 };

/**
 * Safe-area insets that never throw.
 *
 * `useSafeAreaInsets()` raises "No safe area value available" when no
 * SafeAreaProvider sits above the component, which is what happens on screens
 * presented as native modals. We only use insets for padding, so falling back
 * to zero degrades the layout slightly instead of crashing the screen.
 */
export function useInsets(): EdgeInsets {
  return useContext(SafeAreaInsetsContext) ?? ZERO_INSETS;
}
