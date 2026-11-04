import type { BookFormat, SlotSpec } from '@bookbinder/shared';
import { PX_PER_IN } from '@bookbinder/shared';

export { TEMPLATES, getTemplate, pageTemplatesForCount } from './templates.js';
export * from './paginate.js';
export * from './crop.js';
export * from './cover.js';
export * from './preflight.js';
export * from './design.js';
export * from './snap.js';
export * from './qr.js';
export * from './map.js';

export interface PxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Converts a slot (fractions of one page's trim) to pixels on a rendered page whose origin is
 * the top-left of the BLEED box. `ppi` defaults to 96 for screen; use 300 for print.
 * For spreads/covers pass `pageOffset` (0 for the left/back page, 1 for the right/front page)
 * and the renderer places each page's canvas separately.
 */
export function slotToPx(slot: SlotSpec, format: BookFormat, ppi = PX_PER_IN, pageOffset = 0): PxRect {
  const trimW = format.trimWidthIn * ppi;
  const trimH = format.trimHeightIn * ppi;
  const bleed = format.bleedIn * ppi;
  return {
    x: Math.round((slot.x - pageOffset) * trimW + bleed),
    y: Math.round(slot.y * trimH + bleed),
    w: Math.round(slot.w * trimW),
    h: Math.round(slot.h * trimH),
  };
}

/** Pixel dimensions of one page including bleed at the given ppi. */
export function pagePx(format: BookFormat, ppi = PX_PER_IN): { w: number; h: number } {
  return {
    w: Math.round((format.trimWidthIn + 2 * format.bleedIn) * ppi),
    h: Math.round((format.trimHeightIn + 2 * format.bleedIn) * ppi),
  };
}

/** Rounds a page count up to the format's rules: minPages, then steps of pageMultiple, at most maxPages. */
export function normalizePageCount(requested: number, format: BookFormat): number {
  const m = format.pageMultiple;
  const n = format.minPages + Math.max(0, Math.ceil((requested - format.minPages) / m)) * m;
  return Math.min(n, format.maxPages);
}

/** Whether a page count is one the format prints. */
export function validPageCount(n: number, format: BookFormat): boolean {
  return n >= format.minPages && n <= format.maxPages && (n - format.minPages) % format.pageMultiple === 0;
}

/** "a multiple of 2" or "26, 30, 34, …": the step rule in words. */
export function pageStepRule(format: BookFormat): string {
  const m = format.pageMultiple;
  if (format.minPages % m === 0) return `a multiple of ${m}`;
  return `one of ${format.minPages}, ${format.minPages + m}, ${format.minPages + 2 * m}, …`;
}
