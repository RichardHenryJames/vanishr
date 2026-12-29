import { StyleSheet, View } from 'react-native';
import type { OrganizerDetail } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { Img } from '@/ui/Img';
import { Icon } from '@/ui/Icon';
import { Badge } from '@/ui/Badge';

export function OrganizerLogo({ organizer, size = 56 }: { organizer: Pick<OrganizerDetail, 'logo' | 'name'>; size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.logo, { width: size, height: size, borderRadius: size / 4, backgroundColor: colors.violetSoft }]} accessible accessibilityRole="image" accessibilityLabel={organizer.name}>
      {organizer.logo ? <Img image={organizer.logo} size="sm" style={StyleSheet.absoluteFill} showCredit={false} /> : <Icon name="megaphone" size={size * 0.45} />}
    </View>
  );
}

export function VerificationBadge({ status }: { status: OrganizerDetail['verificationStatus'] }) {
  const { t } = useT();
  if (status === 'verified') return <Badge tone="accent" icon="checkmark-circle" label={t('social.organiser.verified')} />;
  if (status === 'pending') return <Badge tone="violet" icon="hourglass" label={t('social.organiser.pending')} />;
  if (status === 'rejected') return <Badge tone="danger" icon="close-circle" label={t('social.organiser.rejected')} />;
  return <Badge label={t('social.organiser.none')} />;
}

const styles = StyleSheet.create({ logo: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' } });
