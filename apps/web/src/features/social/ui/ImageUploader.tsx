'use client';

import type { ImageRef } from '@irl/shared';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Img } from '@/components/motion/Img';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { useT } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { useApiErrorText } from '../lib/errors';
import { ACCEPTED_TYPES, renderCrop } from '../lib/upload';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Pan and zoom a picture inside a fixed frame: drag, wheel, slider, or arrow keys and + / -. The crop that comes out is exactly
 * what the frame shows.
 */
function Cropper({ file, aspect, round, onCancel, onDone }: { file: File; aspect: number; round?: boolean; onCancel: () => void; onDone: (blob: Blob) => void }) {
  const { t } = useT();
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [frameWidth, setFrameWidth] = useState(320);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const sliderId = useId();

  // The object URL lives exactly as long as the element shows it, even when React mounts it twice.
  const attach = useCallback(
    (el: HTMLImageElement | null) => {
      image.current = el;
      if (!el) return;
      const url = URL.createObjectURL(file);
      el.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [file],
  );
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFrameWidth(el.clientWidth || 320));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const frameHeight = frameWidth / aspect;
  const base = natural ? Math.max(frameWidth / natural.w, frameHeight / natural.h) : 1;
  const scale = base * zoom;
  const width = natural ? natural.w * scale : frameWidth;
  const height = natural ? natural.h * scale : frameHeight;
  const limit = (next: { x: number; y: number }) => ({
    x: clamp(next.x, -(width - frameWidth) / 2, (width - frameWidth) / 2),
    y: clamp(next.y, -(height - frameHeight) / 2, (height - frameHeight) / 2),
  });
  const position = limit(offset);

  const onPointerDown = (event: ReactPointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, ox: position.x, oy: position.y };
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    const from = drag.current;
    if (from) setOffset(limit({ x: from.ox + event.clientX - from.x, y: from.oy + event.clientY - from.y }));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = 12;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const move = moves[event.key];
    if (move) setOffset(limit({ x: position.x + move[0], y: position.y + move[1] }));
    else if (event.key === '+' || event.key === '=') setZoom((z) => clamp(z + 0.1, 1, 4));
    else if (event.key === '-') setZoom((z) => clamp(z - 0.1, 1, 4));
    else return;
    event.preventDefault();
  };

  const use = async () => {
    if (!image.current || !natural) return;
    setBusy(true);
    try {
      const x = ((width - frameWidth) / 2 - position.x) / scale;
      const y = ((height - frameHeight) / 2 - position.y) / scale;
      onDone(await renderCrop(image.current, { x, y, width: frameWidth / scale, height: frameHeight / scale }));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onCancel}
      title={t('social.upload.cropTitle')}
      description={t('social.upload.cropHint')}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void use()} loading={busy} disabled={!natural || failed}>
            {t('social.upload.usePhoto')}
          </Button>
        </>
      }
    >
      <div
        ref={frame}
        tabIndex={0}
        role="application"
        aria-label={t('social.upload.cropArea')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onWheel={(e) => setZoom((z) => clamp(z - e.deltaY / 500, 1, 4))}
        onKeyDown={onKeyDown}
        className={cn('relative mx-auto w-full cursor-grab touch-none select-none overflow-hidden bg-sunken active:cursor-grabbing', round ? 'max-w-72 rounded-full' : 'rounded-card')}
        style={{ height: frameHeight }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
        <img
          ref={attach}
          alt=""
          draggable={false}
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={() => setFailed(true)}
          className="pointer-events-none absolute max-w-none"
          style={{ width, height, left: (frameWidth - width) / 2 + position.x, top: (frameHeight - height) / 2 + position.y }}
        />
      </div>
      <div className="mt-4 flex items-center gap-3">
        <label htmlFor={sliderId} className="text-meta font-extrabold">
          {t('social.upload.zoom')}
        </label>
        <input id={sliderId} type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="h-11 flex-1 accent-[var(--irl-accent)]" />
      </div>
      {failed ? (
        <p role="alert" className="mt-2 text-secondary font-bold text-danger">
          {t('social.upload.unreadable')}
        </p>
      ) : null}
    </Dialog>
  );
}

export interface ImageUploaderProps {
  value: ImageRef | null;
  onChange: (image: ImageRef | null) => void;
  /** Width / height of the crop. */
  aspect: number;
  label: string;
  /** Circular preview and crop (avatars, logos). */
  round?: boolean;
  alt?: string;
  className?: string;
  error?: string | null;
}

/** Pick, crop, upload: the finished `ImageRef` goes to `onChange`. */
export function ImageUploader({ value, onChange, aspect, label, round, alt, className, error }: ImageUploaderProps) {
  const { t } = useT();
  const errorText = useApiErrorText();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();

  const pick = (picked: File | undefined) => {
    setProblem(null);
    if (!picked) return;
    if (!ACCEPTED_TYPES.includes(picked.type)) return setProblem(t('social.upload.badType'));
    setFile(picked);
  };

  const upload = async (blob: Blob) => {
    setFile(null);
    setBusy(true);
    try {
      onChange(await browserApi().uploads.image(blob, 'image/jpeg', alt));
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const message = problem ?? error;
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <span id={id} className="text-meta font-extrabold">
        {label}
      </span>
      <div className={cn('flex gap-3', round ? 'items-center' : 'flex-col')}>
        <button
          type="button"
          aria-labelledby={id}
          aria-describedby={`${id}-h`}
          onClick={() => input.current?.click()}
          className={cn('relative shrink-0 overflow-hidden border-2 border-dashed border-line-strong bg-sunken', round ? 'h-28 w-28 rounded-full' : 'w-full rounded-card', value && 'border-solid border-transparent')}
          style={round ? undefined : { aspectRatio: aspect }}
        >
          {value ? (
            <Img image={value} sizes={round ? '112px' : '(min-width: 640px) 600px, 100vw'} ratio={0} credit="none" className="absolute inset-0 h-full w-full" />
          ) : (
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-fg-2">
              <ImagePlus size={24} aria-hidden="true" />
              {!round ? <span className="text-meta font-extrabold">{t('social.upload.choose')}</span> : null}
            </span>
          )}
          {busy ? <span className="skeleton absolute inset-0 opacity-80" /> : null}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" loading={busy} loadingLabel={t('social.upload.uploading')} onClick={() => input.current?.click()}>
            {value ? t('social.upload.replace') : t('social.upload.choose')}
          </Button>
          {value ? (
            <Button variant="ghost" size="sm" onClick={() => onChange(null)} leading={<Trash2 size={16} aria-hidden="true" />}>
              {t('social.upload.remove')}
            </Button>
          ) : null}
        </div>
      </div>
      <p id={`${id}-h`} className="text-caption text-fg-2">
        {t('social.upload.hint')}
      </p>
      <p role="status" className="sr-only">
        {busy ? t('social.upload.uploading') : ''}
      </p>
      {message ? (
        <p role="alert" className="text-caption font-bold text-danger">
          {message}
        </p>
      ) : null}
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_TYPES.join(',')}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {file ? <Cropper file={file} aspect={aspect} round={round} onCancel={() => setFile(null)} onDone={(blob) => void upload(blob)} /> : null}
    </div>
  );
}
