import { useMeta } from '@/api/meta';
import { publicUrl } from '@/util/share';

export { shareUrl } from '@/util/share';

/** The public link for a page: the server's web address wins, then the build's configuration. */
export function usePublicUrl() {
  const base = useMeta().data?.webBaseUrl?.replace(/\/+$/, '');
  return (path: string) => (base ? `${base}${path}` : publicUrl(path));
}
