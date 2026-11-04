import { Book, FORMAT_PRESETS, Preflight, RenderJob } from '@bookbinder/shared';
import { PDFDocument } from 'pdf-lib';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromiumAvailable } from '../render/renderer.js';
import { pageTransparency } from '../render/pdfcompat.js';
import { createTestApp, loginCookie, type TestApp } from '../test/helpers.js';
import { startFakeImmich, type FakeImmich } from '../test/fake-immich.js';

const hasChromium = await chromiumAvailable();
const LayoutResponse = z.object({ book: Book, warnings: z.array(z.string()), photoCount: z.number() });
const PT_PER_MM = 72 / 25.4;

/** CEWE FOTOBUCH Quadratisch Hardcover, Digitaldruck Standard: 205 × 205 mm pages, 26 + 4n pages. */
const FORMAT_ID = 'cewe-alb17';

describe('CEWE book: layout → PDFs CEWE takes', () => {
  let t: TestApp;
  let cookie: string;
  let immich: FakeImmich;
  let bookId: string;

  beforeAll(async () => {
    immich = await startFakeImmich({ photos: 26, originalLongEdge: 1200 });
    t = await createTestApp({}, { render: { batchSize: 8, webFonts: false } });
    cookie = await loginCookie(t.app);
    await t.app.inject({ method: 'PUT', url: '/api/settings/immich', headers: { cookie }, payload: { url: immich.url, apiKey: 'test-api-key-1234' } });
    const created = await t.app.inject({
      method: 'POST',
      url: '/api/books',
      headers: { cookie },
      payload: { title: 'Sommer', formatId: FORMAT_ID, themeId: 'warm-editorial', rules: { sources: [{ kind: 'album', albumIds: ['album-trip'] }], targetPages: 24 } },
    });
    expect(created.statusCode, created.body).toBe(201);
    bookId = Book.parse(created.json()).id;
  });
  afterAll(async () => {
    await t.cleanup();
    await immich.close();
  });

  const render = async (kind: 'print' | 'cover'): Promise<{ job: RenderJob; bytes: Buffer }> => {
    const queued = await t.app.inject({ method: 'POST', url: `/api/books/${bookId}/renders`, headers: { cookie }, payload: { kind } });
    expect(queued.statusCode, queued.body).toBe(202);
    await t.app.renders.idle();
    const job = RenderJob.parse((await t.app.inject({ method: 'GET', url: `/api/books/${bookId}/renders/${RenderJob.parse(queued.json()).id}`, headers: { cookie } })).json());
    expect(job.status, job.error).toBe('done');
    const pdf = await t.app.inject({ method: 'GET', url: job.downloadUrl!, headers: { cookie } });
    expect(pdf.statusCode).toBe(200);
    return { job, bytes: pdf.rawPayload };
  };

  const expectPdf13 = async (bytes: Buffer): Promise<PDFDocument> => {
    const text = bytes.toString('latin1');
    expect(text.startsWith('%PDF-1.3')).toBe(true);
    // Classic cross-reference table, no object or xref streams (PDF 1.5).
    expect(text).not.toContain('/ObjStm');
    expect(text).not.toContain('/XRef');
    expect(text).toMatch(/\nxref\r?\n/);
    const doc = await PDFDocument.load(bytes);
    for (const page of doc.getPages()) expect(pageTransparency(doc, page)).toEqual({ content: false, pageGroup: false });
    return doc;
  };

  it('pads the layout to a CEWE page count (26, 30, 34, …) and gives the book a cover', async () => {
    const laid = await t.app.inject({ method: 'POST', url: `/api/books/${bookId}/layout`, headers: { cookie }, payload: {} });
    expect(laid.statusCode, laid.body).toBe(200);
    const { book } = LayoutResponse.parse(laid.json());
    expect(book.pages.length).toBeGreaterThanOrEqual(26);
    expect((book.pages.length - 26) % 4).toBe(0);
    expect(book.cover).toBeDefined();
  });

  it.skipIf(!hasChromium)('renders inner pages as PDF 1.3 with bleed on the outer edges only and a TrimBox', async () => {
    const book = Book.parse((await t.app.inject({ method: 'GET', url: `/api/books/${bookId}`, headers: { cookie } })).json());
    const { bytes } = await render('print');
    const doc = await expectPdf13(bytes);
    expect(doc.getPageCount()).toBe(book.pages.length);
    const bleed = 3 * PT_PER_MM;
    const trim = 205 * PT_PER_MM;
    doc.getPages().forEach((page, i) => {
      const media = page.getMediaBox();
      const t = page.getTrimBox();
      // 208 × 211 mm: trim plus one bleed across (outer edge), two down.
      expect(media.width).toBeCloseTo(trim + bleed, 1);
      expect(media.height).toBeCloseTo(trim + 2 * bleed, 1);
      expect(t.width).toBeCloseTo(trim, 1);
      expect(t.height).toBeCloseTo(trim, 1);
      // Page 1 is a recto: the spine is on its left, so the trim starts at the media's left edge.
      const recto = i % 2 === 0;
      expect(t.x - media.x).toBeCloseTo(recto ? 0 : bleed, 1);
      expect(page.getBleedBox()).toEqual(media);
    });
  }, 180_000);

  it.skipIf(!hasChromium)('renders the cover sheet at CEWE size from the spine table, flattened to PDF 1.3', async () => {
    const book = Book.parse((await t.app.inject({ method: 'GET', url: `/api/books/${bookId}`, headers: { cookie } })).json());
    const { job, bytes } = await render('cover');
    expect(job.warnings.some((w) => w.includes('Spine width estimated'))).toBe(false);
    const g = job.data?.cover?.geometry;
    expect(g?.source).toBe('cewe');
    const doc = await expectPdf13(bytes);
    expect(doc.getPageCount()).toBe(1);
    const page = doc.getPage(0);
    // Quadratisch Hardcover, 26–38 pages: 7 mm spine; panels 210 × 210 mm; 10 mm all round.
    const spineMm = book.pages.length <= 38 ? 7 : undefined;
    if (spineMm) {
      expect(page.getWidth()).toBeCloseTo((2 * 10 + 2 * 210 + spineMm) * PT_PER_MM, 0);
    }
    expect(page.getHeight()).toBeCloseTo((2 * 10 + 210) * PT_PER_MM, 0);
    const trim = page.getTrimBox();
    expect(trim.x).toBeCloseTo(10 * PT_PER_MM, 1);
    expect(trim.y).toBeCloseTo(10 * PT_PER_MM, 1);
    expect(trim.height).toBeCloseTo(210 * PT_PER_MM, 1);

    const p = Preflight.parse((await t.app.inject({ method: 'GET', url: `/api/books/${bookId}/preflight`, headers: { cookie } })).json());
    expect(p.items.filter((i) => i.code === 'cover-missing' || i.code === 'cover-stale' || i.code === 'page-count')).toEqual([]);
  }, 180_000);

  it('lists every CEWE product as a metric format with CEWE page rules', () => {
    const f = FORMAT_PRESETS[FORMAT_ID]!;
    expect(f).toMatchObject({ vendor: 'cewe', ceweProductId: 'ALB17', minPages: 26, pageMultiple: 4, maxPages: 202, bleedInside: false, pdfVersion: '1.3' });
    expect(f.trimWidthIn * 25.4).toBeCloseTo(205, 6);
    expect(Object.values(FORMAT_PRESETS).filter((x) => x.vendor === 'cewe')).toHaveLength(46);
  });
});
