"""Draw the Tagging360 (DCTM) portal workflow as an SVG: docs/portal-workflow.svg.

Run from the project root:  python scripts/gen_workflow_diagram.py
(The PNG next to it is rendered from the SVG with headless Chrome; see the end of this file.)
"""
import os
import subprocess
from html import escape

W, H = 2240, 2470
OUT_SVG = 'docs/portal-workflow.svg'
OUT_PNG = 'docs/portal-workflow.png'

STYLE = {
    #            fill        stroke      text
    'agency':   ('#e8f0fe', '#3b6fd8', '#0f2a5c'),
    'marketer': ('#f3e8ff', '#8b5cf6', '#3b1673'),
    'both':     ('#f8fafc', '#64748b', '#0f172a'),
    'system':   ('#e9f9f1', '#10b981', '#064e3b'),
    'note':     ('#fffdf2', '#c7a73a', '#5b4a12'),
    'terminal': ('#1e3a6e', '#1e3a6e', '#ffffff'),
    'output':   ('#eef6ff', '#2563eb', '#0b2d6b'),
    'decision': ('#fff4dc', '#f59e0b', '#6b3d00'),
    'header':   ('#1e3a6e', '#1e3a6e', '#ffffff'),
}

parts = []
nodes = {}
LINE = 16


def text_block(cx, cy, text, color, size=12.5, weight=500):
    lines = text.split('\n')
    top = cy - (len(lines) - 1) * LINE / 2
    out = [f'<text x="{cx}" y="{top:.1f}" text-anchor="middle" dominant-baseline="middle" '
           f'font-size="{size}" font-weight="{weight}" fill="{color}">']
    for i, ln in enumerate(lines):
        w = 700 if (i == 0 and weight == 500 and len(lines) > 1) else weight
        out.append(f'<tspan x="{cx}" y="{top + i * LINE:.1f}" font-weight="{w}">{escape(ln)}</tspan>')
    out.append('</text>')
    return ''.join(out)


def box(key, cx, cy, text, kind='both', w=280):
    lines = text.count('\n') + 1
    h = lines * LINE + 20
    fill, stroke, tc = STYLE[kind]
    x, y = cx - w / 2, cy - h / 2
    if kind == 'terminal':
        parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
        parts.append(text_block(cx, cy, text, tc, weight=700))
    elif kind == 'output':
        k = 14
        parts.append(f'<polygon points="{x+k},{y} {x+w},{y} {x+w-k},{y+h} {x},{y+h}" fill="{fill}" stroke="{stroke}" stroke-width="1.6"/>')
        parts.append(text_block(cx, cy, text, tc))
    elif kind == 'note':
        parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="{fill}" stroke="{stroke}" stroke-width="1.4" stroke-dasharray="6 4"/>')
        parts.append(text_block(cx, cy, text, tc, size=11.5, weight=400))
    else:
        parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="1.6"/>')
        parts.append(text_block(cx, cy, text, tc))
    nodes[key] = (cx, cy, w, h)


def diamond(key, cx, cy, text, w=210, h=104):
    fill, stroke, tc = STYLE['decision']
    parts.append(f'<polygon points="{cx},{cy-h/2} {cx+w/2},{cy} {cx},{cy+h/2} {cx-w/2},{cy}" fill="{fill}" stroke="{stroke}" stroke-width="1.8"/>')
    parts.append(text_block(cx, cy, text, tc, size=12, weight=700))
    nodes[key] = (cx, cy, w, h)


def header(cx, cy, text, w):
    fill, stroke, tc = STYLE['header']
    parts.append(f'<rect x="{cx-w/2}" y="{cy-19}" width="{w}" height="38" rx="8" fill="{fill}"/>')
    parts.append(f'<text x="{cx}" y="{cy}" text-anchor="middle" dominant-baseline="middle" font-size="15" font-weight="800" letter-spacing="1.2" fill="{tc}">{escape(text)}</text>')


def sub(cx, cy, text, w):
    parts.append(f'<rect x="{cx-w/2}" y="{cy-15}" width="{w}" height="30" rx="7" fill="#dbe5f5"/>')
    parts.append(f'<text x="{cx}" y="{cy}" text-anchor="middle" dominant-baseline="middle" font-size="12.5" font-weight="800" letter-spacing="0.8" fill="#1e3a6e">{escape(text)}</text>')


