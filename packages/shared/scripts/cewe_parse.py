# Reads the CEWE FOTOBUCH Vorlagen-Generator data (tc_data/ from tc_init.zip inside the generator jar)
# into JSON: python3 cewe_parse.py <tc_data dir> <out.json>. Then cewe_gen_ts.py <out.json> ../src/cewe-data.ts.
# See docs/print-specs.md, "CEWE".
import sys, re, json, zipfile, os
import xml.etree.ElementTree as ET
d = sys.argv[1]
fb = ET.parse(os.path.join(d, 'tc_fotobook.xml')).getroot()
cf = ET.parse(os.path.join(d, 'tc_config.xml')).getroot()
msgs = {}
for line in open(os.path.join(d, 'Languages/TCMessages_de.properties'), encoding='utf-8', errors='replace'):
    if '=' in line and not line.startswith('#'):
        k, v = line.split('=', 1); msgs[k.strip()] = v.strip()
raw = open(os.path.join(d, 'tc_fotobook.xml'), encoding='utf-8').read()
comments = {m.group(2): m.group(1).strip() for m in re.finditer(r'<!--(.*?)=\s*(ALB\d+)\s*-->', raw)}
def num(x): return None if x is None else int(x)/10
def pt2mm(x): return round(float(x) * 25.4 / 72, 2)
idml = {}
for f in os.listdir(os.path.join(d, 'Templates')):
    z = zipfile.ZipFile(os.path.join(d, 'Templates', f)); p = z.read('Resources/Preferences.xml').decode()
    g = lambda k: re.search(k + r'="([^"]+)"', p).group(1)
    idml[f[:-4]] = dict(w=pt2mm(g('PageWidth')), h=pt2mm(g('PageHeight')), bleedOut=pt2mm(g('DocumentBleedOutsideOrRightOffset')), bleedIn=pt2mm(g('DocumentBleedInsideOrLeftOffset')), bleedTop=pt2mm(g('DocumentBleedTopOffset')))
cfa = {a.get('name'): a for a in cf.iter('album')}
out = []
for a in fb.iter('album'):
    n = a.get('name'); c = cfa.get(n)
    us = a.find('usablesize'); spines = [(int(s.get('pages')), int(s.get('width'))) for s in a.find('spines')]
    ctext = c.find(".//vtext[@name='ctext1']").get('text') if c is not None else ''
    nums = re.findall(r'\$ (\d+) \$', ctext)
    title = c.get('albumtitle') if c is not None else None
    out.append(dict(id=n, comment=comments.get(n), title=title, title_de=msgs.get('lm_'+str(title)) or msgs.get(str(title)), albumsize=c.get('albumsize') if c is not None else None,
        content=c.get('albumlinkcontent') if c is not None else None, cover=c.get('albumlinkcover') if c is not None else None,
        binding=a.get('binding'), paper=a.get('paper') or (c.get('paper') if c is not None else None),
        trim_mm=[int(us.get('width'))/10, int(us.get('height'))/10], bleed_mm=num(a.get('bleedmargin')), safety_mm=num(a.get('safetymargin')),
        coverBleed_mm=num(a.get('bleedmargincover')), coverExtraH_mm=num(a.get('coverextrahorizontal')), coverExtraV_mm=num(a.get('coverextravertical')),
        pages_ctext=nums, defaultPages=a.get('defaultSellingPages'), spine_first=spines[0], spine_last=spines[-1], spine_count=len(spines),
        spines=spines, pagesLayout=a.findtext('pages')))
json.dump(dict(albums=out, idml=idml), open(sys.argv[2], 'w'), indent=1, ensure_ascii=False)
for o in out:
    print(o['id'], '|', o['title_de'] or o['title'], '|', o['binding'], o['albumsize'], o['content'], '| trim', o['trim_mm'], 'bleed', o['bleed_mm'], 'safe', o['safety_mm'], '| cover bleed', o['coverBleed_mm'], 'extra', o['coverExtraH_mm'], o['coverExtraV_mm'], '| pages', o['pages_ctext'], '| spines', o['spine_first'], o['spine_last'], o['spine_count'])
print(json.dumps(idml, indent=0))
