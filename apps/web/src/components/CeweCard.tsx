import { CEWE_FAMILIES, CEWE_UPLOAD_URL, FORMAT_PRESETS, ceweProduct, type Book, type RenderJob } from '@bookbinder/shared';
import { ceweSpineMm } from '@bookbinder/layout';
import { Chip, Note } from './ui.tsx';
import { Icon } from './Icon.tsx';
import { useRenders } from '../lib/queries.ts';
import { formatDateTime } from '../lib/format.ts';

/** Newest finished render of a kind that still matches the book (rendered after its last change). */
function current(renders: readonly RenderJob[] | undefined, kind: RenderJob['kind'], book: Book): RenderJob | undefined {
  const done = (renders ?? []).filter((r) => r.kind === kind && r.status === 'done' && r.downloadUrl).sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''));
  const newest = done[0];
  if (!newest) return undefined;
  const fresh = (newest.finishedAt ?? '') >= book.updatedAt;
  const sized = kind !== 'cover' || newest.data?.cover?.pageCount === undefined || newest.data.cover.pageCount === book.pages.length;
  return fresh && sized ? newest : undefined;
}

/**
 * CEWE takes a book as two PDFs (inner pages + cover) on its upload page, then checks them and
 * asks for payment there. This card says which product to choose and hands over the two files.
 */
export function CeweCard({ book, disabled }: { book: Book; disabled?: boolean | undefined }) {
  const renders = useRenders(book.id);
  const format = FORMAT_PRESETS[book.formatId];
  const product = format ? ceweProduct(format) : undefined;
  if (!format || !product) return null;
  const family = CEWE_FAMILIES[product.family];
  const pages = book.pages.length;
  const print = current(renders.data, 'print', book);
  const cover = current(renders.data, 'cover', book);
  const ready = Boolean(print && cover);
  const spine = pages > 0 ? ceweSpineMm(product, pages) : undefined;

  return (
    <section className="card card--pad stack">
      <div className="row row--between">
        <h2 className="h2">Order from CEWE</h2>
        {pages > 0 ? <Chip tone={ready ? 'green' : 'amber'}>{ready ? 'PDFs ready' : 'Render the PDFs'}</Chip> : null}
      </div>
      <dl className="kv small">
        <dt>Product</dt>
        <dd>
          CEWE FOTOBUCH {family.name} {product.binding === 'hardcover' ? 'Hardcover' : 'Softcover'} <span className="muted">({product.paper}, {product.id})</span>
        </dd>
        {pages > 0 ? (
          <>
            <dt>Pages</dt>
            <dd>
              {pages} inner pages{spine !== undefined ? <span className="muted"> · {String(spine).replace('.', ',')} mm spine</span> : null}
            </dd>
          </>
        ) : null}
      </dl>
      {disabled ? (
        <div className="muted small">Lay out the book first; CEWE prints 26 to {product.maxPages} pages in steps of 4.</div>
      ) : (
        <ol className="small stack" style={{ gap: 6, paddingLeft: 18, margin: 0 }}>
          <li>
            Render the <strong>print</strong> PDF (inner pages) and the <strong>cover</strong> PDF above, after the last change to the book.
          </li>
          <li>
            Download both:{' '}
            {print ? (
              <a href={print.downloadUrl} target="_blank" rel="noreferrer">
                inner pages <span className="muted">({formatDateTime(print.finishedAt ?? print.createdAt)})</span>
              </a>
            ) : (
              <span className="muted">inner pages not rendered yet</span>
            )}
            {' · '}
            {cover ? (
              <a href={cover.downloadUrl} target="_blank" rel="noreferrer">
                cover <span className="muted">({formatDateTime(cover.finishedAt ?? cover.createdAt)})</span>
              </a>
            ) : (
              <span className="muted">cover not rendered yet</span>
            )}
          </li>
          <li>
            Open{' '}
            <a href={CEWE_UPLOAD_URL} target="_blank" rel="noreferrer">
              CEWE&apos;s PDF upload <Icon name="external" size={12} />
            </a>
            , choose the same product and {pages} pages, and upload the cover and inner-page PDFs. CEWE checks them within about 30 minutes and emails an order confirmation, or a list of what to fix.
          </li>
        </ol>
      )}
      <Note tone="neutral">
        The PDFs follow CEWE&apos;s InDesign export rules: PDF 1.3 in sRGB, single pages with 3 mm bleed on the outer edges, the cover sized from CEWE&apos;s spine table. CEWE adds a white page with its barcode and logo at the back of the book.
      </Note>
    </section>
  );
}
