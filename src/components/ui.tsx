import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { AvatarPalette, Colors, Mono as MONO, Paper, Radius, Spacing } from '@/constants/theme';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/**
 * Apple's move/reposition spring: damping ratio ~1.0 (settles without overshoot)
 * and a response of ~0.4s. Critical damping for mass 1 at stiffness 260 is
 * 2·√260 ≈ 32.2, and the response is 2π/√260 ≈ 0.39s — so these aren't arbitrary
 * numbers, they're that pair solved. No bounce, because selecting a tab carries
 * no momentum of its own; overshoot is earned by flicks, not taps.
 */
const MOVE_SPRING = { mass: 1, stiffness: 260, damping: 32 };

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (alive) setReduce(on);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/**
 * A segmented control whose selection slides on a spring rather than cutting.
 *
 * The spring is interruptible by construction — retargeting mid-flight carries
 * the indicator on from wherever it currently is, so tapping through tabs faster
 * than it settles never jumps. Labels respond on press-*down* and commit on
 * press-up, and the whole motion collapses to an instant move under Reduce Motion.
 */
export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const reduceMotion = useReduceMotion();
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.key === value),
  );
  const segment = trackWidth > 0 ? trackWidth / tabs.length : 0;
  const x = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const to = index * segment;
    if (segment === 0 || reduceMotion) {
      x.setValue(to);
      return;
    }
    Animated.spring(x, { toValue: to, useNativeDriver: true, ...MOVE_SPRING }).start();
  }, [index, segment, reduceMotion, x]);

  return (
    <View style={styles.segmented}>
      <View
        style={styles.segmentedTrack}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      >
        {segment > 0 ? (
          <Animated.View
            style={[styles.segmentedIndicator, { width: segment, transform: [{ translateX: x }] }]}
          />
        ) : null}
        {tabs.map((tab) => {
          const selected = tab.key === value;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onChange(tab.key)}
              style={styles.segment}
            >
              {({ pressed }) => (
                <Text
                  style={[
                    styles.segmentLabel,
                    selected && styles.segmentLabelSelected,
                    pressed && !selected && { opacity: 0.5 },
                  ]}
                >
                  {tab.label}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger';

export function AppButton({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && { backgroundColor: Colors.primary },
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'danger' && { backgroundColor: Colors.redSoft },
        pressed && { opacity: 0.7 },
        isDisabled && { opacity: 0.5 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? '#fff' : Colors.primary} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            variant === 'primary' && { color: '#fff' },
            variant === 'secondary' && { color: Colors.text },
            variant === 'danger' && { color: Colors.red },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function TextField({
  label,
  ...inputProps
}: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: Spacing.xs }}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={Colors.textSecondary}
        {...inputProps}
        style={[styles.input, inputProps.style]}
      />
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && { backgroundColor: Colors.primary }]}
    >
      <Text style={[styles.chipText, selected && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

/** Colored circle with the person's initials; color is stable per user id. */
export function Avatar({ id, name, size = 36 }: { id: string; name: string; size?: number }) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  const color = AvatarPalette[Math.abs(hash) % AvatarPalette.length];
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.4 }}>
        {initials || '?'}
      </Text>
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <Text style={styles.errorText}>{children}</Text>;
}

/** Type only — an oversized emoji as illustration is what makes an empty screen
 *  read as a toy. The words do the work. */
export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {hint ? <Text style={styles.emptyHint}>{hint}</Text> : null}
    </View>
  );
}

/**
 * React Native draws single-side dashed/dotted borders inconsistently across
 * platforms (Android generally falls back to solid), so the receipt's rules and
 * price leaders are clipped runs of characters instead — one text node each.
 */
function DashRule({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.ruleClip, style]}>
      <Text numberOfLines={1} ellipsizeMode="clip" style={styles.ruleText}>
        {'–'.repeat(200)}
      </Text>
    </View>
  );
}

/** Periods on the baseline, the way a printed bill walks your eye to the price. */
function DotLeader() {
  return (
    <Text numberOfLines={1} ellipsizeMode="clip" style={styles.leader}>
      {'.'.repeat(200)}
    </Text>
  );
}

/** Background-coloured circles pulled half outside the clipped paper, which
 *  punches a scalloped tear into its top and bottom edges. */
function TornEdge({ edge }: { edge: 'top' | 'bottom' }) {
  return (
    <View style={[styles.tornRow, edge === 'top' ? { marginTop: -7 } : { marginBottom: -7 }]}>
      {Array.from({ length: 18 }).map((_, i) => (
        <View key={i} style={styles.tornDot} />
      ))}
    </View>
  );
}

/**
 * A receipt-style surface: flat paper stock torn at both ends, a centered
 * store-style header, and dotted price leaders on each line item. Used for the
 * itemized expense list.
 *
 * The shadow lives on an outer wrapper because a view cannot both clip its
 * children and cast a shadow — `overflow: 'hidden'` masks the layer's shadow too.
 */
