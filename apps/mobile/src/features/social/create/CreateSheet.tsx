import { Sheet } from '@/ui/Sheet';
import { useT } from '@/i18n/useT';

export interface CreateSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** Quick actions behind the Create tab. The social screens fill it in; the tab bar only relies on these props. */
export function CreateSheet({ visible, onClose }: CreateSheetProps) {
  const { t } = useT();
  return <Sheet visible={visible} onClose={onClose} title={t('create.sheetTitle')}>{null}</Sheet>;
}
