import { Platform } from 'react-native';

export const Colors = {
  bg: '#F4F5F7',
  card: '#FFFFFF',
  text: '#101828',
  textSecondary: '#667085',
  border: '#E5E7EB',
  primary: '#0E9384',
  primarySoft: '#D5EFEC',
  green: '#039855',
  greenSoft: '#ECFDF3',
  red: '#D92D20',
  redSoft: '#FEF3F2',
  chip: '#EEF0F3',
} as const;

/**
 * Warm neutrals. `stock` through `leader` are the receipt's own paper; `card`
 * and `line` warm the surfaces sitting beside it on the group screen, so those
 * tabs relate to the receipt without imitating it.
 */
export const Paper = {
  stock: '#FBF9F4',
  edge: '#ECE6D8',
  rule: '#DFDACD',
  leader: '#C9C2AC',
  card: '#FFFDF8',
  line: '#EBE5D8',
} as const;

/** Ties figures across the group screen to the receipt's printed numerals. */
export const Mono = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
}) as string;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;

/**
 * One muted family rather than eight saturated hues — a rainbow of bright
 * circles is the loudest childish signal in a list of people. Held to a narrow
 * band of lightness and low chroma so the set reads as a system, while the hues
 * stay far enough apart to still tell people apart. White initials clear 4.5:1
 * on every one.
 */
export const AvatarPalette = [
  '#4E6272',
  '#6A5F7B',
  '#7A5F5A',
  '#4F6B5C',
  '#77664A',
  '#5D5F72',
  '#7A5C68',
  '#456A6A',
] as const;
