import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, usePreventRemove } from 'expo-router';
import { space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Entrance } from '@/motion/Entrance';
import { Sheet } from '@/ui/Sheet';
import { Dialog } from '@/ui/Dialog';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';

export interface SheetAction {
  key: string;
  label: string;
  icon: IconName;
  destructive?: boolean;
  onPress: () => void;
}

/** A list of actions in a bottom sheet; choosing one closes it first. */
export function ActionSheet({ visible, onClose, title, actions }: { visible: boolean; onClose: () => void; title?: string; actions: SheetAction[] }) {
  const { colors } = useTheme();
  // Keep the last actions while the sheet animates closed (the screen may already have cleared its selection).
  const [shown, setShown] = useState({ actions, title });
  if (visible && (actions !== shown.actions || title !== shown.title)) setShown({ actions, title });
  return (
    <Sheet visible={visible} onClose={onClose} title={shown.title}>
      <View style={styles.list}>
        {shown.actions.map((a, i) => (
          <Entrance key={a.key} index={i}>
            <PressableScale
              testID={`action-${a.key}`}
              haptic="selection"
              onPress={() => {
                onClose();
                a.onPress();
              }}
              accessibilityLabel={a.label}
              style={styles.row}>
              <View style={[styles.icon, { backgroundColor: a.destructive ? colors.dangerSoft : colors.surfaceSunken }]}>
                <Icon name={a.icon} size={20} color={a.destructive ? colors.danger : colors.text} />
              </View>
              <Text variant="bodyStrong" tone={a.destructive ? 'danger' : 'primary'} style={styles.flex}>
                {a.label}
              </Text>
            </PressableScale>
          </Entrance>
        ))}
      </View>
    </Sheet>
  );
}

export interface ConfirmRequest {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  /** A second, stronger choice, for example "Decline and ban". */
  alternative?: { label: string; onPress: () => void };
}

/** `ask(...)` shows a confirmation dialog; render `dialog` once in the screen. */
export function useConfirm(): { ask: (request: ConfirmRequest) => void; dialog: ReactNode } {
  const { t } = useT();
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const close = () => setRequest(null);
  const dialog = (
    <Dialog
      visible={request !== null}
      title={request?.title ?? ''}
      body={request?.body}
      onClose={close}
      actions={
        request
          ? [
              {
                label: request.confirmLabel,
                testID: 'confirm-yes',
                variant: request.destructive ? ('danger' as const) : ('primary' as const),
                onPress: () => {
                  close();
                  request.onConfirm();
                },
              },
              ...(request.alternative
                ? [
                    {
                      label: request.alternative.label,
                      testID: 'confirm-alternative',
                      variant: 'secondary' as const,
                      onPress: () => {
                        close();
                        request.alternative?.onPress();
                      },
                    },
                  ]
                : []),
              { label: request.cancelLabel ?? t('common.cancel'), variant: 'ghost' as const, onPress: close },
            ]
          : []
      }
    />
  );
  return { ask: setRequest, dialog };
}

/** Asks before leaving a form with unsaved input. Call `release()` right before navigating away after a successful save. */
export function useDiscardGuard(dirty: boolean): { guard: ReactNode; release: () => void } {
  const { t } = useT();
  const navigation = useNavigation();
  const [released, setReleased] = useState(false);
  const { ask, dialog } = useConfirm();
  usePreventRemove(dirty && !released, ({ data }) => {
    ask({
      title: t('social.common.discardTitle'),
      body: t('social.common.discardBody'),
      confirmLabel: t('social.common.discard'),
      cancelLabel: t('social.common.keepEditing'),
      destructive: true,
      onConfirm: () => navigation.dispatch(data.action),
    });
  });
  return { guard: dialog, release: () => setReleased(true) };
}

const styles = StyleSheet.create({
  list: { gap: space[1], paddingBottom: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 56 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});
