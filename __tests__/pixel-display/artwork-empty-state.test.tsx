import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PixelCompanion } from '@/app/components/companion/PixelCompanion';
import { TargetPixelCompanion } from '@/app/components/companion/TargetPixelCompanion';

afterEach(cleanup);

describe('empty artwork presentation', () => {
  it('stays neutral without painting a default character or offering a screen that is gone', () => {
    const view = render(<PixelCompanion config={{ outfit: 'sylf' }} />);
    expect(screen.getByLabelText('No artwork')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(view.container.querySelector('canvas')).toBeNull();
  });

  it('shows a neutral state on another person’s display without an owner action', () => {
    render(<TargetPixelCompanion size={48} label="Friend artwork" companion={{ ownerId: 2, config: { outfit: 'sylf' }, creation: null, revision: null, unavailable: false }} />);
    expect(screen.getByLabelText('No artwork')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('distinguishes private or missing artwork from a first-time empty display', () => {
    render(<TargetPixelCompanion size={100} label="Friend artwork" companion={{ ownerId: 2, config: null, creation: null, revision: null, unavailable: true }} />);
    expect(screen.getByLabelText('Artwork unavailable')).toBeTruthy();
    expect(screen.queryByText('No artwork')).toBeNull();
  });

  it('says an owned selection is loading', () => {
    render(<PixelCompanion config={{ outfit: 'user:moon' }} emptyState={{ status: 'Loading artwork…' }} />);
    expect(screen.getByLabelText('Loading artwork…')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
