import { useEffect, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';

/** True when the device has no usable connection. Starts optimistic so the banner never flashes at launch. */
export function useOffline(): boolean {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      setOffline(state.isConnected === false || state.isInternetReachable === false);
    });
    return unsubscribe;
  }, []);
  return offline;
}
