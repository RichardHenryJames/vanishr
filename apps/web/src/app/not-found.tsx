import { Logo } from '@/components/ui/Logo';
import { NotFoundState } from '@/components/ui/NotFoundState';

/** 404 for addresses that match no route at all: rendered without the app shell. */
export default function RootNotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-2 px-4">
      <Logo size={32} />
      <NotFoundState />
    </main>
  );
}
