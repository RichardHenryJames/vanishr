'use client';

import { Link2, MessageCircle, Share, Share2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState, type ReactNode } from 'react';
import { haptic } from '@/components/motion/haptics';
import { IconButton, Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';

const Sheet = dynamic(() => import('@/components/motion/Sheet').then((m) => m.Sheet), { ssr: false });

export type ShareChannel = 'native' | 'copy_link' | 'whatsapp' | 'x';

interface ShareButtonProps {
  url: string;
  title: string;
  text: string;
  /** Accessible name and sheet title. */
  label: string;
  /** Called once per successful share, so the caller can count it. */
  onShared?: (channel: ShareChannel) => void;
  variant?: 'glass' | 'button';
  className?: string;
  children?: ReactNode;
}

function canUseNative(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

/** Phones get the system share sheet straight away; elsewhere a small sheet offers WhatsApp, X and copy. */
export function ShareButton({ url, title, text, label, onShared, variant = 'button', className, children }: ShareButtonProps) {
  const { t } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const absolute = () => new URL(url, window.location.origin).toString();

  const native = async () => {
    try {
      await navigator.share({ title, text, url: absolute() });
      onShared?.('native');
      setOpen(false);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) toast({ tone: 'error', title: t('event.shareFailed') });
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(absolute());
      haptic('success');
      toast({ tone: 'success', title: t('event.linkCopied') });
      onShared?.('copy_link');
      setOpen(false);
    } catch {
      toast({ tone: 'error', title: t('event.shareFailed') });
    }
  };

  const start = () => {
    if (canUseNative() && window.matchMedia?.('(pointer: coarse)').matches) void native();
    else {
      setOpened(true);
      setOpen(true);
    }
  };

  const external = (channel: ShareChannel, href: () => string) => () => {
    window.open(href(), '_blank', 'noopener,noreferrer');
    onShared?.(channel);
    setOpen(false);
  };

  const row = 'press flex min-h-14 w-full items-center gap-3 rounded-control px-3 text-start text-body font-bold hover:bg-sunken';
  return (
    <>
      {variant === 'glass' ? (
        <IconButton variant="glass" label={label} onClick={start} aria-haspopup="dialog" className={className}>
          <Share2 size={20} aria-hidden="true" />
        </IconButton>
      ) : (
        <Button variant="secondary" size="lg" onClick={start} aria-haspopup="dialog" className={className} leading={<Share2 size={18} aria-hidden="true" />}>
          {children ?? t('common.share')}
        </Button>
      )}
      {opened ? (
        <Sheet open={open} onClose={() => setOpen(false)} title={label}>
          <ul className="stagger flex flex-col gap-1 pb-2">
            {canUseNative() ? (
              <li>
                <button type="button" className={row} onClick={() => void native()}>
                  <Share size={20} aria-hidden="true" />
                  {t('discovery.event.shareVia')}
                </button>
              </li>
            ) : null}
            <li>
              <button type="button" className={row} onClick={external('whatsapp', () => `https://wa.me/?text=${encodeURIComponent(`${text} ${absolute()}`)}`)}>
                <MessageCircle size={20} aria-hidden="true" />
                {t('discovery.event.whatsapp')}
              </button>
            </li>
            <li>
              <button type="button" className={row} onClick={external('x', () => `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(absolute())}`)}>
                <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center text-[17px] font-extrabold leading-none">𝕏</span>
                X
              </button>
            </li>
            <li>
              <button type="button" className={cn(row)} onClick={() => void copy()}>
                <Link2 size={20} aria-hidden="true" />
                {t('discovery.event.copyLink')}
              </button>
            </li>
          </ul>
        </Sheet>
      ) : null}
    </>
  );
}
