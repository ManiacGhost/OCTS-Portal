"""Shared drawing kit for the docs/ flowcharts (boxes, diamonds, panels, arrows, legend; SVG + PNG via Chrome)."""
import os
import subprocess
from html import escape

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
    def _text(self, cx, cy, text, color, size=16, weight=500, bold_first=False):
        lines = text.split('\n')
        top = cy - (len(lines) - 1) * LINE / 2
        out = [f'<text text-anchor="middle" dominant-baseline="middle" font-size="{size}" fill="{color}">']
        for i, ln in enumerate(lines):
            w = 700 if (i == 0 and len(lines) > 1 and (weight == 500 or bold_first)) else weight
            out.append(f'<tspan x="{cx}" y="{top + i * LINE:.1f}" font-weight="{w}">{escape(ln)}</tspan>')
        out.append('</text>')
        self.p.append(''.join(out))

    def box(self, key, cx, cy, text, kind='both', w=240, bold_first=False):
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
            self._text(cx, cy, text, tc, size=14.5, weight=400, bold_first=bold_first)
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

    def save(self, name, out_dir='docs/workflow'):
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" viewBox="0 0 {self.w} {self.h}" '
               f'font-family="Segoe UI, Inter, Arial, sans-serif">'
               '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
               '<path d="M 0 0 L 10 5 L 0 10 z" fill="#475569"/></marker></defs>' + ''.join(self.p) + '</svg>')
        os.makedirs(out_dir, exist_ok=True)
        svg_path = os.path.abspath(f'{out_dir}/{name}.svg')
        png_path = os.path.abspath(f'{out_dir}/{name}.png')
        with open(svg_path, 'w', encoding='utf-8') as f:
            f.write(svg)
        if os.path.exists(CHROME):
            subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
                            f'--window-size={self.w},{self.h}', f'--screenshot={png_path}', 'file:///' + svg_path.replace('\\', '/')],
                           check=False, capture_output=True, timeout=120)
        print('wrote', png_path if os.path.exists(png_path) else svg_path)
