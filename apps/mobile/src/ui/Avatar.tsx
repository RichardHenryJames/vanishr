import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import type { UserSummary } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

const TINTS = ['#8D75FF', '#E0705A', '#2F9E8F', '#D6893A', '#4C6EF5', '#B04A8B'];

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = Array.from(parts[0] ?? '')[0] ?? '?';
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1] ?? '')[0] ?? '') : '';
  return (first + last).toUpperCase();
}

function tint(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return TINTS[Math.abs(h) % TINTS.length]!;
}

/** `ring` draws the lime halo used for people you follow. */
export function Avatar({ user, size = 40, ring = false }: { user: UserSummary; size?: number; ring?: boolean }) {
  const { colors } = useTheme();
  const inner = ring ? size - 6 : size;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={user.displayName}
      style={[{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }, ring ? { borderWidth: 2, borderColor: colors.accent } : null]}>
      <View style={{ width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden', backgroundColor: tint(user.id), alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="meta" style={{ color: '#FFFFFF', fontSize: inner * 0.38, lineHeight: inner * 0.56 }} maxFontSizeMultiplier={1}>
          {initials(user.displayName)}
        </Text>
        {user.avatar ? <Image source={{ uri: user.avatar.urls.sm }} style={StyleSheet.absoluteFill} contentFit="cover" transition={180} /> : null}
      </View>
    </View>
  );
}

export function AvatarStack({ users, total, size = 28, max = 4, ringFirst = false }: { users: UserSummary[]; total?: number; size?: number; max?: number; ringFirst?: boolean }) {
  const { colors } = useTheme();
  const shown = users.slice(0, max);
  const extra = (total ?? users.length) - shown.length;
  if (shown.length === 0 && extra <= 0) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }} accessible accessibilityLabel={shown.map((u) => u.displayName).join(', ')}>
      {shown.map((u, i) => (
        <View key={u.id} style={{ marginLeft: i === 0 ? 0 : -size * 0.32, borderRadius: size, borderWidth: 2, borderColor: colors.surfaceRaised, zIndex: max - i }}>
          <Avatar user={u} size={size} ring={ringFirst && i === 0} />
        </View>
      ))}
      {extra > 0 ? (
        <Text variant="meta" tone="secondary" style={{ marginLeft: 6 }}>
          +{extra}
        </Text>
      ) : null}
    </View>
  );
}
