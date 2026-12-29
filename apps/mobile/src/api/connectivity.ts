import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager } from '@tanstack/react-query';

let connected = false;

/** Lets React Query pause while offline and refresh stale data on reconnect and on return to the foreground. */
export function connectQueryClient() {
  if (connected) return;
  connected = true;
  onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((state) => setOnline(state.isConnected !== false)));
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}