def edge(key, side):
    cx, cy, w, h = nodes[key]
    return {'t': (cx, cy - h / 2), 'b': (cx, cy + h / 2), 'l': (cx - w / 2, cy), 'r': (cx + w / 2, cy)}[side]


def arrow(points, label=None, at=None, dashed=False, color='#475569', anchor='start'):
    d = 'M ' + ' L '.join(f'{x:.1f} {y:.1f}' for x, y in points)
    dash = ' stroke-dasharray="7 5"' if dashed else ''
    parts.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="1.7"{dash} marker-end="url(#arrow)"/>')
    if label:
        lx, ly = at if at else points[0]
        parts.append(f'<text x="{lx}" y="{ly}" text-anchor="{anchor}" font-size="11.5" font-weight="800" fill="#b45309">{escape(label)}</text>')


def link(a, sa, b, sb, via=None, **kw):
    pts = [edge(a, sa)] + (via or []) + [edge(b, sb)]
    arrow(pts, **kw)


def section_frame(x, y, w, h):
    parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="16" fill="#ffffff" stroke="#d5deeb" stroke-width="1.4"/>')


# ------------------------------------------------------------------------------------------------ frame
parts.append(f'<rect x="0" y="0" width="{W}" height="{H}" fill="#f4f7fb"/>')
parts.append('<text x="40" y="50" font-size="30" font-weight="800" fill="#0f2a5c">Tagging360 (DCTM) · Portal workflow</text>')
parts.append('<text x="40" y="80" font-size="14.5" fill="#475569">Current state (December 2026) · Agency and Marketer/Admin roles · Campaign &gt; Tactic &gt; Placement, creatives, UTMs, dictionary and the PLD Data template</text>')

# legend
lx, ly = 1350, 30
legend = [('agency', 'Agency'), ('marketer', 'Marketer/Admin'), ('both', 'Either role'), ('system', 'Portal (automatic)'),
          ('decision', 'Decision'), ('note', 'Condition / rule'), ('output', 'Output'), ('terminal', 'Start / end')]
parts.append(f'<rect x="{lx-14}" y="{ly-14}" width="{W-lx-26}" height="84" rx="12" fill="#ffffff" stroke="#d5deeb"/>')
for i, (k, label) in enumerate(legend):
    col, row = i % 4, i // 4
    x, y = lx + col * 210, ly + row * 36
    fill, stroke, _ = STYLE[k]
    if k == 'decision':
        parts.append(f'<polygon points="{x+14},{y} {x+28},{y+11} {x+14},{y+22} {x},{y+11}" fill="{fill}" stroke="{stroke}" stroke-width="1.5"/>')
    elif k == 'note':
        parts.append(f'<rect x="{x}" y="{y}" width="28" height="22" rx="4" fill="{fill}" stroke="{stroke}" stroke-dasharray="4 3"/>')
    elif k == 'output':
        parts.append(f'<polygon points="{x+6},{y} {x+28},{y} {x+22},{y+22} {x},{y+22}" fill="{fill}" stroke="{stroke}" stroke-width="1.5"/>')
    elif k == 'terminal':
        parts.append(f'<rect x="{x}" y="{y}" width="28" height="22" rx="11" fill="{fill}"/>')
    else:
        parts.append(f'<rect x="{x}" y="{y}" width="28" height="22" rx="5" fill="{fill}" stroke="{stroke}" stroke-width="1.5"/>')
    parts.append(f'<text x="{x+38}" y="{y+12}" dominant-baseline="middle" font-size="13" fill="#0f172a">{escape(label)}</text>')

