import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, View, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationPrefKey, Preferences } from '@irl/shared';
import { space } from '@irl/shared';
import { api } from '@/api/client';
import { sessionStore } from '@/auth/session';
import type { TKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { pushPermission, registerPush } from '@/push/push';
import { haptics } from '@/util/haptics';
import { Button } from '@/ui/Button';
import { type IconName } from '@/ui/Icon';
import { ListRow, Section } from '@/ui/ListRow';
import { Skeleton } from '@/ui/Skeleton';
import { Switch } from '@/ui/Switch';
import { Text } from '@/ui/Text';
import { showToast } from '@/ui/Toast';

const CHANNELS: { key: NotificationPrefKey; label: TKey; icon: IconName }[] = [
  { key: 'invites', label: 'settings.notif_invites', icon: 'mail-outline' },
  { key: 'plans', label: 'settings.notif_plans', icon: 'people-outline' },
  { key: 'going', label: 'settings.notif_going', icon: 'walk-outline' },
  { key: 'reminders', label: 'settings.notif_reminders', icon: 'alarm-outline' },
  { key: 'messages', label: 'settings.notif_messages', icon: 'chatbubble-outline' },
  { key: 'follows', label: 'settings.notif_follows', icon: 'person-add-outline' },
  { key: 'community', label: 'settings.notif_community', icon: 'planet-outline' },
  { key: 'organizer', label: 'settings.notif_organizer', icon: 'megaphone-outline' },
  { key: 'email', label: 'settings.notif_email', icon: 'at-outline' },
];

const KEY = ['me', 'preferences'];

/** Device permission first, then one switch per kind of notification (saved on the server). */
export function NotificationSettings() {
  const { t } = useT();
  const signedIn = sessionStore.use((s) => s.status === 'signedIn');
  const client = useQueryClient();
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined' | null>(null);
  const query = useQuery({ queryKey: KEY, queryFn: () => api.me.preferences(), enabled: signedIn });

  const refreshPermission = useCallback(() => {
    pushPermission()
      .then(setPermission)
      .catch(() => setPermission(null));
  }, []);

  // Coming back from the phone's settings must update the row at once.
  useFocusEffect(refreshPermission);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshPermission();
    });
    return () => sub.remove();
  }, [refreshPermission]);

  const save = useMutation({
    mutationFn: (next: Preferences) => api.me.setPreferences(next),
    onMutate: async (next) => {
      await client.cancelQueries({ queryKey: KEY });
      const previous = client.getQueryData<Preferences>(KEY);
      client.setQueryData(KEY, next);
      return { previous };
    },
    onError: (_error, _next, context) => {
      if (context?.previous) client.setQueryData(KEY, context.previous);
      haptics.error();
      showToast({ message: t('settings.saveFailed'), icon: 'alert-circle' });
    },
  });

  if (!signedIn) return null;

  const turnOn = async () => {
    if (permission === 'denied') {
      await Linking.openSettings();
      return;
    }
    await registerPush({ ask: true });
    refreshPermission();
  };

  return (
    <>
      {permission && permission !== 'granted' ? (
        <Section title={t('settings.notifications')}>
          <View style={styles.permission}>
            <Text variant="secondary" tone="secondary">
              {t('settings.pushOff')}
            </Text>
            <Button size="md" icon="notifications" label={permission === 'denied' ? t('settings.openSettings') : t('settings.turnOnPush')} onPress={() => void turnOn()} />
          </View>
        </Section>
      ) : null}
      <Section title={permission && permission !== 'granted' ? undefined : t('settings.notifications')} footer={t('settings.notificationsBody')}>
        {query.isPending ? (
          <View style={styles.permission}>
            <Skeleton height={40} />
            <Skeleton height={40} />
            <Skeleton height={40} />
          </View>
        ) : query.isError ? (
          <ListRow icon="refresh" title={t('settings.prefsError')} value={t('common.retry')} onPress={() => void query.refetch()} />
        ) : (
          CHANNELS.map((channel) => (
            <ListRow
              key={channel.key}
              icon={channel.icon}
              title={t(channel.label)}
              trailing={
                <Switch
                  testID={`notif-${channel.key}`}
                  label={t(channel.label)}
                  value={query.data.notifications[channel.key]}
                  onValueChange={(value) => save.mutate({ ...query.data, notifications: { ...query.data.notifications, [channel.key]: value } })}
                />
              }
            />
          ))
        )}
      </Section>
    </>
  );
}

const styles = StyleSheet.create({ permission: { padding: space[4], gap: space[3] } });
