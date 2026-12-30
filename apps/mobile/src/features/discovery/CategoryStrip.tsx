import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { radius, space, type CategoryChip } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { Entrance } from '@/motion/Entrance';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { apiIcon } from './icons';

export const TILE_WIDTH = 84;

export function CategoryTile({ category, selected = false, onPress, fill = false }: { category: CategoryChip; selected?: boolean; onPress: () => void; fill?: boolean }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      testID={`category-${category.id}`}
      haptic="selection"
      onPress={onPress}
      accessibilityLabel={category.name}
      accessibilityState={{ selected }}
      style={[styles.tile, fill && styles.fill, { backgroundColor: selected ? colors.accentSoft : colors.surfaceRaised, borderColor: selected ? colors.accent : 'transparent' }]}>
      <View style={[styles.circle, { backgroundColor: category.color }]}>
        <Icon name={apiIcon(category.icon)} size={22} color="#FFFFFF" />
      </View>
      <Text variant="caption" weight={700} align="center" numberOfLines={2} maxFontSizeMultiplier={1.3}>
        {category.name}
      </Text>
    </PressableScale>
  );
}

/** A horizontal strip of category tiles, in one row or two. On wide screens the two-row strip is a grid that fills the width. */
export function CategoryStrip({ categories, selected, onPress, rows = 1 }: { categories: CategoryChip[]; selected?: string | null; onPress: (id: string) => void; rows?: 1 | 2 }) {
  const { width } = useWindowDimensions();
  if (rows === 2 && width >= 600) {
    const perRow = Math.ceil(categories.length / 2);
    return (
      <View style={styles.grid}>
        {[categories.slice(0, perRow), categories.slice(perRow)].map((row, i) => (
          <View key={i} style={styles.gridRow}>
            {row.map((c) => (
              <CategoryTile key={c.id} fill category={c} selected={selected === c.id} onPress={() => onPress(c.id)} />
            ))}
            {Array.from({ length: perRow - row.length }, (_, j) => (
              <View key={j} style={styles.fill} />
            ))}
          </View>
        ))}
      </View>
    );
  }
  const columns: CategoryChip[][] = [];
  for (let i = 0; i < categories.length; i += rows) columns.push(categories.slice(i, i + rows));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip} snapToInterval={TILE_WIDTH + space[2]} decelerationRate="fast">
      {columns.map((column, i) => (
        <Entrance key={column[0]!.id} index={i} from="right" style={styles.column}>
          {column.map((c) => (
            <CategoryTile key={c.id} category={c} selected={selected === c.id} onPress={() => onPress(c.id)} />
          ))}
        </Entrance>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: space[4], gap: space[2] },
  column: { gap: space[2] },
  grid: { paddingHorizontal: space[4], gap: space[2] },
  gridRow: { flexDirection: 'row', gap: space[2] },
  fill: { flex: 1, width: undefined },
  tile: { width: TILE_WIDTH, minHeight: 100, borderRadius: radius.card, borderWidth: 2, alignItems: 'center', justifyContent: 'center', gap: space[2], padding: space[1] },
  circle: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