# ------------------------------------------------------------------------------------------------ 1. access
section_frame(24, 120, W - 48, 250)
parts.append('<text x="44" y="146" font-size="13" font-weight="800" letter-spacing="1" fill="#64748b">1 · ACCESS</text>')
Y = 250
box('start', 130, Y, 'Open the portal', 'terminal', w=170)
box('login', 360, Y, 'Sign in\nemail + password,\nor a demo account', 'both', w=200)
diamond('role', 590, Y, 'Role?')
box('ag', 860, Y - 62, 'Agency user\ncreates campaigns, tactics,\nplacements; needs approval', 'agency', w=250)
box('mk', 860, Y + 62, 'Marketer/Admin\ncreates + approves;\nown work auto-approved', 'marketer', w=250)
diamond('brand', 1130, Y, 'Assigned to\none brand?', w=200)
box('brauto', 1390, Y - 62, 'Brand selected\nautomatically', 'system', w=200)
box('brpick', 1390, Y + 62, 'Choose the brand\n(switch any time\nfrom the top bar)', 'both', w=200)
box('launch', 1700, Y, 'Landing page\n4 tiles + sidebar,\nscoped to the brand', 'both', w=230)
box('bell', 2040, Y, 'Notifications bell\ndictionary requests,\napprovals, rejections', 'system', w=250)
link('start', 'r', 'login', 'l')
link('login', 'r', 'role', 'l')
link('role', 't', 'ag', 'l', via=[(590, Y - 62)], label='Agency', at=(600, Y - 72))
link('role', 'b', 'mk', 'l', via=[(590, Y + 62)], label='Marketer/Admin', at=(600, Y + 80))
link('ag', 'r', 'brand', 't', via=[(1130, Y - 62)])
link('mk', 'r', 'brand', 'b', via=[(1130, Y + 62)])
arrow([(1230, Y), (1260, Y), (1260, Y - 62), (1290, Y - 62)], label='Yes', at=(1236, Y - 12))
arrow([(1260, Y), (1260, Y + 62), (1290, Y + 62)], label='No', at=(1266, Y + 40))
link('brauto', 'r', 'launch', 'l', via=[(1540, Y - 62), (1540, Y)])
link('brpick', 'r', 'launch', 'l', via=[(1540, Y + 62), (1540, Y)])
link('launch', 'r', 'bell', 'l', dashed=True)

# bus from the landing page to the three areas
BUS = 400
arrow([(1700, Y + 46), (1700, BUS)], color='#1e3a6e')
parts.append(f'<path d="M 650 {BUS} L 2040 {BUS}" stroke="#1e3a6e" stroke-width="2.2" fill="none"/>')
for x in (650, 1590, 2040):
    arrow([(x, BUS), (x, 436)], color='#1e3a6e')
parts.append(f'<text x="1716" y="{BUS-10}" font-size="11.5" font-weight="700" fill="#1e3a6e">tiles / sidebar</text>')

# ------------------------------------------------------------------------------------------------ 2. campaign management
section_frame(24, 430, 1262, H - 470)
header(650, 470, 'CAMPAIGN MANAGEMENT (GA / UTM)', 1200)
sub(420, 520, 'STEP 1 · CAMPAIGN', 300)

box('fnote', 140, 610, 'Campaign name formula:\ncountry_TA_productcode_\nindication_messagingtype_\naudience_segmentname_\nsegmentvalue_campaigntype_\nobjective_date', 'note', w=220)
box('c1', 420, 590, 'Campaign Creation\nformula fields = dictionary\ndropdowns (segment name /\nvalue, dates → YYYYMM-YYYYMM)', 'both', w=270)
diamond('draft', 420, 715, 'Save as\ndraft?')
box('drafts', 690, 715, 'Draft\n(listing › Drafts;\nedit or delete later)', 'both', w=200)
box('c2', 420, 825, 'Campaign saved\nCampaign ID: cp + YYYYMM + 001', 'system', w=270)
diamond('bymk', 420, 935, 'Created by\nMarketer/Admin?', w=220)
box('auto', 740, 935, 'Auto-approved\n(no approval step)', 'system', w=200)
box('pend', 420, 1050, 'Pending approval\n(Approvals queue)', 'system', w=270)
box('rev', 420, 1155, 'Marketer/Admin reviews\nApprovals › Campaigns to approve', 'marketer', w=290)
diamond('appr', 420, 1265, 'Approve?')
box('rej', 150, 1265, 'Reject\ncomment is required', 'marketer', w=200)
box('fix', 150, 1155, 'Agency reads the\nfeedback, edits and\nsaves (resubmits)', 'agency', w=200)
box('ok', 420, 1375, 'Campaign approved', 'system', w=270)
link('c1', 'b', 'draft', 't')
link('draft', 'r', 'drafts', 'l', label='Yes', at=(530, 707))
link('draft', 'b', 'c2', 't', label='No', at=(430, 776))
link('c2', 'b', 'bymk', 't')
link('bymk', 'r', 'auto', 'l', label='Yes', at=(536, 927))
link('bymk', 'b', 'pend', 't', label='No (Agency)', at=(430, 998))
link('pend', 'b', 'rev', 't')
link('rev', 'b', 'appr', 't')
link('appr', 'l', 'rej', 'r', label='No', at=(268, 1257))
link('rej', 't', 'fix', 'b')
link('fix', 't', 'pend', 'l', via=[(150, 1050)])
link('appr', 'b', 'ok', 't', label='Yes', at=(430, 1328))
link('auto', 'b', 'ok', 'r', via=[(740, 1375)])

