import { useT } from '@/i18n/useT';
import { Dialog } from '@/ui/Dialog';
import { pushPromptStore, registerPush } from './push';

export function PushPrompt() {
  const visible = pushPromptStore.use((s) => s.visible);
  const { t } = useT();
  const close = () => pushPromptStore.set({ visible: false });
  return (
    <Dialog
      visible={visible}
      title={t('push.title')}
      body={t('push.body')}
      onClose={close}
      actions={[
        {
          label: t('push.enable'),
          testID: 'push-enable',
          onPress: () => {
            close();
            void registerPush({ ask: true });
          },
        },
        { label: t('push.notNow'), variant: 'ghost', onPress: close },
      ]}
    />
  );
}
