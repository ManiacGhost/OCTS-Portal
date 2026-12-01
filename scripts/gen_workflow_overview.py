"""Draw a high-level overview of the Tagging360 (DCTM) portal workflow: docs/portal-workflow-overview.svg + .png.

The detailed version (every decision and rule) is scripts/gen_workflow_diagram.py. Run from the project root:
    python scripts/gen_workflow_overview.py
"""
import os
import subprocess
from html import escape

W, H = 1900, 1060
OUT_SVG = 'docs/portal-workflow-overview.svg'
OUT_PNG = 'docs/portal-workflow-overview.png'

C = {
    'navy': '#1e3a6e', 'ink': '#0f172a', 'muted': '#475569', 'line': '#64748b',
    'agency': ('#e8f0fe', '#3b6fd8'), 'marketer': ('#f3e8ff', '#8b5cf6'), 'both': ('#ffffff', '#94a3b8'),
    'step': ('#ffffff', '#1e3a6e'), 'done': ('#e9f9f1', '#10b981'), 'decision': ('#fff4dc', '#f59e0b'),
    'support': ('#f8fafc', '#cbd5e1'),
}
P = []


def txt(cx, cy, lines, size=15, weight=600, color=C['ink'], first_bold=True, gap=20):
    top = cy - (len(lines) - 1) * gap / 2
    out = []
    for i, ln in enumerate(lines):
        w = 800 if (i == 0 and first_bold) else weight
        s = size + 2 if (i == 0 and first_bold) else size
        c = color if (i == 0 or not first_bold) else C['muted']
        out.append(f'<text x="{cx}" y="{top + i * gap:.1f}" text-anchor="middle" dominant-baseline="middle" '
                   f'font-size="{s}" font-weight="{w}" fill="{c}">{escape(ln)}</text>')
    P.extend(out)


