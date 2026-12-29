import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { defaultPieces } from 'react-chessboard';
import type { PieceColor, PieceTemplate, PieceType } from './boardImageRecognition';

/**
 * Silhouette templates for board-image recognition, rendered at runtime
 * from the same piece set the app board displays (react-chessboard's
 * default pieces). Rendering them instead of shipping image assets keeps
 * the templates in sync with the board and adds no bundle weight.
 */

const TEMPLATE_SIZE = 96;
const TYPES: PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];
const COLORS: PieceColor[] = ['w', 'b'];

let cached: Promise<PieceTemplate[]> | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not render piece template.'));
    img.src = src;
  });
}

async function renderTemplates(): Promise<PieceTemplate[]> {
  const keys = COLORS.flatMap((color) =>
    TYPES.map((type) => ({ color, type, key: `${color}${type.toUpperCase()}` }))
  );

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.style.width = `${TEMPLATE_SIZE}px`;
  document.body.appendChild(container);

  try {
    const root = createRoot(container);
    flushSync(() => {
      root.render(
        createElement(
          'div',
          null,
          keys.map(({ key }) =>
            createElement(
              'div',
              {
                key,
                style: { width: TEMPLATE_SIZE, height: TEMPLATE_SIZE },
              },
              createElement(defaultPieces[key])
            )
          )
        )
      );
    });

    const svgs = Array.from(container.querySelectorAll('svg'));
    if (svgs.length !== keys.length) {
      throw new Error('Piece templates did not render.');
    }

    const serializer = new XMLSerializer();
    const canvas = document.createElement('canvas');
    canvas.width = TEMPLATE_SIZE;
    canvas.height = TEMPLATE_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas is not available.');

    const templates: PieceTemplate[] = [];
    for (let i = 0; i < keys.length; i++) {
      const svg = svgs[i];
      svg.setAttribute('width', String(TEMPLATE_SIZE));
      svg.setAttribute('height', String(TEMPLATE_SIZE));
      const markup = serializer.serializeToString(svg);
      const img = await loadImage(
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
      );
      ctx.clearRect(0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE);
      ctx.drawImage(img, 0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE);
      const { data } = ctx.getImageData(0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE);
      const mask = new Uint8Array(TEMPLATE_SIZE * TEMPLATE_SIZE);
      for (let p = 0; p < mask.length; p++) {
        // Alpha is the silhouette: both white and black pieces are opaque
        // shapes on a transparent background.
        mask[p] = data[p * 4 + 3] > 110 ? 1 : 0;
      }
      templates.push({
        color: keys[i].color,
        type: keys[i].type,
        mask,
        maskSize: TEMPLATE_SIZE,
      });
    }
    root.unmount();
    return templates;
  } finally {
    container.remove();
  }
}

export function getPieceTemplates(): Promise<PieceTemplate[]> {
  if (!cached) {
    cached = renderTemplates().catch((err) => {
      cached = null;
      throw err;
    });
  }
  return cached;
}
