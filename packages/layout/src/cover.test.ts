import { CEWE_PRODUCTS, FORMAT_PRESETS, LuluProduct } from '@bookbinder/shared';
import { describe, expect, it } from 'vitest';
import { ceweCoverGeometry, ceweSpineMm, coverFrameIn, coverGeometry, coverSlotIn } from './cover.js';

const square = FORMAT_PRESETS['lulu-square-8.5']!;

describe('coverGeometry', () => {
  it("takes a casewrap spine from Lulu's table, with a 0.75 in wrap", () => {
    const g = coverGeometry(square, LuluProduct.parse({}), 48);
    expect(g.source).toBe('estimate');
    expect(g.spineIn).toBe(0.25); // 24-84 pages
    expect(g.wrapIn).toBe(0.75);
    expect(g.widthIn).toBeCloseTo(1.5 + 17 + g.spineIn, 4);
    expect(g.heightIn).toBeCloseTo(10, 4);
    expect(g.frontLeftIn).toBeCloseTo(0.75 + 8.5 + g.spineIn, 4);
  });

  it("gives a perfect-bound book Lulu's pages / 444 + 0.06 in spine and only the bleed around the trim", () => {
    const g = coverGeometry(square, LuluProduct.parse({ binding: 'PB', paper: '060UW444' }), 111);
    expect(g.spineIn).toBeCloseTo(0.25 + 0.06, 4);
    expect(g.wrapIn).toBe(0.125);
    expect(g.widthIn).toBeCloseTo(0.25 + 17 + 0.31, 4);
    expect(g.heightIn).toBeCloseTo(8.75, 4);
  });

  it("steps a hardcover spine by Lulu's page-count ranges, a shared end point taking the thinner step", () => {
    const spine = (pages: number) => coverGeometry(square, LuluProduct.parse({}), pages).spineIn;
    expect(spine(24)).toBe(0.25);
    expect(spine(84)).toBe(0.25);
    expect(spine(88)).toBe(0.5);
    expect(spine(140)).toBe(0.5);
    expect(spine(144)).toBe(0.625);
    expect(spine(240)).toBe(0.8125);
    expect(spine(800)).toBe(2.0625);
    expect(spine(804)).toBe(2.125);
    // Linen wrap uses the same table.
    expect(coverGeometry(square, LuluProduct.parse({ binding: 'LW' }), 240).spineIn).toBe(0.8125);
  });

  it('takes Lulu dimensions as given and derives the wrap from them', () => {
    const g = coverGeometry(square, LuluProduct.parse({}), 48, { widthIn: 18.9, heightIn: 10.2, spineIn: 0.4 });
    expect(g.source).toBe('lulu');
    expect(g.widthIn).toBe(18.9);
    expect(g.spineIn).toBe(0.4);
    expect(g.wrapIn).toBeCloseTo((18.9 - 17 - 0.4) / 2, 4);
    expect(g.frontLeftIn).toBeCloseTo(g.wrapIn + 8.5 + 0.4, 4);
  });

  it('derives wrap and spine from a width/height-only Lulu answer', () => {
    // Lulu's /cover-dimensions/ example: 6 x 9 in perfect bound, 210 pages -> 920 x 666 pt.
    const six = { ...square, trimWidthIn: 6, trimHeightIn: 9 };
    const g = coverGeometry(six, LuluProduct.parse({ binding: 'PB', paper: '060UW444' }), 210, { widthIn: 920 / 72, heightIn: 666 / 72 });
    expect(g.source).toBe('lulu');
    expect(g.wrapIn).toBeCloseTo(0.125, 3);
    expect(g.spineIn).toBeCloseTo(12.7778 - 12 - 0.25, 3);
    expect(g.frontLeftIn).toBeCloseTo(0.125 + 6 + g.spineIn, 3);
  });

  it('gives saddle-stitched and coil-bound books no spine', () => {
    expect(coverGeometry(square, LuluProduct.parse({ binding: 'SS' }), 48).spineIn).toBe(0);
    expect(coverGeometry(square, LuluProduct.parse({ binding: 'CO' }), 48).spineIn).toBe(0);
  });

  it('uses the same 1/444 in caliper for every paper on a soft cover', () => {
    const coated = coverGeometry(square, LuluProduct.parse({ binding: 'PB', paper: '080CW444' }), 200);
    const uncoated = coverGeometry(square, LuluProduct.parse({ binding: 'PB', paper: '060UW444' }), 200);
    expect(uncoated.spineIn).toBe(coated.spineIn);
    expect(coated.spineIn).toBeCloseTo(200 / 444 + 0.06, 4);
  });
});

describe('coverFrameIn', () => {
  const g = coverGeometry(square, LuluProduct.parse({}), 48);

  it('maps a hand-placed frame linearly: its own size, the corner by the back/front convention', () => {
    // Straddling the spine from the back cover: the corner is on the back, the width is the frame's own.
    const across = coverFrameIn({ x: -0.3, y: 0.4, w: 0.6, h: 0.2 }, square, g);
    expect(across.x).toBeCloseTo(g.wrapIn + 0.7 * 8.5, 4);
    expect(across.w).toBeCloseTo(0.6 * 8.5, 4);
    expect(across.h).toBeCloseTo(0.2 * 8.5, 4);
    // The clamping slot map would have inserted the spine into the width.
    expect(coverSlotIn({ id: 'title', x: -0.3, y: 0.4, w: 0.6, h: 0.2 }, square, g).w).toBeCloseTo(0.6 * 8.5 + g.spineIn, 4);
    // Above the trim: the box keeps its height instead of being stretched from the sheet edge.
    const high = coverFrameIn({ x: 0.1, y: -0.05, w: 0.3, h: 0.1 }, square, g);
    expect(high.y).toBeCloseTo(g.wrapIn - 0.05 * 8.5, 4);
    expect(high.h).toBeCloseTo(0.1 * 8.5, 4);
    expect(coverSlotIn({ id: 'title', x: 0.1, y: -0.05, w: 0.3, h: 0.1 }, square, g).y).toBe(0);
    // Front cover: x = 0 is the front's left trim edge, past the spine.
    expect(coverFrameIn({ x: 0, y: 0, w: 0.5, h: 0.5 }, square, g).x).toBeCloseTo(g.frontLeftIn, 4);
  });
});