def card(cx, cy, w, h, lines, kind='step', num=None, r=16):
    fill, stroke = C[kind]
    P.append(f'<rect x="{cx-w/2}" y="{cy-h/2}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
    if num is not None:
        P.append(f'<circle cx="{cx-w/2+26}" cy="{cy-h/2+26}" r="15" fill="{C["navy"]}"/>')
        P.append(f'<text x="{cx-w/2+26}" y="{cy-h/2+27}" text-anchor="middle" dominant-baseline="middle" font-size="15" font-weight="800" fill="#fff">{num}</text>')
    txt(cx, cy, lines)


def diamond(cx, cy, w, h, lines):
    fill, stroke = C['decision']
    P.append(f'<polygon points="{cx},{cy-h/2} {cx+w/2},{cy} {cx},{cy+h/2} {cx-w/2},{cy}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
    txt(cx, cy, lines, size=14, first_bold=False, weight=800, color='#6b3d00')


def arrow(pts, label=None, at=None, dashed=False, color=None):
    color = color or C['line']
    d = 'M ' + ' L '.join(f'{x} {y}' for x, y in pts)
    P.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="2.4"{" stroke-dasharray=\"8 6\"" if dashed else ""} marker-end="url(#a)"/>')
    if label:
        x, y = at
        P.append(f'<text x="{x}" y="{y}" text-anchor="middle" font-size="13.5" font-weight="800" fill="#b45309">{escape(label)}</text>')


def pill(cx, cy, w, h, text):
    P.append(f'<rect x="{cx-w/2}" y="{cy-h/2}" width="{w}" height="{h}" rx="{h/2}" fill="{C["navy"]}"/>')
    P.append(f'<text x="{cx}" y="{cy+1}" text-anchor="middle" dominant-baseline="middle" font-size="16" font-weight="800" fill="#fff">{escape(text)}</text>')


# ---------------------------------------------------------------- page
P.append(f'<rect width="{W}" height="{H}" fill="#f4f7fb"/>')
P.append('<text x="50" y="62" font-size="34" font-weight="800" fill="#0f2a5c">Tagging360 (DCTM) · How the portal works</text>')
P.append('<text x="50" y="96" font-size="17" fill="#475569">From sign-in to ready-to-use tracking links, with the shared dictionary behind every dropdown</text>')

# who uses it
P.append('<text x="50" y="160" font-size="14" font-weight="800" letter-spacing="1.5" fill="#64748b">WHO USES IT</text>')
card(300, 225, 470, 92, ['Agency', 'builds campaigns, tactics and placements;', 'campaigns go to the Marketer/Admin for approval'], 'agency', r=14)
card(800, 225, 470, 92, ['Marketer/Admin', 'does everything the agency does, approves', 'campaigns and dictionary changes'], 'marketer', r=14)
pill(1150 + 60, 225, 200, 54, 'Sign in')
arrow([(1310, 225), (1360, 225)])
card(1480, 225, 230, 80, ['Pick the brand', 'Yescarta or Tecartus'], 'both', r=14)
arrow([(1595, 225), (1645, 225)])
card(1755, 225, 210, 80, ['Home', 'tiles + sidebar'], 'both', r=14)
arrow([(1035, 225), (1110, 225)])
P.append('<text x="1072" y="212" text-anchor="middle" font-size="12" font-weight="700" fill="#64748b">both roles</text>')

# ---------------------------------------------------------------- the main flow
P.append(f'<rect x="30" y="300" width="{W-60}" height="420" rx="22" fill="#ffffff" stroke="#d5deeb" stroke-width="1.5"/>')
P.append('<text x="60" y="338" font-size="14" font-weight="800" letter-spacing="1.5" fill="#64748b">THE CAMPAIGN FLOW</text>')
Y = 470
card(210, Y, 270, 150, ['Create a campaign', 'name built from the approved', 'formula, values from the', 'dictionary'], num=1)
diamond(470, Y, 180, 150, ['Approved?'])
card(470, Y + 160, 300, 84, ['Agency campaign', 'the Marketer/Admin approves it', 'or sends it back to fix'], 'agency', r=12)
card(740, Y, 260, 150, ['Add tactics', 'channel, publisher and', 'creatives (no approval)'], num=2)
card(1060, Y, 280, 150, ['Add placements', 'linked to one or more', 'tactics (no approval)'], num=3)
card(1380, Y, 260, 150, ['Generate UTMs', 'one tracking link', 'per tactic'], num=4)
card(1690, Y, 260, 150, ['Tracking links', 'ready for content', 'trafficking'], 'done')
arrow([(345, Y), (378, Y)])
arrow([(560, Y), (608, Y)], label='Yes', at=(584, Y - 12))
arrow([(470, Y + 75), (470, Y + 116)], label='Not yet', at=(504, Y + 100))
arrow([(320, Y + 160), (210, Y + 160), (210, Y + 77)])
P.append(f'<text x="265" y="{Y+150}" text-anchor="middle" font-size="12" font-weight="700" fill="#64748b">fix and resubmit</text>')
arrow([(870, Y), (918, Y)])
arrow([(1200, Y), (1248, Y)])
arrow([(1510, Y), (1558, Y)])
P.append(f'<text x="470" y="{Y-92}" text-anchor="middle" font-size="12.5" fill="#64748b">Marketer/Admin\'s own campaigns</text>')
P.append(f'<text x="470" y="{Y-76}" text-anchor="middle" font-size="12.5" fill="#64748b">are approved straight away</text>')
P.append(f'<text x="{W/2+150}" y="700" text-anchor="middle" font-size="14" fill="#475569">Every campaign, tactic and placement can be viewed, edited, cloned or deleted any time from the Campaign Listing.</text>')

# ---------------------------------------------------------------- supporting features
P.append('<text x="60" y="770" font-size="14" font-weight="800" letter-spacing="1.5" fill="#64748b">BEHIND THE SCENES AND ALONGSIDE</text>')
SY = 920
items = [
    (250, ['Creatives', 'made once, added to', 'as many tactics as needed']),
    (680, ['Dictionary', 'the approved values behind every', 'dropdown; changes are requested', 'and approved by the Marketer/Admin']),
    (1110, ['PLD Data template', 'example values from the dictionary,', 'download as Excel for the vendor']),
    (1540, ['Content tagging and strategy', 'Content MDM, Journey Metadata,', 'IVA, HVA, Brand Tagging Strategy']),
]
for cx, lines in items:
    card(cx, SY, 390, 150, lines, 'support', r=16)
# how they connect to the flow
arrow([(250, SY - 75), (250, 800), (740, 800), (740, Y + 77)], dashed=True, color='#94a3b8')
P.append(f'<text x="500" y="792" text-anchor="middle" font-size="12.5" font-weight="700" fill="#64748b">added to tactics</text>')
arrow([(680, SY - 75), (680, 722)], dashed=True, color='#94a3b8')
P.append(f'<text x="690" y="760" font-size="12.5" font-weight="700" fill="#64748b">values for every form</text>')

P.append(f'<text x="{W/2}" y="{H-28}" text-anchor="middle" font-size="13" fill="#94a3b8">Hierarchy: Campaign → Tactic → Placement · creatives can go on any tactic · one UTM link per tactic</text>')

svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Segoe UI, Inter, Arial, sans-serif">'
       '<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
       '<path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b"/></marker></defs>' + ''.join(P) + '</svg>')
os.makedirs('docs', exist_ok=True)
open(OUT_SVG, 'w', encoding='utf-8').write(svg)
print('wrote', OUT_SVG)
chrome = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
if os.path.exists(chrome):
    url = 'file:///' + os.path.abspath(OUT_SVG).replace('\\', '/')
    subprocess.run([chrome, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1.5',
                    f'--window-size={W},{H}', f'--screenshot={os.path.abspath(OUT_PNG)}', url], capture_output=True, timeout=120)
    print('wrote', OUT_PNG if os.path.exists(OUT_PNG) else '(PNG failed)')
