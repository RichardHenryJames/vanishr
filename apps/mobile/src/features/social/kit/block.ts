import { api } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { tNow } from '@/i18n/useT';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { failToast } from './errors';
import { keys } from './keys';

/** Block in both directions; everything that may show the person is refetched. */
export async function blockUser(user: { id: string; name: string }): Promise<boolean> {
  try {
    await api.users.block(user.id);
    haptics.warning();
    showToast({ message: tNow('social.profile.blockedToast', { name: user.name }), icon: 'ban' });
    void queryClient.invalidateQueries();
    return true;
  } catch (error) {
    failToast(error, () => void blockUser(user));
    return false;
  }
}

export async function unblockUser(user: { id: string; name: string }): Promise<boolean> {
  try {
    await api.users.unblock(user.id);
    haptics.toggle();
    showToast({ message: tNow('social.profile.unblockedToast', { name: user.name }), icon: 'checkmark-circle' });
    void queryClient.invalidateQueries({ queryKey: keys.blocks });
    void queryClient.invalidateQueries({ queryKey: ['profile'] });
    return true;
  } catch (error) {
    failToast(error, () => void unblockUser(user));
    return false;
  }
}
