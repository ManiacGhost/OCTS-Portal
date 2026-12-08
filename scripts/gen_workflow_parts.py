"""Draw the Tagging360 (DCTM) workflow as separate, slide-sized images (one per area) in docs/workflow/.

    1-access.png               sign in, role, brand, landing page
    2-campaign-management.png  campaign (with approval) > tactic > placement > UTM > send out
    3-dictionary.png           browse, propose a change, approval
    4-pld-template.png         PLD Data template download
    5-other-areas.png          brand strategy, content tagging, roles, IDs, hierarchy

Each fits a 16:9 slide without cutting. The one-page version is scripts/gen_workflow_diagram.py.
Run from the project root:  python scripts/gen_workflow_parts.py
"""
import os
import subprocess
from html import escape

OUT_DIR = 'docs/workflow'
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

STYLE = {
    #            fill        stroke      text
    'agency':   ('#e8f0fe', '#3b6fd8', '#0f2a5c'),
    'marketer': ('#f3e8ff', '#8b5cf6', '#3b1673'),
    'both':     ('#ffffff', '#64748b', '#0f172a'),
    'system':   ('#e9f9f1', '#10b981', '#064e3b'),
    'note':     ('#fffdf2', '#c7a73a', '#5b4a12'),
    'terminal': ('#1e3a6e', '#1e3a6e', '#ffffff'),
    'output':   ('#eef6ff', '#2563eb', '#0b2d6b'),
    'decision': ('#fff4dc', '#f59e0b', '#6b3d00'),
}
LEGEND = {'agency': 'Agency', 'marketer': 'Marketer/Admin', 'both': 'Either role', 'system': 'Portal (automatic)',
          'decision': 'Decision', 'note': 'Rule / detail', 'output': 'Output', 'terminal': 'Start / end'}
LINE = 21


