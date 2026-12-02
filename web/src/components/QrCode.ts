import type { Html } from '@effect/ui/html';
import * as Arr from 'effect/Array';
import { encode } from 'uqr';

/** A QR code drawn as one SVG path, one square per dark module. */
export const QrCode = <M>(h: Html.H<M>, text: string) => {
  const qr = encode(text, { border: 2, ecc: 'M' });
  const squares = Arr.flatMap(qr.data, (row, y) => Arr.flatMap(row, (dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])));
  const path = Arr.join(squares, '');

  return h.svg
    .attrs({ viewBox: `0 0 ${qr.size} ${qr.size}`, role: 'img', 'aria-label': `QR code for ${text}` })
    .class('qr')
    .children(
      h.rect.attrs({ width: String(qr.size), height: String(qr.size), fill: '#fff' }),
      h.path.attrs({ d: path, fill: '#000', 'shape-rendering': 'crispEdges' }),
    );
};
