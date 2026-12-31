import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { hasRealPhoto, space } from '@irl/shared';
import { EventCard } from '@/cards/EventCard';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { maxWidths } from '@/ui/layout';
import { closeAllOverlays } from '@/ui/overlay';
import { Sheet } from '@/ui/Sheet';
import { openEvent } from '../nav';
import { PlaceRows } from './PlaceList';
import type { SurprisePick } from './rows';
import { EventPhotoCard, PlacePhotoCard } from './Spotlight';

const SURFACE = 'home:surprise';

function Deck({ deck }: { deck: SurprisePick[] }) {
  const { t } = useT();
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const pick = deck[index];
  if (!pick) return null;
  const photo = hasRealPhoto(pick.kind === 'event' ? pick.event.cover : pick.place.cover);
  const card = { height: Math.round(Math.min((Math.min(width, maxWidths.sheet) - space[4] * 2) * 1.25, height * 0.55)) };
  return (
    <View style={styles.deck}>
      <Animated.View key={pick.id} entering={FadeIn.duration(220)} style={photo ? card : null}>
        {photo && pick.kind === 'event' ? (
          <EventPhotoCard event={pick.event} surface={SURFACE} large still />
        ) : photo && pick.kind === 'place' ? (
          <PlacePhotoCard place={pick.place} surface={SURFACE} large still />
        ) : pick.kind === 'event' ? (
          <EventCard
            event={pick.event}
            variant="compact"
            surface={SURFACE}
            onPress={() => {
              closeAllOverlays();
              openEvent(pick.event, SURFACE);
            }}
          />
        ) : (
          <PlaceRows places={[pick.place]} surface={SURFACE} />
        )}
      </Animated.View>
      {deck.length > 1 ? <Button testID="surprise-another" variant="secondary" icon="shuffle" label={t('discovery.home.surpriseAnother')} onPress={() => setIndex((i) => (i + 1) % deck.length)} /> : null}
    </View>
  );
}

/** One random idea from today's feed at a time, for people who can't decide. No extra requests. */
export function SurpriseSheet({ visible, deck, round, onClose }: { visible: boolean; deck: SurprisePick[]; round: number; onClose: () => void }) {
  const { t } = useT();
  return (
    <Sheet visible={visible} onClose={onClose} title={t('discovery.home.surpriseTitle')}>
      <Deck key={round} deck={deck} />
    </Sheet>
  );
}

const styles = StyleSheet.create({ deck: { gap: space[3] } });