class Diagram:
    def __init__(self, w, h, title, subtitle, legend):
        self.w, self.h = w, h
        self.p = [f'<rect x="0" y="0" width="{w}" height="{h}" fill="#f4f7fb"/>',
                  f'<text x="40" y="52" font-size="30" font-weight="800" fill="#0f2a5c">{escape(title)}</text>',
                  f'<text x="40" y="84" font-size="16" fill="#475569">{escape(subtitle)}</text>']
        self.nodes = {}
        self._legend(legend)

    # ---------------------------------------------------------------- shapes
    def _text(self, cx, cy, text, color, size=16, weight=500):
        lines = text.split('\n')
        top = cy - (len(lines) - 1) * LINE / 2
        out = [f'<text text-anchor="middle" dominant-baseline="middle" font-size="{size}" fill="{color}">']
        for i, ln in enumerate(lines):
            w = 700 if (i == 0 and weight == 500 and len(lines) > 1) else weight
            out.append(f'<tspan x="{cx}" y="{top + i * LINE:.1f}" font-weight="{w}">{escape(ln)}</tspan>')
        out.append('</text>')
        self.p.append(''.join(out))

    def box(self, key, cx, cy, text, kind='both', w=240):
        h = (text.count('\n') + 1) * LINE + 26
        fill, stroke, tc = STYLE[kind]
        x, y = cx - w / 2, cy - h / 2
        if kind == 'terminal':
            self.p.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2}" fill="{fill}"/>')
            self._text(cx, cy, text, tc, weight=700)
        elif kind == 'output':
            k = 16
            self.p.append(f'<polygon points="{x+k},{y} {x+w},{y} {x+w-k},{y+h} {x},{y+h}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
            self._text(cx, cy, text, tc)
        elif kind == 'note':
            self.p.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="1.6" stroke-dasharray="7 5"/>')
            self._text(cx, cy, text, tc, size=14.5, weight=400)
        else:
            self.p.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
            self._text(cx, cy, text, tc)
        self.nodes[key] = (cx, cy, w, h)

    def diamond(self, key, cx, cy, text, w=210, h=116):
        fill, stroke, tc = STYLE['decision']
        self.p.append(f'<polygon points="{cx},{cy-h/2} {cx+w/2},{cy} {cx},{cy+h/2} {cx-w/2},{cy}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
        self._text(cx, cy, text, tc, size=15, weight=700)
        self.nodes[key] = (cx, cy, w, h)

    def panel(self, x, y, w, h, title=None):
        self.p.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="16" fill="#ffffff" stroke="#d5deeb" stroke-width="1.5"/>')
        if title:
            self.p.append(f'<rect x="{x}" y="{y}" width="{w}" height="44" rx="16" fill="#1e3a6e"/>')
            self.p.append(f'<rect x="{x}" y="{y+28}" width="{w}" height="16" fill="#1e3a6e"/>')
            self.p.append(f'<text x="{x + w/2}" y="{y+23}" text-anchor="middle" dominant-baseline="middle" font-size="16" font-weight="800" letter-spacing="1" fill="#fff">{escape(title)}</text>')

    def tag(self, cx, cy, text, w):
        self.p.append(f'<rect x="{cx-w/2}" y="{cy-16}" width="{w}" height="32" rx="8" fill="#dbe5f5"/>')
        self.p.append(f'<text x="{cx}" y="{cy}" text-anchor="middle" dominant-baseline="middle" font-size="14.5" font-weight="800" letter-spacing="0.8" fill="#1e3a6e">{escape(text)}</text>')

    # ---------------------------------------------------------------- arrows
    def edge(self, key, side):
        cx, cy, w, h = self.nodes[key]
        return {'t': (cx, cy - h / 2), 'b': (cx, cy + h / 2), 'l': (cx - w / 2, cy), 'r': (cx + w / 2, cy)}[side]

    def arrow(self, pts, label=None, at=None, dashed=False, color='#475569', anchor='start'):
        d = 'M ' + ' L '.join(f'{x:.1f} {y:.1f}' for x, y in pts)
        dash = ' stroke-dasharray="8 6"' if dashed else ''
        self.p.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="2.2"{dash} marker-end="url(#arrow)"/>')
        if label:
            lx, ly = at
            self.p.append(f'<text x="{lx}" y="{ly}" text-anchor="{anchor}" font-size="14.5" font-weight="800" fill="#b45309">{escape(label)}</text>')

    def link(self, a, sa, b, sb, via=None, **kw):
        self.arrow([self.edge(a, sa)] + (via or []) + [self.edge(b, sb)], **kw)

    # ---------------------------------------------------------------- legend + output
    def _legend(self, kinds):
        x = self.w - 40
        items = []
        for k in reversed(kinds):
            label = LEGEND[k]
            width = 34 + len(label) * 8.2
            x -= width + 18
            items.append((x, k, label))
        y = 40
        self.p.append(f'<rect x="{x-14}" y="{y-14}" width="{self.w-40-x+14}" height="44" rx="10" fill="#ffffff" stroke="#d5deeb"/>')
        for x0, k, label in items:
            fill, stroke, _ = STYLE[k]
            if k == 'decision':
                self.p.append(f'<polygon points="{x0+12},{y} {x0+24},{y+8} {x0+12},{y+16} {x0},{y+8}" fill="{fill}" stroke="{stroke}" stroke-width="1.5"/>')
            elif k == 'terminal':
                self.p.append(f'<rect x="{x0}" y="{y}" width="24" height="16" rx="8" fill="{fill}"/>')
            else:
                dash = ' stroke-dasharray="4 3"' if k == 'note' else ''
                self.p.append(f'<rect x="{x0}" y="{y}" width="24" height="16" rx="4" fill="{fill}" stroke="{stroke}" stroke-width="1.5"{dash}/>')
            self.p.append(f'<text x="{x0+32}" y="{y+9}" dominant-baseline="middle" font-size="13.5" fill="#0f172a">{escape(label)}</text>')

    def save(self, name):
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" viewBox="0 0 {self.w} {self.h}" '
               f'font-family="Segoe UI, Inter, Arial, sans-serif">'
               '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
               '<path d="M 0 0 L 10 5 L 0 10 z" fill="#475569"/></marker></defs>' + ''.join(self.p) + '</svg>')
        os.makedirs(OUT_DIR, exist_ok=True)
        svg_path = os.path.abspath(f'{OUT_DIR}/{name}.svg')
        png_path = os.path.abspath(f'{OUT_DIR}/{name}.png')
        with open(svg_path, 'w', encoding='utf-8') as f:
            f.write(svg)
        if os.path.exists(CHROME):
            subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
                            f'--window-size={self.w},{self.h}', f'--screenshot={png_path}', 'file:///' + svg_path.replace('\\', '/')],
                           check=False, capture_output=True, timeout=120)
        print('wrote', png_path if os.path.exists(png_path) else svg_path)


