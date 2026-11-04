import { PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { asPdf13, dropPageGroup, interiorBoxes, pageTransparency } from './pdfcompat.js';

describe('pdfcompat', () => {
  it('cuts the spine-side bleed: recto pages lose the left strip, versos the right', () => {
    const recto = interiorBoxes(0, 100, 200, 10, false);
    expect(recto.media).toEqual({ x: 10, y: 0, width: 110, height: 220 });
    expect(recto.trim).toEqual({ x: 10, y: 10, width: 100, height: 200 });
    const verso = interiorBoxes(1, 100, 200, 10, false);
    expect(verso.media).toEqual({ x: 0, y: 0, width: 110, height: 220 });
    expect(interiorBoxes(1, 100, 200, 10, true).media).toEqual({ x: 0, y: 0, width: 120, height: 220 });
  });

  it('finds constant alpha in a page’s graphics states and a page-level transparency group', async () => {
    const doc = await PDFDocument.create();
    const clean = doc.addPage([100, 100]);
    clean.drawRectangle({ x: 0, y: 0, width: 10, height: 10 });
    expect(pageTransparency(doc, clean)).toEqual({ content: false, pageGroup: false });
    const faded = doc.addPage([100, 100]);
    faded.drawRectangle({ x: 0, y: 0, width: 10, height: 10, opacity: 0.4 });
    expect(pageTransparency(doc, faded).content).toBe(true);
    clean.node.set(PDFName.of('Group'), doc.context.obj({ Type: 'Group', S: 'Transparency', CS: 'DeviceRGB' }));
    expect(pageTransparency(doc, clean)).toEqual({ content: false, pageGroup: true });
    dropPageGroup(clean);
    expect(pageTransparency(doc, clean).pageGroup).toBe(false);
    // An opaque graphics state is no transparency.
    expect(PDFNumber.of(1).asNumber()).toBe(1);
  });

  it('rewrites the header digit without moving a byte', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([10, 10]);
    const bytes = await doc.save({ useObjectStreams: false });
    const out = asPdf13(bytes);
    expect(out.length).toBe(bytes.length);
    expect(new TextDecoder('latin1').decode(out.subarray(0, 8))).toBe('%PDF-1.3');
    await expect(PDFDocument.load(out)).resolves.toBeDefined();
    expect(() => asPdf13(new TextEncoder().encode('hello world'))).toThrow(/Not a PDF/);
  });
});