export function Receipt({
  title,
  subtitle,
  footerCode,
  total,
  children,
}: {
  title: string;
  subtitle: string;
  footerCode: string;
  total?: { label: string; value: string };
  children: ReactNode;
}) {
  return (
    <View style={styles.receiptShadow}>
      <View style={styles.receipt}>
        <TornEdge edge="top" />
        <View style={styles.receiptHead}>
          <Text style={styles.receiptTitle}>{title.toUpperCase()}</Text>
          <Text style={styles.receiptSubtitle}>{subtitle.toUpperCase()}</Text>
        </View>
        <DashRule style={styles.receiptHeadRule} />
        <View style={styles.receiptBody}>
          <View style={styles.receiptColumnLabels}>
            <Text style={styles.receiptColumnLabel}>Item</Text>
            <Text style={styles.receiptColumnLabel}>Amt</Text>
          </View>
          {children}
          {total ? (
            <>
              <DashRule style={styles.receiptTotalRule} />
              <View style={styles.receiptTotalRow}>
                <Text style={styles.receiptTotalLabel}>{total.label}</Text>
                <Text style={styles.receiptTotalValue}>{total.value}</Text>
              </View>
            </>
          ) : null}
        </View>
        <Text style={styles.receiptFooterCode}>{footerCode}</Text>
        <TornEdge edge="bottom" />
      </View>
    </View>
  );
}

/**
 * One line item inside a Receipt: title with a dotted price leader, meta below.
 *
 * Rows are separated by space rather than a rule — a dashed divider under every
 * row, above the dotted leader already crossing it, reads as texture.
 */
export function ReceiptRow({
  title,
  meta,
  amount,
}: {
  title: string;
  meta: string;
  amount: string;
}) {
  return (
    <View style={styles.receiptRow}>
      <View style={styles.receiptRowLine}>
        <Text style={styles.receiptRowTitle} numberOfLines={1}>
          {title}
        </Text>
        <DotLeader />
        <Text style={styles.receiptRowAmount}>{amount}</Text>
      </View>
      <Text style={styles.receiptRowMeta}>{meta}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  segmented: {
    marginHorizontal: Spacing.md,
    marginTop: Spacing.sm,
    backgroundColor: Colors.chip,
    borderRadius: Radius.full,
    padding: 4,
  },
  segmentedTrack: {
    flexDirection: 'row',
  },
  segmentedIndicator: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: Radius.full,
    backgroundColor: Colors.card,
    shadowColor: '#101828',
    shadowOpacity: 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
  },
  segmentLabel: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.1, // small text reads better opened up a touch
    color: Colors.textSecondary,
  },
  segmentLabelSelected: {
    color: Colors.text,
  },
  button: {
    minHeight: 50,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  buttonSecondary: {
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  input: {
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    fontSize: 16,
    color: Colors.text,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: Colors.chip,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  errorText: {
    color: Colors.red,
    fontSize: 14,
  },
  empty: {
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xl + Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.3,
    color: Colors.text,
    textAlign: 'center',
  },
  emptyHint: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 300,
  },
  ruleClip: {
    height: 10,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ruleText: {
    fontFamily: MONO,
    fontSize: 11,
    lineHeight: 12,
    letterSpacing: 1.5,
    color: Paper.rule,
  },
  leader: {
    flex: 1,
    minWidth: 10,
    fontFamily: MONO,
    fontSize: 13,
    letterSpacing: 2,
    color: Paper.leader,
    marginHorizontal: 6,
  },
  receiptShadow: {
    backgroundColor: Paper.stock,
    borderRadius: 2,
    shadowColor: '#101828',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  receipt: {
    backgroundColor: Paper.stock,
    borderRadius: 2,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Paper.edge,
  },
  receiptHead: {
    alignItems: 'center',
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  receiptTitle: {
    fontFamily: MONO,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.text,
    textAlign: 'center',
  },
  receiptSubtitle: {
    fontFamily: MONO,
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 4,
    letterSpacing: 0.4,
  },
  receiptHeadRule: {
    marginHorizontal: Spacing.md,
  },
  receiptBody: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
  },
  receiptColumnLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs + 2,
  },
  receiptColumnLabel: {
    fontFamily: MONO,
    fontSize: 11,
    letterSpacing: 0.6,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
  },
  receiptRow: {
    paddingVertical: Spacing.sm + 3,
  },
  receiptRowLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  receiptRowTitle: {
    flexShrink: 1,
    fontFamily: MONO,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
  receiptRowMeta: {
    fontFamily: MONO,
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 3,
  },
  receiptRowAmount: {
    fontFamily: MONO,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  receiptTotalRule: {
    marginTop: Spacing.xs,
  },
  receiptTotalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
  },
  receiptTotalLabel: {
    fontFamily: MONO,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: Colors.text,
  },
  receiptTotalValue: {
    fontFamily: MONO,
    fontSize: 20,
    fontWeight: '800',
    color: Colors.primary,
    fontVariant: ['tabular-nums'],
  },
  receiptFooterCode: {
    fontFamily: MONO,
    fontSize: 10,
    letterSpacing: 1.5,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingTop: Spacing.sm + 2,
    paddingBottom: Spacing.sm,
  },
  tornRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  tornDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: Colors.bg,
  },
});
