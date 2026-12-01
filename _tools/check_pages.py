# 公開前の機械チェック(app/で実行: python _tools/check_pages.py)。2026-12-02、改善ループで追加。
# 1. FAQPageのJSON-LDの回答文が本文(タグを外した文)に一字一句あるか、回答文にHTMLタグが入っていないか
# 2. JSON-LDのdateModifiedがsitemap.xmlのlastmodと同じか
# 3. 同じページのdateModifiedが全部同じ日か
# どれかに当たれば一覧を出して終了コード1。
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sitemap = (ROOT / 'sitemap.xml').read_text(encoding='utf-8')
BASE = 'https://uuhai0625.github.io/side-hustle-calculators/'
lastmod = {m.group(1)[len(BASE):].strip('/'): m.group(2)
           for m in re.finditer(r'<loc>([^<]+)</loc>\s*<lastmod>([^<]+)</lastmod>', sitemap)}

errors = []
for page in sorted(ROOT.glob('*/index.html')) + [ROOT / 'index.html']:
    slug = '' if page.parent == ROOT else page.parent.name
    s = page.read_text(encoding='utf-8')
    body = html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'<script\b.*?</script>', '', s, flags=re.S)))
    dates = set()
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', s, re.S):
        try:
            data = json.loads(m.group(1))
        except json.JSONDecodeError as e:
            errors.append(f'{slug or "/"}: JSON-LDが読めない({e})')
            continue
        if data.get('dateModified'):
            dates.add(data['dateModified'])
        if data.get('@type') == 'FAQPage':
            for q in data.get('mainEntity', []):
                text = q['acceptedAnswer']['text']
                if '<' in text:
                    errors.append(f'{slug or "/"}: FAQの回答にHTMLタグ「{q["name"]}」')
                if text not in body:
                    errors.append(f'{slug or "/"}: FAQの回答が本文と違う「{q["name"]}」')
                if q['name'] not in body:
                    errors.append(f'{slug or "/"}: FAQの質問が本文にない「{q["name"]}」')
    if len(dates) > 1:
        errors.append(f'{slug or "/"}: dateModifiedが複数 {sorted(dates)}')
    if dates and slug in lastmod and lastmod[slug] not in dates:
        errors.append(f'{slug or "/"}: dateModified {sorted(dates)} とsitemapのlastmod {lastmod[slug]} が違う')
    if slug not in lastmod:
        errors.append(f'{slug or "/"}: sitemap.xmlに載っていない')

if errors:
    print('\n'.join(errors))
    sys.exit(1)
print('OK: FAQ・dateModified・sitemapの食い違いなし')