describe('ceweCoverGeometry', () => {
  /**
   * Sheet sizes of the CEWE generator's own InDesign cover templates (tc_init.zip, generator 0.1.25),
   * drawn for the spine width the template file carries: page size in mm, bleed left/right and
   * top/bottom in mm. The geometry must reproduce them from the product table.
   */
  const TEMPLATES: Array<{ product: string; spineMm: number; w: number; h: number; bleed: [number, number] }> = [
    { product: 'ALB15', spineMm: 7.5, w: 427.5, h: 275, bleed: [10, 10] }, // A4_Upright_Hard_Cover
    { product: 'ALB35', spineMm: 7.5, w: 557.5, h: 210, bleed: [10, 10] }, // A4_Across_Hard_Cover
    { product: 'ALB14', spineMm: 3.2, w: 413.2, h: 270, bleed: [10, 10] }, // A4_Upright_Soft_Cover
    { product: 'ALB76', spineMm: 3.2, w: 543.2, h: 205, bleed: [10, 10] }, // A4_Across_Soft_Cover
    { product: 'ALB17', spineMm: 7.5, w: 427.5, h: 210, bleed: [10, 10] }, // Quad_Hard_Cover
    { product: 'ALB16', spineMm: 3.2, w: 413.2, h: 205, bleed: [10, 10] }, // Quad_Soft_Cover
    { product: 'ALB32', spineMm: 7.5, w: 599.5, h: 296, bleed: [10, 10] }, // XL_Hard_Cover
    { product: 'ALB38', spineMm: 7.5, w: 559.5, h: 362, bleed: [10, 10] }, // XXL_Upright_Hard_Cover
    { product: 'ALB42', spineMm: 8.6, w: 786.6, h: 296, bleed: [15, 10] }, // XXL_Across_Hard_Cover
    { product: 'ALB45', spineMm: 7.5, w: 397.5, h: 153, bleed: [15, 10] }, // A5_Across_Hard_Cover
    { product: 'ALB44', spineMm: 3.2, w: 383.2, h: 148, bleed: [10, 10] }, // A5_Across_Soft_Cover
  ];
  const mm = (inches: number): number => inches * 25.4;

  it.each(TEMPLATES)('matches the CEWE template sheet for $product', ({ product, spineMm, w, h, bleed }) => {
    const format = FORMAT_PRESETS[`cewe-${product.toLowerCase()}`]!;
    const p = CEWE_PRODUCTS.find((x) => x.id === product)!;
    const g = ceweCoverGeometry(format, { ...p, spineMm: [[26, spineMm]] }, 26);
    expect(g.source).toBe('cewe');
    expect(mm(g.widthIn)).toBeCloseTo(w + 2 * bleed[0], 2);
    expect(mm(g.heightIn)).toBeCloseTo(h + 2 * bleed[1], 2);
    expect(mm(g.wrapIn)).toBeCloseTo(bleed[0], 2);
    expect(mm(g.wrapYIn ?? g.wrapIn)).toBeCloseTo(bleed[1], 2);
  });

  it('takes the spine from the table for the page count, and the next listed count for a gap', () => {
    const alb15 = CEWE_PRODUCTS.find((x) => x.id === 'ALB15')!;
    expect(ceweSpineMm(alb15, 26)).toBe(7);
    expect(ceweSpineMm(alb15, 42)).toBe(8.3);
    expect(ceweSpineMm(alb15, 202)).toBe(18.7);
    const alb45 = CEWE_PRODUCTS.find((x) => x.id === 'ALB45')!;
    expect(alb45.spineMm.some(([n]) => n === 174)).toBe(false);
    expect(ceweSpineMm(alb45, 174)).toBe(ceweSpineMm(alb45, 178));
  });

  it('routes coverGeometry to the CEWE table and maps slots onto the larger panels', () => {
    const format = FORMAT_PRESETS['cewe-alb15']!; // Groß Hardcover: 205 × 270 mm pages, 210 × 275 mm panels
    const g = coverGeometry(format, LuluProduct.parse({}), 30);
    expect(g.source).toBe('cewe');
    expect(mm(g.panelWidthIn!)).toBeCloseTo(210, 2);
    expect(mm(g.frontLeftIn)).toBeCloseTo(10 + 210 + 7, 2);
    // A box on the front, template units in panel widths and heights (x = 0 is the spine edge).
    const front = coverSlotIn({ id: 'p', x: 0.1, y: 0.2, w: 0.8, h: 0.5 }, format, g);
    expect(mm(front.x)).toBeCloseTo(10 + 210 + 7 + 21, 2);
    expect(mm(front.y)).toBeCloseTo(10 + 55, 2);
    expect(mm(front.w)).toBeCloseTo(168, 2);
    expect(mm(front.h)).toBeCloseTo(137.5, 2);
    const spine = coverSlotIn({ id: 'spine', x: 0, y: 0, w: 0, h: 1 }, format, g);
    expect(mm(spine.x)).toBeCloseTo(220, 2);
    expect(mm(spine.w)).toBeCloseTo(7, 2);
  });
});
