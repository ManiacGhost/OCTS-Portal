"""Draw how a campaign travels from Tagging360 to the ads running: docs/trafficking-flow.svg + .png.

Run from the project root:  python scripts/gen_trafficking_flow.py
"""
import os
import subprocess
from html import escape

W, H = 1900, 860
OUT_SVG = 'docs/trafficking-flow.svg'
OUT_PNG = 'docs/trafficking-flow.png'
P = []

KIND = {
    'portal': ('#1e3a6e', '#1e3a6e', '#ffffff', '#c7d6f2'),
    'tool': ('#ffffff', '#1e3a6e', '#0f172a', '#475569'),
    'done': ('#e9f9f1', '#10b981', '#064e3b', '#065f46'),
    'measure': ('#fff8e6', '#f59e0b', '#6b3d00', '#8a5a12'),
}


def node(cx, cy, w, h, title, lines, kind='tool', who=None, num=None):
    fill, stroke, tc, sc = KIND[kind]
    P.append(f'<rect x="{cx-w/2}" y="{cy-h/2}" width="{w}" height="{h}" rx="18" fill="{fill}" stroke="{stroke}" stroke-width="2.4"/>')
    top = cy - (len(lines)) * 10 - 4
    P.append(f'<text x="{cx}" y="{top}" text-anchor="middle" dominant-baseline="middle" font-size="21" font-weight="800" fill="{tc}">{escape(title)}</text>')
    for i, ln in enumerate(lines):
        P.append(f'<text x="{cx}" y="{top + 28 + i*20}" text-anchor="middle" dominant-baseline="middle" font-size="14" fill="{sc}">{escape(ln)}</text>')
    if num is not None:
        P.append(f'<circle cx="{cx-w/2+4}" cy="{cy-h/2+4}" r="17" fill="#f59e0b" stroke="#fff" stroke-width="3"/>')
        P.append(f'<text x="{cx-w/2+4}" y="{cy-h/2+5}" text-anchor="middle" dominant-baseline="middle" font-size="16" font-weight="800" fill="#fff">{num}</text>')
    if who:
        P.append(f'<rect x="{cx-w/2+16}" y="{cy+h/2+10}" width="{w-32}" height="26" rx="13" fill="#e2e8f0"/>')
        P.append(f'<text x="{cx}" y="{cy+h/2+24}" text-anchor="middle" dominant-baseline="middle" font-size="12.5" font-weight="700" fill="#334155">{escape(who)}</text>')


def arrow(pts, label_lines=None, at=None, color='#1e3a6e', dashed=False, width=3):
    d = 'M ' + ' L '.join(f'{x} {y}' for x, y in pts)
    dash = ' stroke-dasharray="9 7"' if dashed else ''
    mk = 'aM' if color == '#f59e0b' else 'a'
    P.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}"{dash} marker-end="url(#{mk})"/>')
    if label_lines:
        x, y = at
        for i, ln in enumerate(label_lines):
            bold = i == 0
            P.append(f'<text x="{x}" y="{y + i*18}" text-anchor="middle" font-size="{14 if bold else 12.5}" font-weight="{800 if bold else 500}" '
                     f'fill="{color if bold else "#475569"}" paint-order="stroke" stroke="#f4f7fb" stroke-width="5">{escape(ln)}</text>')


P.append(f'<rect width="{W}" height="{H}" fill="#f4f7fb"/>')
P.append('<text x="50" y="60" font-size="32" font-weight="800" fill="#0f2a5c">From Tagging360 to a live ad</text>')
P.append('<text x="50" y="94" font-size="16.5" fill="#475569">What travels between each step (on the arrows) and who does it (under each box)</text>')

# ------------------------------------------------------------------ the main line
Y = 300
node(190, Y, 290, 150, 'Tagging360', ['campaign → tactic → placement', 'creatives · UTM links', 'approved names'], 'portal', who='Agency builds · Brand approves', num=1)
node(700, Y, 270, 150, 'CM360', ['ad server: hosts the ads,', 'makes the ad tags,', 'counts views + clicks'], who='Agency ad ops', num=2)
node(1180, Y, 270, 150, 'DSP', ['DeepIntent, The Trade Desk,', 'DV360…: picks the audience,', 'bids, spends the budget'], who='Agency media team', num=3)
node(1650, Y, 280, 150, 'Ad shown', ['on publisher sites and', 'apps, to the chosen', 'HCPs / patients'], 'done', num=4)

arrow([(335, Y), (565, Y)], ['Bulk export (.xlsx)', 'CM360 bulk-upload sheet:', 'names, placements, creatives,', 'UTM click-through links'], at=(450, Y - 92))
arrow([(835, Y), (1045, Y)], ['Ad tags', 'tag sheet loaded into the DSP', '(DV360: direct account link)'], at=(940, Y - 74))
arrow([(1315, Y), (1510, Y)], ['Live bidding', 'wins ad slots and', 'serves the CM360 tag'], at=(1412, Y - 74))

# direct publishers: tags go straight from CM360
node(1180, Y + 250, 270, 100, 'Direct publishers', ['Medscape, Doximity…', 'run the tag on their site'], who='Publisher', num=None)
arrow([(700, Y + 75), (700, Y + 250), (1045, Y + 250)], ['Ad tags by email', '(direct buys, no DSP)'], at=(870, Y + 230))
arrow([(1315, Y + 250), (1650, Y + 250), (1650, Y + 77)])

# ------------------------------------------------------------------ measurement back
MY = 720
node(1650, MY, 280, 100, 'Kite website', ['the click lands here', 'with its UTM tags'], 'measure')
node(1180, MY, 270, 100, 'Google Analytics', ['reads the UTMs: which', 'ad brought each visit'], 'measure', who='Brand / agency reporting')
arrow([(1790, Y + 40), (1840, Y + 40), (1840, MY), (1792, MY)], color='#f59e0b')
P.append(f'<text x="1850" y="{(Y+MY)/2}" font-size="14" font-weight="800" fill="#b45309" transform="rotate(90 1850 {(Y+MY)/2})" text-anchor="middle">Click → UTM tracking link</text>')
arrow([(1510, MY), (1317, MY)], ['UTM data'], at=(1413, MY - 12), color='#f59e0b')
arrow([(1560, Y + 75), (1560, Y + 160), (900, Y + 160), (900, Y + 50), (837, Y + 50)], ['View + click counts', '(the tag reports back to CM360)'], at=(1230, Y + 150), color='#f59e0b', dashed=True)

# footer
P.append(f'<text x="50" y="{H-28}" font-size="13.5" fill="#64748b">Tagging360 names everything and makes the UTM links · CM360 turns it into ad tags and counts every view and click · '
         f'the DSP (or publisher) shows the ad · Google Analytics sees the visits through the UTMs</text>')

svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Segoe UI, Inter, Arial, sans-serif">'
       '<defs>'
       '<marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#1e3a6e"/></marker>'
       '<marker id="aM" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#f59e0b"/></marker>'
       '</defs>' + ''.join(P) + '</svg>')
os.makedirs('docs', exist_ok=True)
open(OUT_SVG, 'w', encoding='utf-8').write(svg)
print('wrote', OUT_SVG)
chrome = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
if os.path.exists(chrome):
    url = 'file:///' + os.path.abspath(OUT_SVG).replace('\\', '/')
    subprocess.run([chrome, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1.5',
                    f'--window-size={W},{H}', f'--screenshot={os.path.abspath(OUT_PNG)}', url], capture_output=True, timeout=120)
    print('wrote', OUT_PNG if os.path.exists(OUT_PNG) else '(PNG failed)')
