import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { space, type ReportReason, type ReportTargetType } from '@irl/shared';
import { api } from '@/api/client';
import { useTheme } from '@/theme/ThemeProvider';
import { useT, tNow } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/TextField';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { errorText, isStatus } from './errors';
import { QueryScope } from './FullScreen';

export interface ReportTarget {
  type: ReportTargetType;
  id: string;
  /** Offer "block this person too" when the report is about one person. */
  blockUser?: { id: string; name: string };
}

const REASONS: ReportReason[] = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'scam', 'misleading', 'illegal', 'underage', 'duplicate', 'other'];

function ReportFlow({ target, onClose, onBlock }: { target: ReportTarget; onClose: () => void; onBlock?: (user: { id: string; name: string }) => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);

  const send = useMutation({
    mutationFn: () => api.reports.create({ targetType: target.type, targetId: target.id, reason: reason!, details: details.trim() || null }),
    onSuccess: () => {
      haptics.success();
      showToast({ message: tNow('social.report.thanks'), icon: 'checkmark-circle' });
      if (alsoBlock && target.blockUser) onBlock?.(target.blockUser);
      onClose();
    },
    onError: (error) => {
      if (isStatus(error, 409)) {
        showToast({ message: tNow('social.report.already'), icon: 'information-circle' });
        onClose();
        return;
      }
      haptics.error();
      showToast({ message: isStatus(error, 429) ? tNow('social.report.limit') : errorText(error, tNow('social.report.failed')), icon: 'alert-circle' });
    },
  });

  if (!reason) {
    return (
      <ScrollView contentContainerStyle={styles.reasons}>
        <Text variant="secondary" tone="secondary">
          {t('social.report.subtitle')}
        </Text>
        {REASONS.map((r) => (
          <PressableScale
            key={r}
            testID={`report-${r}`}
            haptic="selection"
            onPress={() => setReason(r)}
            accessibilityLabel={t(`social.report.${r}`)}
            style={[styles.reason, { borderBottomColor: colors.border }]}>
            <Text variant="body" weight={600} style={styles.flex}>
              {t(`social.report.${r}`)}
            </Text>
            <Icon name="chevron-forward" size={18} color={colors.textTertiary} />
          </PressableScale>
        ))}
      </ScrollView>
    );
  }

  return (
    <Animated.View entering={FadeInRight.duration(220)} style={styles.details}>
      <PressableScale onPress={() => setReason(null)} accessibilityLabel={t('common.back')} style={styles.chosen}>
        <Icon name="arrow-back" size={18} />
        <Text variant="bodyStrong">{t(`social.report.${reason}`)}</Text>
      </PressableScale>
      <TextField label={t('social.report.details')} value={details} onChangeText={setDetails} multiline maxLength={1000} inputStyle={styles.input} />
      {target.blockUser ? (
        <PressableScale
          haptic="toggle"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: alsoBlock }}
          accessibilityLabel={t('social.report.blockToo', { name: target.blockUser.name })}
          onPress={() => setAlsoBlock((v) => !v)}
          style={styles.check}>
          <Icon name={alsoBlock ? 'checkbox' : 'square-outline'} color={alsoBlock ? colors.violet : colors.textSecondary} />
          <Text variant="secondary" style={styles.flex}>
            {t('social.report.blockToo', { name: target.blockUser.name })}
          </Text>
        </PressableScale>
      ) : null}
      <Button testID="report-send" label={t('social.report.submit')} variant="danger" onPress={() => send.mutate()} loading={send.isPending} />
    </Animated.View>
  );
}

/** Two step report: choose a reason, add details, send. */
export function ReportSheet({ target, onClose, onBlock }: { target: ReportTarget | null; onClose: () => void; onBlock?: (user: { id: string; name: string }) => void }) {
  const { t } = useT();
  // Keep the last target while the sheet animates closed.
  const [shown, setShown] = useState(target);
  if (target && target.id !== shown?.id) setShown(target);
  return (
    <Sheet visible={target !== null} onClose={onClose} title={t('social.report.title')}>
      {shown ? (
        <View style={styles.wrap}>
          <QueryScope>
            <ReportFlow key={shown.id} target={shown} onClose={onClose} onBlock={onBlock} />
          </QueryScope>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  wrap: { maxHeight: 460 },
  flex: { flex: 1 },
  reasons: { paddingBottom: space[3] },
  reason: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  details: { gap: space[3], paddingBottom: space[2] },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 44 },
  input: { minHeight: 88, textAlignVertical: 'top' },
  check: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 44 },
});
