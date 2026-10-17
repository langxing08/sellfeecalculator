#!/usr/bin/env python3
"""One-off port: design-mocks/*.html -> src/pages/*.html (body fragments only).
Applies: link rewrites to trailing-slash routes, mock banner/note removal,
{{SITE_*}} placeholder resolution to production values."""
import re, pathlib

MOCKS = pathlib.Path('/root/.hermes/mo/ebay-fee-calculator/design-mocks')
OUT = pathlib.Path('/root/projects/sellfeecalculator/src/pages')
OUT.mkdir(parents=True, exist_ok=True)

LINKMAP = {
    'home.html': '/',
    'ebay-fee-calculator.html': '/ebay-fee-calculator/',
    'compare.html': '/compare/',
    'ebay-1099-k.html': '/ebay-1099-k/',
    'ebay-spreadsheet-template.html': '/ebay-spreadsheet-template/',
    'methodology.html': '/methodology/',
    'changelog.html': '/changelog/',
    'calculator-generic.html': '/ebay-profit-calculator/',  # default; per-page fixups after
}

CJK = re.compile(r'[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]')

def extract_main(html):
    m = re.search(r'<main class="wrap"[^>]*>(.*?)</main>', html, re.S)
    return m.group(1)

def strip_cjk_notes(body):
    # remove HTML comments containing CJK
    body = re.sub(r'<!--.*?-->', '', body, flags=re.S)
    # remove <span class="note">…</span> whose text contains CJK
    def note_repl(m):
        return '' if CJK.search(m.group(1)) else m.group(0)
    body = re.sub(r'<span class="note">(.*?)</span>', note_repl, body, flags=re.S)
    # remove leftover mock-only annotation spans (promo-tag with CJK)
    body = re.sub(r'<span class="promo-tag">[^<]*[\u4e00-\u9fff][^<]*</span>\s*', '', body)
    return body

def rewrite_links(body):
    for k, v in LINKMAP.items():
        body = body.replace(f'"{k}"', f'"{v}"')
        body = body.replace(f"'{k}'", f"'{v}'")
    return body

def clean(html):
    body = extract_main(html)
    body = strip_cjk_notes(body)
    body = rewrite_links(body)
    body = body.replace('{{SITE_NAME}}', 'SellFee Calculator').replace('{{SITE_DOMAIN}}', 'sellfeecalculator.com')
    body = re.sub(r'class="ad-slot mock-on"', 'class="ad-slot"', body)
    body = re.sub(r'>AD SLOT reserved[^<]*<', '><', body)
    body = re.sub(r'\n{3,}', '\n\n', body)
    return body.strip() + '\n'

PORTS = {
    'home.html': 'home.html',
    'ebay-fee-calculator-v2.html': 'ebay-fee-calculator.html',
    'ebay-1099-k.html': 'ebay-1099-k.html',
    'compare.html': 'compare.html',
    'ebay-spreadsheet-template.html': 'ebay-spreadsheet-template.html',
    'methodology.html': 'methodology.html',
    'changelog.html': 'changelog.html',
    '404.html': '404.html',
    'calculator-generic.html': '_calculator-generic-raw.html',
}
for src, dst in PORTS.items():
    html = (MOCKS / src).read_text()
    (OUT / dst).write_text(clean(html))
    print('ported', src, '->', dst, len(clean(html)))