# listing (right column of the area)
sub(1090, 520, 'CAMPAIGN LISTING (ANY TIME)', 330)
box('l1', 1090, 590, 'Campaign Listing\nstatus tiles + filters, search,\nCampaigns / Tactics tabs', 'both', w=290)
box('l2', 1090, 700, 'Expand a campaign\ncampaign, placement and\ntactic details (dropdowns)', 'both', w=290)
box('l3', 1090, 810, 'Actions\nEdit · Clone · Delete · Add tactic ·\nAdd placement · Edit/Delete placement', 'both', w=290)
diamond('editapp', 1090, 935, 'Agency edits an\napproved campaign?', w=230, h=108)
box('stay', 1090, 1060, 'Marketer/Admin edit:\nstays approved', 'system', w=230)
link('l1', 'b', 'l2', 't')
link('l2', 'b', 'l3', 't')
link('l3', 'b', 'editapp', 't')
arrow([(975, 935), (900, 935), (900, 1010), (555, 1010), (555, 1050)], label='Yes: back to pending', at=(780, 1003))
link('editapp', 'b', 'stay', 't', label='No', at=(1100, 1000))
link('drafts', 'r', 'l1', 'l', via=[(830, 715), (830, 590)], dashed=True)

# step 2: tactic
sub(150, 1450, 'STEP 2 · TACTIC', 240)
box('t1', 420, 1530, 'Tactic Creation\npick the campaign, then channel →\nsub-channel → publisher', 'both', w=290)
box('tnote', 820, 1530, 'Channel / sub-channel / publisher follow\nKite_Channel_Subchannel_Publisher_Mapping;\n"Auto" publishers are filled in and locked.\nDates + audience come from the campaign.\nTactic ID: TACT-YYYY-NNNN · no approval', 'note', w=330)
diamond('crmiss', 420, 1660, 'Creative\nalready made?')
box('cr', 820, 1660, 'Creatives page (global)\nlanguage, asset ID, Global ID, topic,\ncreative type, subtopic, CTA, ad size\nCreative ID: cr + YYYYMM + 001', 'both', w=330)
box('t2', 420, 1785, 'Select creatives (multi-select)\nasset ID = first creative · landing URL\n→ "Save & add placement"', 'both', w=300)
link('ok', 'b', 't1', 't')
link('t1', 'b', 'crmiss', 't')
link('crmiss', 'r', 'cr', 'l', label='No: create one', at=(530, 1652))
link('crmiss', 'b', 't2', 't', label='Yes', at=(430, 1722))
link('cr', 'b', 't2', 'r', via=[(820, 1785)], label='back with it selected', at=(830, 1745))

# step 3: placement
sub(150, 1865, 'STEP 3 · PLACEMENT', 240)
box('p1', 420, 1945, 'Placement Creation\nselect the tactic(s) it runs under\n(many-to-many with tactics)', 'both', w=300)
box('pnote', 820, 1945, 'Only tactics on the same channel + publisher\ncan share a placement; channel and publisher\ncome from the tactic (locked). All fields required:\ntactic type, package type, data provider,\nbuy/rate type, DSP, inventory provider, targeting', 'note', w=340)
diamond('vmiss', 420, 2075, 'Value missing\nfrom a dropdown?', w=220)
box('req', 820, 2075, 'Request a missing value\nfield + value + reason\n(placement and creative forms)', 'both', w=300)
box('p2', 420, 2190, 'Placement saved\nPlacement ID: pl + YYYYMM + 001', 'system', w=290)
link('t2', 'b', 'p1', 't')
link('p1', 'b', 'vmiss', 't')
link('vmiss', 'r', 'req', 'l', label='Yes', at=(536, 2067))
link('vmiss', 'b', 'p2', 't', label='No', at=(430, 2136))