SUB = 'Tagging360 (DCTM) · December 2026'

# ==================================================================================================== 1. access
d = Diagram(1600, 560, '1 · Access', f'{SUB} · how a user gets in', ['agency', 'marketer', 'both', 'system', 'decision', 'terminal'])
Y = 260
d.box('start', 110, Y, 'Open the\nportal', 'terminal', w=140)
d.box('login', 300, Y, 'Sign in\nemail + password', 'both', w=180)
d.diamond('role', 500, Y, 'Role?', w=140, h=100)
d.box('ag', 720, Y - 80, 'Agency\nwork needs approval', 'agency', w=220)
d.box('mk', 720, Y + 80, 'Marketer/Admin\nauto-approved', 'marketer', w=220)
d.diamond('brand', 960, Y, 'One brand\nassigned?', w=180, h=110)
d.box('auto', 1180, Y - 80, 'Brand picked\nautomatically', 'system', w=190)
d.box('pick', 1180, Y + 80, 'Choose a brand\n(switch any time)', 'both', w=190)
d.box('land', 1430, Y, 'Landing page\ntiles + sidebar', 'both', w=200)
d.link('start', 'r', 'login', 'l')
d.link('login', 'r', 'role', 'l')
d.link('role', 't', 'ag', 'l', via=[(500, Y - 80)])
d.link('role', 'b', 'mk', 'l', via=[(500, Y + 80)])
d.link('ag', 'r', 'brand', 't', via=[(960, Y - 80)])
d.link('mk', 'r', 'brand', 'b', via=[(960, Y + 80)])
d.arrow([(1050, Y), (1070, Y), (1070, Y - 80), (1085, Y - 80)], label='Yes', at=(1076, Y - 30))
d.arrow([(1070, Y), (1070, Y + 80), (1085, Y + 80)], label='No', at=(1076, Y + 44))
d.link('auto', 'r', 'land', 'l', via=[(1305, Y - 80), (1305, Y)])
d.link('pick', 'r', 'land', 'l', via=[(1305, Y + 80), (1305, Y)])
for i, t in enumerate(['Campaign\nmanagement', 'Dictionary and\ntemplates', 'Other\nareas']):
    d.box(f'area{i}', 1040 + i * 200, 470, t, 'output', w=185)
d.p.append(f'<path d="M 1430 {Y + 36} L 1430 395" stroke="#1e3a6e" stroke-width="2.2" fill="none"/>')
d.p.append('<path d="M 1040 395 L 1440 395" stroke="#1e3a6e" stroke-width="2.2" fill="none"/>')
for i in range(3):
    d.arrow([(1040 + i * 200, 395), (1040 + i * 200, 432)], color='#1e3a6e')
d.save('1-access')

# ==================================================================================================== 2. campaign management
d = Diagram(1600, 900, '2 · Campaign management', f'{SUB} · Campaign > Tactic > Placement > UTM',
            ['agency', 'marketer', 'both', 'system', 'decision', 'note', 'output'])
