import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRef, PDFStream, type PDFDocument, type PDFObject, type PDFPage } from 'pdf-lib';

/**
 * Print-shop fixes applied to the merged Chromium PDF: page boxes, the spine-side bleed CEWE does not
 * want, and PDF 1.3 (no transparency, no object streams). Pure pdf-lib; the renderer decides when.
 */

/** Keys never followed while looking for transparency: back up the page tree, or into glyph programs and link targets. */
const SKIP_KEYS = new Set(['Parent', 'Font', 'Annots', 'P', 'Dest', 'StructParents']);

export interface PageTransparency {
  /** Soft masks, constant alpha below 1, blend modes or transparency groups inside the page's resources. */
  content: boolean;
  /** The page dictionary itself declares a transparency group (Chromium adds one to some pages). */
  pageGroup: boolean;
}

function isTransparencyGroup(group: PDFObject | undefined, lookup: (o: PDFObject) => PDFObject | undefined): boolean {
  const g = group ? lookup(group) : undefined;
  return g instanceof PDFDict && g.get(PDFName.of('S')) === PDFName.of('Transparency');
}

/** What in a page needs PDF 1.4 transparency. */
export function pageTransparency(doc: PDFDocument, page: PDFPage): PageTransparency {
  const lookup = (o: PDFObject): PDFObject | undefined => (o instanceof PDFRef ? doc.context.lookup(o) : o);
  const seen = new Set<PDFObject>();
  const visit = (raw: PDFObject | undefined): boolean => {
    if (!raw) return false;
    const o = lookup(raw);
    if (!o || seen.has(o)) return false;
    seen.add(o);
    const dict = o instanceof PDFStream ? o.dict : o instanceof PDFDict ? o : undefined;
    if (dict) {
      const smask = dict.get(PDFName.of('SMask'));
      if (smask && lookup(smask) !== PDFName.of('None')) return true;
      for (const key of ['CA', 'ca']) {
        const alpha = dict.get(PDFName.of(key));
        const v = alpha ? lookup(alpha) : undefined;
        if (v instanceof PDFNumber && v.asNumber() < 1) return true;
      }
      const bm = dict.get(PDFName.of('BM'));
      if (bm && lookup(bm) !== PDFName.of('Normal') && lookup(bm) !== PDFName.of('Compatible')) return true;
      if (isTransparencyGroup(dict.get(PDFName.of('Group')), lookup)) return true;
      for (const [key, value] of dict.entries()) {
        if (SKIP_KEYS.has(key.decodeText())) continue;
        if (visit(value)) return true;
      }
      return false;
    }
    if (o instanceof PDFArray) {
      for (let i = 0; i < o.size(); i++) if (visit(o.get(i))) return true;
    }
    return false;
  };
  return {
    content: visit(page.node.get(PDFName.of('Resources'))),
    pageGroup: isTransparencyGroup(page.node.get(PDFName.of('Group')), lookup),
  };
}

/** Drops the page-level transparency group: harmless when nothing on the page is transparent, and not allowed in PDF 1.3. */
export function dropPageGroup(page: PDFPage): void {
  page.node.delete(PDFName.of('Group'));
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Sets the page's boxes in points: MediaBox, CropBox and BleedBox to `media` (which may be smaller
 * than the drawn sheet: content outside it is clipped), TrimBox to `trim`.
 */
export function setPageBoxes(page: PDFPage, media: Box, trim: Box): void {
  page.setMediaBox(media.x, media.y, media.width, media.height);
  page.setCropBox(media.x, media.y, media.width, media.height);
  page.setBleedBox(media.x, media.y, media.width, media.height);
  page.setTrimBox(trim.x, trim.y, trim.width, trim.height);
}

/**
 * Boxes of an interior page drawn at trim + bleed on all four sides. With `bleedInside` false the
 * bleed on the spine side is cut off: recto pages (even 0-based index, page 1 is a recto) lose their
 * left strip, versos their right one, so every page is trim + one bleed wide and trim + two tall.
 */
export function interiorBoxes(pageIndex: number, trimWPt: number, trimHPt: number, bleedPt: number, bleedInside: boolean): { media: Box; trim: Box } {
  const trim = { x: bleedPt, y: bleedPt, width: trimWPt, height: trimHPt };
  if (bleedInside) return { media: { x: 0, y: 0, width: trimWPt + 2 * bleedPt, height: trimHPt + 2 * bleedPt }, trim };
  const recto = pageIndex % 2 === 0;
  return { media: { x: recto ? bleedPt : 0, y: 0, width: trimWPt + bleedPt, height: trimHPt + 2 * bleedPt }, trim };
}

/**
 * Writes the PDF 1.3 header into saved bytes. pdf-lib always writes `%PDF-1.7`; the version digit
 * has the same length, so every cross-reference offset stays valid. Save without object streams
 * (they are PDF 1.5) before calling this.
 */
export function asPdf13(bytes: Uint8Array): Uint8Array {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 8));
  if (!/^%PDF-1\.\d$/.test(head)) throw new Error(`Not a PDF header: ${JSON.stringify(head)}`);
  const out = new Uint8Array(bytes);
  out[7] = '3'.charCodeAt(0);
  return out;
}
