import { act, fireEvent, screen } from '@testing-library/react';
import { Check, Footprints } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OtpInput } from '@/components/ui/Form';
import { createFixtures, dataImageUrl } from '@/fixtures';
import { mockMotionPreference, renderApp } from '@/test-utils';
import { BurstButton } from './BurstButton';
import { HeroCarousel } from './HeroCarousel';
import { Img } from './Img';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }), usePathname: () => '/' }));

const image = createFixtures({ imageUrl: dataImageUrl }).events[0]!.cover!;

afterEach(() => vi.useRealTimers());

describe('Img', () => {
  it('offers three sizes in a fixed box and swaps to the fallback when loading fails', () => {
    const { container } = renderApp(<Img image={image} sizes="100px" ratio={4 / 3} fallback={<span>art</span>} />);
    const img = container.querySelector('img')!;
    expect(img.getAttribute('srcset')).toMatch(/480w.*960w.*1600w/);
    expect((container.firstChild as HTMLElement).style.aspectRatio).toBeTruthy();
    fireEvent.error(img);
    expect(screen.getByText('art')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('HeroCarousel autoplay', () => {
  const carousel = () => <HeroCarousel items={['a', 'b', 'c']} label="Featured" getKey={(k) => k} renderMedia={(k) => <span>{k}</span>} renderContent={(k) => <h2>{k}</h2>} />;

  function setup(reduced: boolean) {
    mockMotionPreference(reduced);
    vi.useFakeTimers();
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    renderApp(carousel());
    scrollTo.mockClear();
    return scrollTo;
  }

  it('advances every six seconds until the visitor interacts', () => {
    const scrollTo = setup(false);
    act(() => void vi.advanceTimersByTime(6000));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    fireEvent.wheel(screen.getByRole('region', { name: 'Featured' }).firstChild!);
    scrollTo.mockClear();
    act(() => void vi.advanceTimersByTime(18_000));
    expect(scrollTo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /play/i })).toBeInTheDocument();
  });

  it('starts paused under reduced motion', () => {
    const scrollTo = setup(true);
    act(() => void vi.advanceTimersByTime(18_000));
    expect(scrollTo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /play/i })).toBeInTheDocument();
  });
});

describe('BurstButton', () => {
  it('shows the idle icon until pressed, so a check mark only means done', () => {
    const button = (pressed: boolean) => <BurstButton pressed={pressed} onPressedChange={() => {}} label="Going" icon={Check} idleIcon={Footprints} />;
    const { rerender } = renderApp(button(false));
    expect(screen.getByRole('button').querySelector('.lucide-footprints')).not.toBeNull();
    rerender(button(true));
    expect(screen.getByRole('button').querySelector('.lucide-check')).not.toBeNull();
  });
});

describe('OtpInput', () => {
  it('accepts a pasted code, digits only, and reports completion', () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    renderApp(<OtpInput value="" onChange={onChange} onComplete={onComplete} label="Code" />);
    fireEvent.paste(screen.getByLabelText('Code 1/6'), { clipboardData: { getData: () => '12 34-56' } });
    expect(onChange).toHaveBeenCalledWith('123456');
    expect(onComplete).toHaveBeenCalledWith('123456');
  });
});
