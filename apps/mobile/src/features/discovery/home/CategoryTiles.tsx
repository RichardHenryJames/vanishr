import { useEffect, useRef } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { space, type CategoryChip } from '@irl/shared';
import { useT } from '@/i18n/useT';
import { Entrance } from '@/motion/Entrance';
import { PressableScale } from '@/motion/PressableScale';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { mix, prefersDarkText } from '@/util/color';
import { apiIcon } from '../icons';
import { openExplore } from '../nav';

const TILE = 76;

/**
 * Interests as one row of colourful tiles, so choosing one is a single thumb tap. With `onSelect` they filter in place (with
 * an "All" tile first); without it they open Explore.
 */
export function CategoryTiles({ categories, selected = null, onSelect }: { categories: CategoryChip[]; selected?: string | null; onSelect?: (id: string | null) => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<CategoryChip>>(null);
  const selectable = Boolean(onSelect);
  const tiles = selectable ? [{ id: '', name: t('explore.allCategories'), color: '', icon: '' }, ...categories] : categories;
  const at = selectable ? tiles.findIndex((c) => c.id === (selected ?? '')) : -1;
  // A choice made elsewhere (a shortcut from Home) is brought into view.
  useEffect(() => {
    if (at >= 0) list.current?.scrollToOffset({ offset: Math.max(0, space[3] + at * TILE - (width - TILE) / 2), animated: true });
  }, [at, width]);
  return (
    <FlatList
      ref={list}
      horizontal
      data={tiles}
      extraData={selected}
      keyExtractor={(c) => c.id || 'all'}
      accessibilityLabel={t('discovery.search.browse')}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
      renderItem={({ item: c, index }) => {
        const on = selectable && (selected ?? '') === c.id;
        const box = c.color ? (
          <LinearGradient colors={[mix('#FFFFFF', c.color, 0.28), c.color]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={styles.square}>
            <Icon name={apiIcon(c.icon)} size={28} color={prefersDarkText(c.color) ? colors.textOnAccent : '#FFFFFF'} />
          </LinearGradient>
        ) : (
          <View style={[styles.square, { backgroundColor: colors.inverse }]}>
            <Icon name="apps-outline" size={28} color={colors.inverseText} />
          </View>
        );
        return (
          <Entrance index={index} from="right">
            <PressableScale
              testID={`category-${c.id || 'all'}`}
              haptic="selection"
              onPress={() => (onSelect ? onSelect(on ? null : c.id || null) : openExplore({ category: c.id }))}
              accessibilityLabel={c.name}
              accessibilityState={selectable ? { selected: on } : undefined}
              style={styles.tile}>
              {selectable ? <View style={[styles.ring, { borderColor: on ? colors.text : 'transparent' }]}>{box}</View> : box}
              <View style={styles.name}>
                <Text variant="caption" weight={on ? 800 : 700} align="center" numberOfLines={2} maxFontSizeMultiplier={1.3}>
                  {c.name}
                </Text>
              </View>
            </PressableScale>
          </Entrance>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: space[3] },
  tile: { width: TILE, alignItems: 'center', gap: 6 },
  ring: { borderWidth: 2, borderRadius: 26, padding: 2 },
  square: { width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  name: { alignSelf: 'stretch', paddingHorizontal: 2 },
});
