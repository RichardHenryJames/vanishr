import { useState, type ReactElement } from 'react';
import { FlatList, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { Entrance } from './Entrance';

export interface RailProps<T> {
  data: T[];
  keyFor: (item: T) => string;
  itemWidth: number;
  renderItem: (item: T, index: number) => ReactElement;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** Horizontal slider: snaps card by card, the next card peeks, the far edge fades and the first cards arrive with a stagger. */
export function Rail<T>({ data, keyFor, itemWidth, renderItem, gap = space[3], style, accessibilityLabel }: RailProps<T>) {
  const { colors } = useTheme();
  const [atEnd, setAtEnd] = useState(false);
  return (
    <View style={style}>
      <FlatList
        horizontal
        data={data}
        keyExtractor={keyFor}
        accessibilityLabel={accessibilityLabel}
        showsHorizontalScrollIndicator={false}
        snapToInterval={itemWidth + gap}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: space[4], gap, paddingVertical: 2 }}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={5}
        scrollEventThrottle={64}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          const end = contentOffset.x + layoutMeasurement.width >= contentSize.width - 8;
          if (end !== atEnd) setAtEnd(end);
        }}
        renderItem={({ item, index }) => (
          <Entrance index={index} from="right" style={{ width: itemWidth }}>
            {renderItem(item, index)}
          </Entrance>
        )}
      />
      {!atEnd && data.length > 1 ? (
        <LinearGradient pointerEvents="none" colors={[`${colors.background}00`, colors.background]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.fade} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ fade: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 24 } });
