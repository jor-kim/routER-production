export const ems = {
  red: '#c41e3a',
  dark: '#000000',
  navy: '#16213e',
  accent: '#0f3460',
} as const

export type ThemeName = 'dark' | 'light'

export interface ThemeColors {
  bg: string
  headerBg: string
  headerBorder: string
  text: string
  textMuted: string
  textMuted60: string
  textPlaceholder: string
  cardBg: string
  cardBorder: string
  inputBg: string
  inputBorder: string
  pillBg: string
  pillBorder: string
  segmentBg: string
  segmentInactive: string
  pickerBg: string
  pickerBorder: string
  badgeWaitBg: string
  modalOverlay: string
  green: string
  greenBtn: string
  slate900: string
  slate600: string
  gray900: string
  gray700: string
  gray600: string
  gray500: string
  gray300: string
  gray100: string
  white: string
  black: string
}

export function getThemeColors(theme: ThemeName): ThemeColors {
  if (theme === 'dark') {
    return {
      bg: ems.dark,
      headerBg: ems.navy,
      headerBorder: 'rgba(255,255,255,0.1)',
      text: '#ffffff',
      textMuted: 'rgba(255,255,255,0.7)',
      textMuted60: 'rgba(255,255,255,0.6)',
      textPlaceholder: 'rgba(255,255,255,0.4)',
      cardBg: ems.navy,
      cardBorder: 'rgba(255,255,255,0.15)',
      inputBg: ems.navy,
      inputBorder: 'rgba(255,255,255,0.2)',
      pillBg: 'rgba(255,255,255,0.1)',
      pillBorder: 'rgba(255,255,255,0.15)',
      segmentBg: 'rgba(255,255,255,0.08)',
      segmentInactive: 'rgba(255,255,255,0.7)',
      pickerBg: 'rgba(255,255,255,0.12)',
      pickerBorder: '#475569',
      badgeWaitBg: 'rgba(0,0,0,0.2)',
      modalOverlay: 'rgba(0,0,0,0.6)',
      green: '#4ade80',
      greenBtn: '#16a34a',
      slate900: '#0f172a',
      slate600: '#475569',
      gray900: '#111827',
      gray700: '#374151',
      gray600: '#6b7280',
      gray500: '#9ca3af',
      gray300: '#d1d5db',
      gray100: '#f3f4f6',
      white: '#ffffff',
      black: '#000000',
    }
  }
  return {
    bg: '#e2e8f0',
    headerBg: '#ffffff',
    headerBorder: 'rgba(0,0,0,0.14)',
    text: '#0f172a',
    textMuted: '#475569',
    textMuted60: '#64748b',
    textPlaceholder: '#94a3b8',
    cardBg: '#ffffff',
    cardBorder: 'rgba(15,23,42,0.14)',
    inputBg: '#ffffff',
    inputBorder: '#cbd5e1',
    pillBg: '#f1f5f9',
    pillBorder: '#cbd5e1',
    segmentBg: '#f1f5f9',
    segmentInactive: '#64748b',
    pickerBg: '#ffffff',
    pickerBorder: '#94a3b8',
    badgeWaitBg: '#f1f5f9',
    modalOverlay: 'rgba(0,0,0,0.5)',
    green: '#16a34a',
    greenBtn: '#16a34a',
    slate900: '#ffffff',
    slate600: '#d1d5db',
    gray900: '#111827',
    gray700: '#374151',
    gray600: '#6b7280',
    gray500: '#9ca3af',
    gray300: '#d1d5db',
    gray100: '#f3f4f6',
    white: '#ffffff',
    black: '#000000',
  }
}
