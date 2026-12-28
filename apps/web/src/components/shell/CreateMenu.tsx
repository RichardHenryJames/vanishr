'use client';

import dynamic from 'next/dynamic';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

const loadSheet = () => import('./CreateSheet');
const CreateSheet = dynamic(loadSheet, { ssr: false });

interface CreateMenuValue {
  open: boolean;
  toggle: () => void;
  /** Starts downloading the sheet on hover, focus or touch so it opens instantly on tap. */
  preload: () => void;
}

const CreateMenuContext = createContext<CreateMenuValue | null>(null);

export function CreateMenuProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);

  const toggle = useCallback(() => {
    setEverOpened(true);
    setOpen((v) => !v);
  }, []);
  const preload = useCallback(() => void loadSheet(), []);
  const value = useMemo(() => ({ open, toggle, preload }), [open, toggle, preload]);

  return (
    <CreateMenuContext.Provider value={value}>
      {children}
      {everOpened ? <CreateSheet open={open} onClose={() => setOpen(false)} /> : null}
    </CreateMenuContext.Provider>
  );
}

export function useCreateMenu(): CreateMenuValue {
  const value = useContext(CreateMenuContext);
  if (!value) throw new Error('useCreateMenu must be used inside CreateMenuProvider');
  return value;
}
