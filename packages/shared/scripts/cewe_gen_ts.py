# Writes packages/shared/src/cewe-data.ts from the JSON cewe_parse.py made: python3 cewe_gen_ts.py <in.json> <out.ts>.
import json, sys, re
data = json.load(open(sys.argv[1]))
FAM = {  # albumlinkcontent -> (key, name, family label)
 'A4_Upright': ('gross', 'Groß'), 'A4_Across': ('gross-panorama', 'Groß Panorama'), 'Quad': ('quadratisch', 'Quadratisch'),
 'XL': ('xl', 'XL'), 'XXL_Upright': ('xxl', 'XXL'), 'XXL_Across': ('xxl-panorama', 'XXL Panorama'), 'A5_Across': ('compact-panorama', 'Compact Panorama'),
}
fams = {}; prods = []
for a in data['albums']:
    key, label = FAM[a['content']]
    fams.setdefault(key, (label, a['trim_mm']))
    assert fams[key][1] == a['trim_mm'], a['id']
    name = a['title_de'].replace('FOTBUCH', 'FOTOBUCH')
    base = f"CEWE FOTOBUCH {label} {'Hardcover' if a['binding']=='hardcover' else 'Softcover'}"
    rest = name.replace('CEWE FOTOBUCH ', '')
    # paper / finish = whatever follows the size and binding words
    paper = re.sub(r'^(Groß Panorama|Groß|Quadratisch|XXL Panorama|XXL|XL|Compact Panorama)\s*(Hardcover|Softcover)?\s*', '', rest).strip()
    paper = re.sub(r'^(auf|mit)\s+', lambda m: m.group(0), paper)
    paper = {'': 'Digitaldruck Standard', 'Mit Hochglanz-Veredelung': 'Digitaldruck mit Hochglanz-Veredelung', 'mit Hochglanz-Veredelung': 'Digitaldruck mit Hochglanz-Veredelung', 'Premium-Matt': 'Digitaldruck Premium-Matt'}.get(paper, re.sub(r'^[Aa]uf ', '', paper))
    cb = a['coverBleed_mm']
    bleed = [cb, cb] if cb is not None else [15.0, 10.0]
    nums = [int(x) for x in a['pages_ctext']]
    assert nums[0] == 26 and nums[1] == 4, a['id']
    sp = a['spines']; assert sp[0][0] == 26 and sp[-1][0] == nums[2], a['id']
    if any(sp[i+1][0]-sp[i][0] != 4 for i in range(len(sp)-1)): print('gap in spine table', a['id'], file=sys.stderr)
    prods.append(dict(id=a['id'], family=key, binding=a['binding'], paper=paper, maxPages=nums[2], extra=[a['coverExtraH_mm'], a['coverExtraV_mm']], bleed=bleed, spines=[(n, w/10) for n, w in sp]))
def num(x): return ('%g' % x)
out = []
out.append("""// GENERATED from the CEWE FOTOBUCH Vorlagen-Generator 0.1.25 (2023-09-06; tc_fotobook.xml and
// tc_config.xml in tc_init.zip, https://dls.photoprintit.com/pdf2book/6822/), the tool CEWE ships
// for designing books in InDesign and uploading them as PDF (cewe.de/cewe-fotobuch-von-pdf-bestellen.html).
// The generator's own InDesign templates were checked against these numbers (2026-11-04). See
// docs/print-specs.md, "CEWE". Regenerate rather than edit by hand.

/** Size families: inner page (trim) size in millimetres. */
export const CEWE_FAMILIES = {""")
for k, (label, t) in fams.items():
    out.append(f"  '{k}': {{ name: '{label}', trimMm: [{num(t[0])}, {num(t[1])}] }},")
out.append("""} as const satisfies Record<string, { name: string; trimMm: readonly [number, number] }>;
export type CeweFamily = keyof typeof CEWE_FAMILIES;

export interface CeweProduct {
  /** CEWE's article id (ALB…), the key of the generator's templates. */
  id: string;
  family: CeweFamily;
  binding: 'hardcover' | 'softcover';
  /** Paper and finish as CEWE names them. */
  paper: string;
  /** Inner pages: 26 to maxPages in steps of 4. */
  maxPages: number;
  /** Cover panel beyond the trim, mm: horizontally per panel (board overhang) and vertically in total. */
  coverExtraMm: readonly [number, number];
  /** Cover bleed / wrap beyond the panels on the outer edges, mm: left and right, top and bottom. */
  coverBleedMm: readonly [number, number];
  /**
   * Spine width in mm by inner page count, [pages, mm], every 4 pages from 26 to maxPages. ALB45's
   * table skips 174 pages; `ceweSpineMm` takes the next listed count for a missing one.
   */
  spineMm: ReadonlyArray<readonly [number, number]>;
}

export const CEWE_MIN_PAGES = 26;
export const CEWE_PAGE_STEP = 4;
export const CEWE_BLEED_MM = 3;
export const CEWE_SAFETY_MM = 5;
/** Where CEWE takes the finished PDFs (cover + inner pages). */
export const CEWE_UPLOAD_URL = 'https://www.cewe.de/cewe-fotobuch-von-pdf-konfigurator.html';

export const CEWE_PRODUCTS: readonly CeweProduct[] = [""")
for p in prods:
    out.append(f"  {{ id: '{p['id']}', family: '{p['family']}', binding: '{p['binding']}', paper: '{p['paper']}', maxPages: {p['maxPages']}, coverExtraMm: [{num(p['extra'][0])}, {num(p['extra'][1])}], coverBleedMm: [{num(p['bleed'][0])}, {num(p['bleed'][1])}], spineMm: [{', '.join(f'[{n}, {num(w)}]' for n, w in p['spines'])}] }},")
out.append("];")
open(sys.argv[2], 'w').write('\n'.join(out) + '\n')
for p in prods: print(p['id'], p['family'], p['binding'], '|', p['paper'], '|', p['maxPages'])