d.panel(30, 115, 690, 760, 'STEP 1 · CAMPAIGN')
d.panel(745, 115, 825, 760, 'STEPS 2 TO 4 · TACTIC, PLACEMENT, UTM')
X = 300
d.box('c1', X, 205, 'Create campaign\nformula fields from the dictionary', 'both', w=300)
d.box('c2', X, 310, 'Campaign saved\nID: cp + YYYYMM + 001', 'system', w=300)
d.diamond('mk', X, 435, 'Created by\nMarketer/Admin?', w=230, h=120)
d.box('pend', X, 565, 'Pending approval', 'system', w=260)
d.diamond('ok', X, 680, 'Marketer/Admin\napproves?', w=230, h=116)
d.box('rej', 580, 680, 'Rejected with a\ncomment: agency\nedits and resubmits', 'agency', w=210)
d.box('appr', X, 815, 'Campaign approved', 'system', w=260)
d.link('c1', 'b', 'c2', 't')
d.link('c2', 'b', 'mk', 't')
d.link('mk', 'b', 'pend', 't', label='No (Agency)', at=(312, 518))
d.link('pend', 'b', 'ok', 't')
d.link('ok', 'r', 'rej', 'l', label='No', at=(422, 670))
d.link('rej', 't', 'pend', 'r', via=[(580, 565)])
d.link('ok', 'b', 'appr', 't', label='Yes', at=(312, 760))
d.arrow([(X - 115, 435), (80, 435), (80, 815), (X - 130, 815)], label='Yes', at=(110, 425))
d.box('cnote', 580, 300, 'Saving as a draft is\nallowed at any time\n(Campaign Listing ›\nDrafts)', 'note', w=210)

SX, NX = 960, 1360
d.box('t', SX, 230, 'Step 2 · Tactic\nchannel → sub-channel → publisher\npick creatives', 'both', w=330)
d.box('tn', NX, 230, 'Lists follow the channel mapping file\nDates + audience come from the campaign\nTactic ID: TACT-YYYY-NNNN · no approval', 'note', w=360)
d.box('pl', SX, 410, 'Step 3 · Placement\nlinked to one or more tactics\n(same channel + publisher)', 'both', w=330)
d.box('pn', NX, 410, 'Every field is required\nMissing value? "Request a missing value"\n(goes to dictionary approval)', 'note', w=360)
d.box('u', SX, 585, 'Step 4 · UTM\none tracking link per tactic', 'both', w=330)
d.box('un', NX, 585, 'utm_medium · utm_campaign\nutm_term · utm_content', 'note', w=360)
d.box('out', SX, 775, 'Send it out\nSync / Export to CM360,\nor a Payload Builder file', 'output', w=330)
d.box('on', NX, 775, 'Campaign Listing any time:\nedit · clone · delete · add tactic\nor placement · export to CM360', 'note', w=360)
d.arrow([(X + 130, 815), (760, 815), (760, 230), (SX - 165, 230)], color='#1e3a6e')
d.link('t', 'b', 'pl', 't')
d.link('pl', 'b', 'u', 't')
d.link('u', 'b', 'out', 't')
for a, b in (('t', 'tn'), ('pl', 'pn'), ('u', 'un'), ('out', 'on')):
    d.arrow([d.edge(a, 'r'), d.edge(b, 'l')], dashed=True, color='#c7a73a')
d.save('2-campaign-management')

# ==================================================================================================== 3. dictionary
d = Diagram(1600, 670, '3 · Dictionary', f'{SUB} · how a dropdown value is added or changed',
            ['both', 'marketer', 'system', 'decision', 'terminal'])
Y1, Y2, Y3 = 210, 400, 575
d.box('browse', 160, Y1, 'Dictionary\nsearch + filter fields\nand their values', 'both', w=220)
d.diamond('need', 420, Y1, 'Need a\nchange?', w=170, h=110)
d.box('prop', 680, Y1, 'Propose a change\nadd / rename / remove a\nvalue, or a new field', 'both', w=250)
d.diamond('field', 960, Y1, 'Marketer/Admin\nadding a field?', w=220, h=120)
d.box('pend', 1250, Y1, 'Pending change\nApprovals ›\nDictionary changes', 'system', w=230)
d.diamond('ok', 1250, Y2, 'Marketer/Admin\napproves?', w=220, h=120)
d.box('rej', 1480, Y2, 'Rejected\nwith a\ncomment', 'marketer', w=150)
d.box('live', 1250, Y3, 'Value is live in\nevery dropdown', 'system', w=230)
d.box('note', 1480, Y3, 'Requester\nnotified', 'terminal', w=150)
d.box('just', 420, Y2, 'Just browse', 'terminal', w=170)
d.link('browse', 'r', 'need', 'l')
d.link('need', 'r', 'prop', 'l', label='Yes', at=(512, Y1 - 10))
d.link('need', 'b', 'just', 't', label='No', at=(430, Y1 + 90))
d.link('prop', 'r', 'field', 'l')
d.link('field', 'r', 'pend', 'l', label='No', at=(1076, Y1 - 10))
d.link('field', 'b', 'live', 'l', via=[(960, Y3)], label='Yes: added directly', at=(972, Y2))
d.link('pend', 'b', 'ok', 't')
d.link('ok', 'r', 'rej', 'l', label='No', at=(1366, Y2 - 10))
d.link('ok', 'b', 'live', 't', label='Yes', at=(1262, Y2 + 90))
d.link('live', 'r', 'note', 'l')
d.link('rej', 'b', 'note', 't')
d.save('3-dictionary')

