/**
 * mobile/constants/theme.ts
 * Central design tokens for Memon Samaj Wadi mobile app.
 * Palette: Deep Green · White · Warm Gold · Light Neutrals
 */

export const Colors = {
  primary: "#0F4C3A",
  primaryDark: "#0A3528",
  primaryLight: "#176951",
  primarySoft: "#E8F3EF",

  gold: "#C69749",
  goldDark: "#A67B34",
  goldSoft: "#FBF5E8",

  background: "#F4F6F5",
  surface: "#FFFFFF",
  surfaceMuted: "#F9FAFB",
  border: "#E2E8F0",
  borderStrong: "#CBD5E1",

  text: "#1A2421",
  textSecondary: "#4B5C56",
  textMuted: "#7A8A84",
  white: "#FFFFFF",

  success: "#15803D",
  successBg: "#DCFCE7",
  warning: "#B45309",
  warningBg: "#FEF3C7",
  danger: "#B91C1C",
  dangerBg: "#FEE2E2",
  info: "#1D4ED8",
  infoBg: "#DBEAFE",
} as const;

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
  lg: 18,
  full: 999,
} as const;

