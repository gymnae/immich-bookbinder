import type { BookFormat, CeweProduct, CoverGeometry, LuluBinding, LuluPaper, LuluProduct } from '@bookbinder/shared';
import { ceweProduct, mmToIn } from '@bookbinder/shared';

/**
 * Sheet thickness per interior page, inches. ESTIMATE, verified against Lulu /cover-dimensions/ in M5:
 * the trailing "444" of every paper code is Lulu's pages-per-inch figure, so all three share 1/444.
 */
export const PAPER_CALIPER_IN: Record<LuluPaper, number> = {
  '080CW444': 1 / 444, // 80# coated white
  '060UW444': 1 / 444, // 60# uncoated white
  '060UC444': 1 / 444, // 60# uncoated cream
};

/** Bindings whose cover wraps around board (hardcovers); the rest are soft covers. */
const HARDCOVER: ReadonlySet<LuluBinding> = new Set(['CW', 'LW']);

/** ESTIMATE, verified against Lulu /cover-dimensions/ in M5: board and hinge allowance added to a hardcover spine. */
export const HARDCOVER_BOARD_IN = 0.25;
/** ESTIMATE, verified against Lulu /cover-dimensions/ in M5: paper folded around the boards of a hardcover. */
export const HARDCOVER_WRAP_IN = 0.75;

/** Below this the spine is too thin for text; the renderer leaves it blank. */
export const MIN_SPINE_TEXT_IN = 0.25;

/**
 * Real sheet size from Lulu's /cover-dimensions/, in inches (the client converts its `pt` answer).
 * Lulu answers only width and height, so the wrap is derived from the height (`(height - trim) / 2`)
 * and the spine from the width; pass `spineIn` to skip that derivation.
 */
export interface CoverOverride {
  widthIn: number;
  heightIn: number;
  spineIn?: number;
}

/**
 * Size of the one-page cover PDF: back cover, spine and front cover side by side, plus the wrap
 * (hardcover) or bleed (softcover) on every outer edge. Without `override` the spine is an
 * ESTIMATE from the paper caliper and page count; with one (Lulu's /cover-dimensions/ answer, M5)
 * the sheet is exactly what Lulu expects.
 */
export function coverGeometry(format: BookFormat, product: LuluProduct, pageCount: number, override?: CoverOverride): CoverGeometry {
  const cewe = ceweProduct(format);
  if (cewe) return ceweCoverGeometry(format, cewe, pageCount);
  const trimW = format.trimWidthIn;
  if (override) {
    const wrapIn = override.spineIn === undefined ? Math.max(0, (override.heightIn - format.trimHeightIn) / 2) : Math.max(0, (override.widthIn - 2 * trimW - override.spineIn) / 2);
    const spineIn = override.spineIn ?? Math.max(0, override.widthIn - 2 * trimW - 2 * wrapIn);
    return {
      widthIn: round4(override.widthIn),
      heightIn: round4(override.heightIn),
      spineIn: round4(spineIn),
      wrapIn: round4(wrapIn),
      frontLeftIn: round4(wrapIn + trimW + spineIn),
      source: 'lulu',
    };
  }
  const hard = HARDCOVER.has(product.binding);
  const spineIn = round4(Math.max(0, pageCount) * PAPER_CALIPER_IN[product.paper] + (hard ? HARDCOVER_BOARD_IN : 0));
  const wrapIn = hard ? HARDCOVER_WRAP_IN : format.bleedIn;
  return {
    widthIn: round4(2 * wrapIn + 2 * trimW + spineIn),
    heightIn: round4(2 * wrapIn + format.trimHeightIn),
    spineIn,
    wrapIn,
    frontLeftIn: round4(wrapIn + trimW + spineIn),
    source: 'estimate',
  };
}

/** Spine width in mm for an inner page count: the table's entry, or the next listed count's for a gap or a count off the 4-page steps. */
export function ceweSpineMm(product: CeweProduct, pageCount: number): number {
  const table = product.spineMm;
  return (table.find(([pages]) => pages >= pageCount) ?? table[table.length - 1]!)[1];
}

