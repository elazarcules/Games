#!/usr/bin/env python3
"""design/tokens.css is the only place for design values. This check fails if a page or component has its own.
Run before every push:  python3 mabat-pro/design/check.py"""
import re, sys, pathlib
D = pathlib.Path(__file__).resolve().parent; A = D.parent; bad = []
tok = (D/'tokens.css').read_text()
T = dict(re.findall(r'--([\w-]+):\s*([^;]+);', tok.split('@media')[0]))
RULES = [('colour', r'#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\('),
         ('type size', r'font-size:\s*[\d.]+(?:rem|px)|font:[^;}]*?\s[\d.]+(?:rem|px)'),
         ('typeface', r'font-family:\s*(?!var\(|inherit)'),
         ('corner', r'border(?:-\w+)*-radius:[^;}]*\d(?:px|rem|%)'),
         ('space', r'(?:^|[;{])(?:margin|padding|gap|row-gap|column-gap)[\w-]*:[^;}]*?(?<![\w.-])(?:[4-9]|\d{2,})px'),
         ('space', r'(?:^|[;{])(?:margin|padding|gap)[\w-]*:[^;}]*?(?<![\w.-])[\d.]+rem'),
         ('layer', r'z-index:\s*[1-9]')]
for f in sorted(D.glob('*.css')):
    if f.name in ('tokens.css', 'fonts.css'): continue
    css = re.sub(r'/\*.*?\*/', lambda m: re.sub(r'[^\n]', ' ', m.group(0)), f.read_text(), flags=re.S)
    for n, line in enumerate(css.split('\n'), 1):
        line = re.sub(r"url\([^)]*\)", '', line)
        for name, rx in RULES:
            for m in re.finditer(rx, line): bad.append(f'design/{f.name}:{n} {name}: {line[max(0,m.start()-30):m.end()+20].strip()}')
    for v in set(re.findall(r'var\(--([\w-]+)\)', css)):
        if v not in T and not re.search(r'--' + v + r'\s*:', css) and not any(('--' + v) in p.read_text() for p in A.glob('**/*.html')): bad.append(f'design/{f.name} unknown token --{v}')
for p in (A/'index.html', A/'install/index.html', A/'admin/index.html'):
    s = p.read_text(); rel = p.relative_to(A)
    if 'design/tokens.css' not in s: bad.append(f'{rel} does not load tokens.css')
    if re.search(r'<style>', s[:s.index('</head>')]): bad.append(f'{rel} has a <style> of its own')
    m = re.search(r'name="theme-color" content="([^"]+)"', s)
    if m and m.group(1).lower() != T['bg'].lower(): bad.append(f'{rel} theme-color differs from --bg')
    for n, line in enumerate(s.split('\n'), 1):
        if 'theme-color' in line or 'class="qr"' in line or re.search(r"viewBox=\"0 0 300 300\"|gardenSVG|M\$\{x\} \$\{y\}v|cols=\[|<rect width=\"300\"|<!DOCTYPE html><html", line): continue   # pictures (artwork), and a file for download
        for c in re.findall(r"(?<![&\w])#[0-9a-fA-F]{6}\b", line): bad.append(f'{rel}:{n} colour {c}: {line.strip()[:70]}')
mf = (A/'manifest.webmanifest').read_text()
for k in ('background_color', 'theme_color'):
    if re.search(rf'"{k}":\s*"([^"]+)"', mf).group(1).lower() != T['bg'].lower(): bad.append(f'manifest {k} differs from --bg')
print('\n'.join(bad) if bad else f'OK: {len(T)} tokens, one source, 3 pages'); sys.exit(bool(bad))
