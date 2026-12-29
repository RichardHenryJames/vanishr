import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { radius, space, type EventCard as Event, type ImageRef, type UserSummary } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useLang } from '@/state/prefs';
import { fontFor } from '@/theme/fonts';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Avatar } from '@/ui/Avatar';
import { IconButton } from '@/ui/IconButton';
import { EventCover } from '@/cards/EventCard';
import { FullScreen } from '../kit/FullScreen';
import { ImageField, useImageUpload } from '../kit/ImageField';
import { EventPicker } from '../kit/pickers';
import { eventWhen } from '@/util/dates';

export interface PostDraft {
  body: string;
  image: ImageRef | null;
  event: Event | null;
}

function ComposerBody({ author, cityId, initial, onSubmit }: { author: UserSummary; cityId: string | null; initial: PostDraft | null; onSubmit: (draft: PostDraft) => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const fontLang = useLang();
  const [body, setBody] = useState(initial?.body ?? '');
  const [event, setEvent] = useState<Event | null>(initial?.event ?? null);
  const [picking, setPicking] = useState(false);
  const image = useImageUpload(initial?.image ?? null);
  const hasImage = Boolean(image.preview ?? image.image);
  return (
    <View style={styles.fill}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={styles.author}>
          <Avatar user={author} size={40} />
          <Text variant="bodyStrong">{author.displayName}</Text>
        </View>
        <TextInput
          testID="post-input"
          value={body}
          onChangeText={setBody}
          placeholder={t('social.community.postPlaceholder')}
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel={t('social.community.postPlaceholder')}
          multiline
          autoFocus
          maxLength={2000}
          selectionColor={colors.violet}
          cursorColor={colors.violet}
          style={[styles.input, { color: colors.text, fontFamily: fontFor(fontLang, 500) }]}
        />
        {hasImage ? <ImageField upload={image} aspectRatio={4 / 3} /> : null}
        {event ? (
          <View style={[styles.event, { backgroundColor: colors.surfaceRaised }]}>
            <View style={styles.thumb}>
              <EventCover event={event} size="sm" style={StyleSheet.absoluteFill} />
            </View>
            <View style={styles.fill}>
              <Text variant="bodyStrong" numberOfLines={2}>
                {event.title}
              </Text>
              <Text variant="caption" tone="secondary">
                {eventWhen(event.startsAt, event.timezone, lang)}
              </Text>
            </View>
            <IconButton icon="close" label={t('social.community.removeAttachment')} onPress={() => setEvent(null)} />
          </View>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <View style={styles.attach}>
          {!hasImage ? <Chip testID="post-add-image" label={t('social.community.addImage')} icon="image" onPress={image.choose} /> : null}
          {!event ? <Chip label={t('social.community.attachEvent')} icon="calendar" onPress={() => setPicking(true)} /> : null}
        </View>
        <Button
          testID="post-send"
          label={t('social.community.post')}
          icon="send"
          disabled={!body.trim() || image.busy}
          loading={image.busy}
          onPress={() => onSubmit({ body: body.trim(), image: image.image, event })}
        />
      </View>
      <EventPicker visible={picking} onClose={() => setPicking(false)} onPick={setEvent} cityId={cityId} />
    </View>
  );
}

export function Composer({ visible, onClose, author, cityId, initial, onSubmit }: { visible: boolean; onClose: () => void; author: UserSummary; cityId: string | null; initial: PostDraft | null; onSubmit: (draft: PostDraft) => void }) {
  const { t } = useT();
  return (
    <FullScreen visible={visible} onClose={onClose} title={t('social.community.newPost')} testID="composer">
      <ComposerBody
        author={author}
        cityId={cityId}
        initial={initial}
        onSubmit={(draft) => {
          onClose();
          onSubmit(draft);
        }}
      />
    </FullScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: space[4], gap: space[3] },
  author: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  input: { minHeight: 120, fontSize: 18, textAlignVertical: 'top', padding: 0 },
  event: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[2] },
  thumb: { width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, padding: space[4], gap: space[3] },
  attach: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});