# step 4: UTM
sub(1090, 2160, 'STEP 4 · UTM', 300)
box('u1', 1090, 2235, 'UTM Generator\npick a tactic (one link per tactic)', 'both', w=290)
box('u2', 1090, 2335, 'utm_medium · utm_campaign · utm_term\n· utm_content (usct + YYYYMM + NNN)', 'output', w=390)
box('u3', 1090, 2425 - 10, 'Copy the tracking URL\n→ content trafficking', 'terminal', w=290)
link('p2', 'r', 'u1', 'l', via=[(700, 2190), (700, 2235)])
link('u1', 'b', 'u2', 't')
link('u2', 'b', 'u3', 't')

# ------------------------------------------------------------------------------------------------ 3. dictionary and templates
section_frame(1310, 430, 520, H - 470)
header(1570, 470, 'DICTIONARY AND TEMPLATES', 480)
X = 1570
box('d1', X, 560, 'Dictionary\nbrowse fields + values, search,\nfilter by use (campaign, tactic,\nplacement, creative, UTM)', 'both', w=300)
box('d2', X, 675, 'Open a field\nfull value table · history log', 'both', w=300)
diamond('dchg', X, 785, 'Need a\nchange?')
box('d3', X, 905, 'Propose a change (+ reason)\nadd / rename / remove a value,\nchange the owner, add a field', 'both', w=300)
diamond('dfield', X, 1030, 'Marketer/Admin\nadding a field?', w=220)
box('ddirect', 1735, 1135, 'Applied directly\nagency + owner\nnotified', 'system', w=170)
box('d4', 1490, 1145, 'Pending change\nPending tab · Approvals ›\nDictionary changes', 'system', w=230)
box('d5', 1490, 1255, 'Marketer/Admin reviews\n(nobody approves\ntheir own change)', 'marketer', w=230)
diamond('dok', 1490, 1370, 'Approve?', w=190)
box('drej', 1735, 1370, 'Rejected\nwith a comment', 'marketer', w=170)
box('d6', 1490, 1480, 'Applied: the value shows\nin every dropdown', 'system', w=250)
box('d7', 1500, 1590, 'Requester notified ·\nhistory log updated', 'system', w=300)
link('d1', 'b', 'd2', 't')
link('d2', 'b', 'dchg', 't')
link('dchg', 'b', 'd3', 't', label='Yes', at=(1580, 845))
arrow([(1675, 785), (1760, 785)], label='No: just browse', at=(1684, 777))
link('d3', 'b', 'dfield', 't')
link('dfield', 'r', 'ddirect', 't', via=[(1735, 1030)], label='Yes', at=(1690, 1020))
link('dfield', 'b', 'd4', 't', via=[(X, 1095), (1490, 1095)], label='No', at=(1580, 1086))
link('d4', 'b', 'd5', 't')
link('d5', 'b', 'dok', 't')
link('dok', 'r', 'drej', 'l', label='No', at=(1592, 1362))
link('dok', 'b', 'd6', 't', label='Yes', at=(1500, 1433))
link('d6', 'b', 'd7', 't', via=[(1490, 1530), (1500, 1530)])
link('drej', 'b', 'd7', 'r', via=[(1735, 1580)])
arrow([(1735, 1162), (1735, 1185), (1800, 1185), (1800, 1602), (1650, 1602)], dashed=True)
# requests from the placement / creative forms
arrow([(970, 2075), (1298, 2075), (1298, 1145), (1375, 1145)], dashed=True, color='#8b5cf6', label='request goes to dictionary approval', at=(985, 2066))

