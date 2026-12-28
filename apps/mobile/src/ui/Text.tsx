import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';
import { type } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFor, lineHeightFor, type Weight } from '@/theme/fonts';
import { useLang } from '@/state/prefs';

export type TextVariant = keyof typeof type;
export type Tone = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'danger' | 'success' | 'warning' | 'onAccent' | 'onDark' | 'inverse' | 'violet';

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  tone?: Tone;
  weight?: Weight;
  align?: TextStyle['textAlign'];
}

export function Text({ variant = 'body', tone = 'primary', weight, align, style, maxFontSizeMultiplier = 2, ...rest }: TextProps) {
  const { colors } = useTheme();
  const lang = useLang();
  const spec = type[variant];
  const color: Record<Tone, string> = {
    primary: colors.text, secondary: colors.textSecondary, tertiary: colors.textTertiary, accent: colors.accent, danger: colors.danger,
    success: colors.success, warning: colors.warning, onAccent: colors.textOnAccent, onDark: colors.textOnDark, inverse: colors.inverseText, violet: colors.violet,
  };
  const upper = spec.uppercase && lang !== 'hi';
  return (
    <RNText
      {...rest}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[
        {
          fontFamily: fontFor(lang, weight ?? spec.weight),
          fontSize: spec.size,
          lineHeight: lineHeightFor(lang, spec.size, spec.line),
          letterSpacing: lang === 'hi' ? 0 : spec.tracking * spec.size,
          color: color[tone],
          textAlign: align,
          textTransform: upper ? 'uppercase' : undefined,
        },
        style,
      ]}
    />
  );
}
