import styles from './PixelArtworkPlaceholder.module.css';
import { Pencil } from 'lucide-react';

export interface PixelArtworkPlaceholderProps {
  status?: string;
}

/** Empty artwork belongs to the surface, never to the drawing renderer. */
export function PixelArtworkPlaceholder({ status }: PixelArtworkPlaceholderProps) {
  return <div className={styles.root} role={status ? 'status' : 'img'} data-artwork-empty aria-label={status ?? 'No artwork'}>
    <div className={styles.canvas} aria-hidden="true"><span className={styles.corner} /><Pencil /><span className={styles.pixel} /></div>
    <strong>{status ?? 'No artwork'}</strong>
  </div>;
}