# PLD template
sub(X, 1665, 'PLD DATA TEMPLATE (TEMPLATES TAB)', 460)
box('t_1', X, 1745, 'Templates tab\nfixed columns from the PLD template', 'both', w=320)
box('t_2', X, 1850, 'Example column picked from the\ndictionary · brand locked to the\nactive brand · unfilled picks highlighted', 'system', w=320)
diamond('tcust', X, 1975, 'Need a\ncustom field?')
box('t_3', 1740, 2085, 'Add custom field\nattribute + example\n(inline row)', 'both', w=170)
box('t_4', 1490, 2095, 'Vendor name:\n"Agency"', 'system', w=170)
box('t_5', X, 2215, 'Download Excel\n(PLD Data template)', 'output', w=300)
box('t_6', X, 2325, 'Shared with the vendor', 'terminal', w=280)
link('t_1', 'b', 't_2', 't')
link('t_2', 'b', 'tcust', 't')
link('tcust', 'r', 't_3', 't', via=[(1740, 1975)], label='Yes', at=(1680, 1965))
link('tcust', 'b', 't_4', 't', via=[(X, 2040), (1490, 2040)], label='No', at=(1580, 2034))
link('t_3', 'b', 't_5', 'r', via=[(1740, 2215)])
link('t_4', 'b', 't_5', 'l', via=[(1490, 2215)])
link('t_5', 'b', 't_6', 't')

# ------------------------------------------------------------------------------------------------ 4. other areas
section_frame(1854, 430, W - 1878, H - 470)
CX = 2035
header(CX, 470, 'OTHER AREAS', 330)
sub(CX, 530, 'BRAND TAGGING STRATEGY', 320)
box('b1', CX, 610, 'Summary\nchannel-wise taxonomy\nand tagging tables', 'both', w=300)
sub(CX, 700, 'CONTENT TAGGING / MAPPING', 320)
box('m1', CX, 780, 'Content MDM\nasset metadata from VVPM;\nsearch + filter every column', 'both', w=300)
box('m2', CX, 890, 'Journey Metadata\ndata used across channels;\nsearch + filter every column', 'both', w=300)
box('m3', CX, 1000, 'IVA\nslides: topic + subtopic (locked),\nkey message, CRM value, status', 'both', w=300)
box('m4', CX, 1110, 'HVA\nHVA ID, element, topic,\nsubtopic, page URL, status', 'both', w=300)
link('m1', 'b', 'm2', 't')
link('m2', 'b', 'm3', 't')
link('m3', 'b', 'm4', 't')
sub(CX, 1205, 'WHO CAN DO WHAT', 320)
box('r1', CX, 1300, 'Agency: create + edit campaigns,\ntactics, placements, creatives;\ncampaigns need approval; propose\ndictionary changes', 'agency', w=300)
box('r2', CX, 1420, 'Marketer/Admin: everything the\nagency can, auto-approved; reviews\ncampaigns and dictionary changes\n(Approvals page)', 'marketer', w=300)
box('r3', CX, 1530, 'No approval at all for tactics,\nplacements, creatives or UTMs', 'note', w=300)
sub(CX, 1625, 'SYSTEM IDS', 320)
box('ids', CX, 1730, 'Campaign   cp202612001\nTactic     TACT-2026-0201\nPlacement  pl202612001\nCreative   cr202612001\nutm_content  usct202612201', 'note', w=300)
sub(CX, 1840, 'HIERARCHY', 320)
box('hier', CX, 1945, 'Campaign → Tactic → Placement\nmany tactics per campaign;\ntactics ↔ placements many-to-many\ncreatives: global, many per tactic\nUTM: one per tactic', 'note', w=300)

# ------------------------------------------------------------------------------------------------ write
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
       f'font-family="Segoe UI, Inter, Arial, sans-serif">'
       '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">'
       '<path d="M 0 0 L 10 5 L 0 10 z" fill="#475569"/></marker></defs>'
       + ''.join(parts) + '</svg>')
os.makedirs('docs', exist_ok=True)
with open(OUT_SVG, 'w', encoding='utf-8') as f:
    f.write(svg)
print('wrote', OUT_SVG)

# PNG with headless Chrome (installed on this machine); the page is exactly the SVG's size
chrome = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
if os.path.exists(chrome):
    url = 'file:///' + os.path.abspath(OUT_SVG).replace('\\', '/')
    subprocess.run([chrome, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1.5',
                    f'--window-size={W},{H}', f'--screenshot={os.path.abspath(OUT_PNG)}', url],
                   check=False, capture_output=True, timeout=120)
    print('wrote', OUT_PNG if os.path.exists(OUT_PNG) else '(PNG failed)')
