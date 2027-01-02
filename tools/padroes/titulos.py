import re,unicodedata
from lxml import etree
W='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
MC='{http://schemas.openxmlformats.org/markup-compatibility/2006}'
def t(e):
    return re.sub(r'\s+',' ',''.join((k.text or '') if k.tag==W+'t' else ' ' for k in e.iter(W+'t',W+'tab',W+'br') if not any(a.tag==MC+'Fallback' for a in k.iterancestors()))).strip()
def norm(s):
    s=unicodedata.normalize('NFD',s.upper()); s=''.join(c for c in s if not unicodedata.combining(c))
    s=re.sub(r'^[\s\dªº.\-–)•]+','',s); s=re.sub(r'\(\s*(S|IS|EPI|EPIS|EPI.S)\s*\)',r'(\1)',s); return re.sub(r'[\s:.;]+$','',re.sub(r'\s+',' ',s))
def flat(b):
    for e in b:
        if e.tag==W+'sdt':
            c=e.find(W+'sdtContent')
            if c is not None: yield from flat(c)
        else: yield e
