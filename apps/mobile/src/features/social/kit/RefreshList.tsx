import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, StyleSheet, type FlatList } from 'react-native';
import Animated from 'react-native-reanimated';
import { space } from '@irl/shared';
import { useT } from '@/i18n/useT';
import { PullToRefresh } from '@/motion/PullToRefresh';

type ListProps<T> = Omit<ComponentProps<typeof Animated.FlatList<T>>, 'onScroll' | 'refreshing' | 'onRefresh'>;

/** A virtualised list with the brand-ring pull to refresh. The ring only spins for a pull, never for background polling. */
export function RefreshList<T>({ onRefresh, loadingMore, ListFooterComponent, contentContainerStyle, listRef, ...props }: ListProps<T> & { onRefresh: () => Promise<unknown>; loadingMore?: boolean; listRef?: React.Ref<FlatList<T>> }) {
  const { t } = useT();
  const [pulling, setPulling] = useState(false);
  return (
    <PullToRefresh
      refreshing={pulling}
      label={t('social.common.refresh')}
      onRefresh={() => {
        setPulling(true);
        void onRefresh().finally(() => setPulling(false));
      }}>
      {(onScroll) => (
        <Animated.FlatList<T>
          {...props}
          ref={listRef as never}
          onScroll={onScroll}
          scrollEventThrottle={16}
          overScrollMode="never"
          keyboardShouldPersistTaps="handled"
          onEndReachedThreshold={props.onEndReachedThreshold ?? 0.6}
          contentContainerStyle={[styles.content, contentContainerStyle]}
          ListFooterComponent={loadingMore ? <ActivityIndicator style={styles.more} accessibilityLabel={t('social.common.loadingMore')} /> : ListFooterComponent}
        />
      )}
    </PullToRefresh>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingBottom: space[9] },
  more: { paddingVertical: space[4] },
});
