import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { HomeBlock } from '@irl/shared';
import { useT } from '@/i18n/useT';
import { Rail } from '@/motion/Rail';
import { SectionHeader } from '@/ui/SectionHeader';
import { HomeSectionView } from '../HomeSections';
import { seeAllAction } from '../nav';
import { PlaceRows, TabbedPlaces } from './PlaceList';
import { EventPhotoCard, PlacePhotoCard } from './Spotlight';

/** Rail cards are 3:4 and leave the next one peeking. */
function useRailCard() {
  const { width } = useWindowDimensions();
  const itemWidth = Math.min(Math.round(width * 0.6), 220);
  return { itemWidth, style: { height: Math.round((itemWidth * 4) / 3) } };
}

/** One composed block: a rail of photo cards, tabbed or plain place lists, or a server section with its own cards. */
export function HomeBlockView({ block, tab, onTab }: { block: HomeBlock; tab: number; onTab: (index: number) => void }) {
  const { t } = useT();
  const { itemWidth, style } = useRailCard();
  if (block.type === 'section') return <HomeSectionView section={block.section} />;
  if (block.type === 'tabs') return <TabbedPlaces tabs={block.tabs} active={tab} onSelect={onTab} />;
  // The server may still send the old "Curated suggestions" name.
  const title = block.id === 'curated-suggestions' ? t('discovery.home.ideasTitle') : block.title;
  const surface = `home:${block.id}`;
  const header = <SectionHeader title={title} onSeeAll={seeAllAction(block.seeAll) ?? undefined} />;
  if (block.type === 'rows') {
    return (
      <View>
        {header}
        <View style={styles.pad}>
          <PlaceRows places={block.places} surface={surface} />
        </View>
      </View>
    );
  }
  return (
    <View>
      {header}
      {block.type === 'ideas' ? (
        <Rail data={block.events} keyFor={(e) => e.id} itemWidth={itemWidth} accessibilityLabel={title} renderItem={(e) => <EventPhotoCard event={e} surface={surface} style={style} />} />
      ) : (
        <Rail data={block.places} keyFor={(p) => p.id} itemWidth={itemWidth} accessibilityLabel={title} renderItem={(p) => <PlacePhotoCard place={p} surface={surface} style={style} />} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ pad: { paddingHorizontal: 16 } });