# ==================================================================================================== 4. PLD template
d = Diagram(1600, 500, '4 · PLD Data template', f'{SUB} · Dictionary › Templates tab',
            ['both', 'system', 'decision', 'output', 'terminal'])
Y = 215
d.box('tab', 170, Y, 'Templates tab\nfixed PLD columns', 'both', w=230)
d.box('fill', 470, Y, 'Examples filled from\nthe dictionary, brand\nlocked, vendor "Agency"', 'system', w=260)
d.diamond('cust', 760, Y, 'Need a\ncustom field?', w=190, h=116)
d.box('add', 760, 400, 'Add a custom field\nname + example', 'both', w=230)
d.box('dl', 1080, Y, 'Download Excel\n(PLD Data template)', 'output', w=260)
d.box('share', 1400, Y, 'Shared with\nthe vendor', 'terminal', w=200)
d.link('tab', 'r', 'fill', 'l')
d.link('fill', 'r', 'cust', 'l')
d.link('cust', 'r', 'dl', 'l', label='No', at=(866, Y - 10))
d.link('cust', 'b', 'add', 't', label='Yes', at=(772, Y + 88))
d.link('add', 'r', 'dl', 'b', via=[(1080, 400)])
d.link('dl', 'r', 'share', 'l')
d.save('4-pld-template')

# ==================================================================================================== 5. other areas
d = Diagram(1600, 900, '5 · Other areas', f'{SUB} · reference pages, roles and IDs', ['agency', 'marketer', 'both', 'note'])
# row 1
d.panel(30, 115, 360, 330, 'BRAND TAGGING STRATEGY')
d.box('sum', 210, 260, 'Summary\nchannel-wise taxonomy\nand tagging tables', 'both', w=300)
d.panel(410, 115, 1160, 330, 'CONTENT TAGGING / MAPPING')
for i, (t, s) in enumerate([('Content MDM', 'asset metadata from VVPM'), ('Journey Metadata', 'data used across channels'),
                            ('IVA', 'slides: topic, subtopic,\nkey message, CRM value'), ('HVA', 'HVA ID, element, topic,\nsubtopic, status')]):
    d.box(f'm{i}', 560 + i * 285, 260, f'{t}\n{s}', 'both', w=260)
d.box('mnote', 990, 390, 'Every table has search and a filter on each column', 'note', w=520)
# row 2
d.panel(30, 470, 760, 405, 'WHO CAN DO WHAT')
d.box('r1', 220, 600, 'Agency\ncreates and edits campaigns,\ntactics, placements, creatives;\ncampaigns need approval', 'agency', w=340)
d.box('r2', 600, 600, 'Marketer/Admin\neverything the agency can,\nauto-approved; reviews campaigns\nand dictionary changes', 'marketer', w=340)
d.box('r3', 410, 775, 'No approval for tactics, placements, creatives or UTMs', 'note', w=640)
d.panel(810, 470, 370, 405, 'SYSTEM IDS')
d.box('ids', 995, 670, 'Campaign    cp202612001\nTactic      TACT-2026-0201\nPlacement   pl202612001\nCreative    cr202612001\nutm_content usct202612201', 'note', w=310)
d.panel(1200, 470, 370, 405, 'HIERARCHY')
d.box('hier', 1385, 670, 'Campaign → Tactic → Placement\nmany tactics per campaign\ntactics ↔ placements:\nmany-to-many\ncreatives: global, many per tactic\nUTM: one per tactic', 'note', w=320)
d.save('5-other-areas')