/**
 * CEWE's cover sheet, from the product table: two panels (pages plus the board overhang on a
 * hardcover) either side of the spine, with the bleed / wrap around them. Matches the sheet size of
 * the CEWE generator's InDesign cover templates, e.g. Groß Hardcover, 26 pages: 2 × 210 + 7 = 427 mm
 * by 275 mm, plus 10 mm all round.
 */
export function ceweCoverGeometry(format: BookFormat, product: CeweProduct, pageCount: number): CoverGeometry {
  const panelW = format.trimWidthIn + mmToIn(product.coverExtraMm[0]);
  const panelH = format.trimHeightIn + mmToIn(product.coverExtraMm[1]);
  const spineIn = mmToIn(ceweSpineMm(product, pageCount));
  const wrapX = mmToIn(product.coverBleedMm[0]);
  const wrapY = mmToIn(product.coverBleedMm[1]);
  return {
    widthIn: round4(2 * wrapX + 2 * panelW + spineIn),
    heightIn: round4(2 * wrapY + panelH),
    spineIn: round4(spineIn),
    wrapIn: round4(wrapX),
    ...(wrapY !== wrapX ? { wrapYIn: round4(wrapY) } : {}),
    panelWidthIn: round4(panelW),
    panelHeightIn: round4(panelH),
    frontLeftIn: round4(wrapX + panelW + spineIn),
    source: 'cewe',
  };
}

/** Front / back panel size of a cover sheet: the trim unless the geometry says otherwise. */
export function coverPanel(format: BookFormat, g: CoverGeometry): { w: number; h: number } {
  return { w: g.panelWidthIn ?? format.trimWidthIn, h: g.panelHeightIn ?? format.trimHeightIn };
}

/** Paper above and below the panels. */
export function coverWrapY(g: CoverGeometry): number {
  return g.wrapYIn ?? g.wrapIn;
}

/**
 * Box of a cover slot on the sheet, in inches from the sheet's top-left: back cover on the left,
 * the spine, then the front; template x runs -1..0 (back) and 0..1 (front), bleed slots reach the
 * sheet edge, and the `spine` slot is the spine itself.
 */
export function coverSlotIn(slot: { id: string; x: number; y: number; w: number; h: number }, format: BookFormat, g: CoverGeometry): { x: number; y: number; w: number; h: number } {
  const { w: trimW, h: trimH } = coverPanel(format, g);
  const wrapY = coverWrapY(g);
  const eps = 1e-6;
  const mapX = (u: number): number => {
    if (u <= -1 - eps) return 0;
    if (u >= 1 + eps) return g.widthIn;
    return u <= 0 ? g.wrapIn + (u + 1) * trimW : g.wrapIn + trimW + g.spineIn + u * trimW;
  };
  const mapY = (v: number): number => (v <= -eps ? 0 : v >= 1 + eps ? g.heightIn : wrapY + v * trimH);
  if (slot.id === 'spine') return { x: g.wrapIn + trimW, y: wrapY, w: g.spineIn, h: trimH };
  const x0 = mapX(slot.x);
  const x1 = mapX(slot.x + slot.w);
  const y0 = mapY(slot.y);
  const y1 = mapY(slot.y + slot.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Box of a hand-placed cover frame (M6), in inches from the sheet's top-left. Unlike {@link coverSlotIn}
 * nothing is clamped or stretched: the corner follows the back/front convention (x < 0 back, x >= 0
 * front, the spine inserted between them) and the size is the frame's own, so the editor's inverse
 * (`coverPxToUnits` plus the plain size ratio) round-trips exactly and a box near an edge keeps its size.
 */
export function coverFrameIn(frame: { x: number; y: number; w: number; h: number }, format: BookFormat, g: CoverGeometry): { x: number; y: number; w: number; h: number } {
  const { w: trimW, h: trimH } = coverPanel(format, g);
  const x = frame.x < 0 ? g.wrapIn + (frame.x + 1) * trimW : g.wrapIn + trimW + g.spineIn + frame.x * trimW;
  return { x, y: coverWrapY(g) + frame.y * trimH, w: frame.w * trimW, h: frame.h * trimH };
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}
