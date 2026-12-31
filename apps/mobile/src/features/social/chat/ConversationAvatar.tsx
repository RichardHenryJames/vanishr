import { StyleSheet, View } from 'react-native';
import type { Conversation } from '@irl/shared';
import { useShownImage } from '@/api/meta';
import { useTheme } from '@/theme/ThemeProvider';
import { Img } from '@/ui/Img';
import { Avatar } from '@/ui/Avatar';
import { Icon, type IconName } from '@/ui/Icon';

const ICONS: Record<Conversation['kind'], IconName> = { plan: 'people', community: 'planet', event: 'calendar', dm: 'person' };

export function ConversationAvatar({ conversation, size = 52 }: { conversation: Conversation; size?: number }) {
  const { colors } = useTheme();
  const shown = useShownImage();
  const image = shown(conversation.avatar);
  const person = conversation.participants[0];
  if (conversation.kind === 'dm' && person) return <Avatar user={person} size={size} />;
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: size / 3, backgroundColor: conversation.kind === 'plan' ? colors.violetSoft : colors.accentSoft }]}>
      {image ? <Img image={image} size="sm" style={StyleSheet.absoluteFill} /> : <Icon name={ICONS[conversation.kind]} size={size * 0.45} />}
    </View>
  );
}

const styles = StyleSheet.create({ box: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' } });
