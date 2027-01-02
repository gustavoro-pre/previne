import re
W='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
def g(e,p):
    x=e.find(p.replace('w:',W)) if e is not None else None
    return x
def v(e): return e.get(W+'val') if e is not None else None
def rom(n):
    r=''
    for a,b in [(10,'x'),(9,'ix'),(5,'v'),(4,'iv'),(1,'i')]:
        while n>=a: r+=b; n-=a
    return r
class Num:
    def __init__(s,num,sty):
        s.abs={}; s.nums={}; s.sty={}; s.cnt={}; s.over=set()
        if num is not None:
            for a in num.findall(W+'abstractNum'):
                s.abs[a.get(W+'abstractNumId')]={int(l.get(W+'ilvl')):dict(start=int(v(g(l,'w:start')) or 1),fmt=v(g(l,'w:numFmt')) or 'decimal',txt=v(g(l,'w:lvlText')) or '',sty=v(g(l,'w:pStyle'))) for l in a.findall(W+'lvl')}
            for n in num.findall(W+'num'):
                ov={int(o.get(W+'ilvl')):v(g(o,'w:startOverride')) for o in n.findall(W+'lvlOverride')}
                s.nums[n.get(W+'numId')]=(v(g(n,'w:abstractNumId')),ov)
        for t in (sty.findall(W+'style') if sty is not None else []):
            np=g(t,'w:pPr/w:numPr'); s.sty[t.get(W+'styleId')]=(v(g(t,'w:basedOn')),v(g(np,'w:numId')) if np is not None else None,v(g(np,'w:ilvl')) if np is not None else None)
    def ref(s,p):
        np=g(p,'w:pPr/w:numPr'); st=v(g(p,'w:pPr/w:pStyle')); nid=lv=None
        if np is not None: nid=v(g(np,'w:numId')); lv=v(g(np,'w:ilvl'))
        k=0
        while st in s.sty and k<12 and (nid is None or lv is None):
            b,a,c=s.sty[st]
            if nid is None and a is not None: nid=a
            if lv is None and c is not None: lv=c
            st=b; k+=1
        if nid in(None,'0') or nid not in s.nums: return None
        a=s.nums[nid][0]; lv=int(lv or 0)
        if np is None or g(np,'w:ilvl') is None:
            st=v(g(p,'w:pPr/w:pStyle'))
            for l,d in s.abs.get(a,{}).items():
                if d['sty'] and d['sty']==st: lv=l
        return nid,a,lv
    def label(s,p):
        r=s.ref(p)
        if not r: return None
        nid,a,lv=r; L=s.abs.get(a,{}); d=L.get(lv)
        if not d: return None
        c=s.cnt.setdefault(a,{}); ov=s.nums[nid][1]
        for l,o in ov.items():
            if o and (nid,l) not in s.over: s.over.add((nid,l)); c.pop(l,None); s.abs[a][l]=dict(L.get(l,d),start=int(o))
        c[lv]=c[lv]+1 if lv in c else s.abs[a][lv]['start']
        for l in [x for x in c if x>lv]: del c[l]
        if d['fmt']=='bullet': return dict(a=a,lv=lv,bullet=True,txt='')
        def f(m):
            l=int(m[1])-1; n=c.get(l,L.get(l,d)['start']); c.setdefault(l,n); ff=L.get(l,d)['fmt']
            return {'lowerLetter':chr(96+(n-1)%26+1),'upperLetter':chr(64+(n-1)%26+1),'lowerRoman':rom(n),'upperRoman':rom(n).upper(),'decimalZero':f'{n:02d}'}.get(ff,str(n))
        return dict(a=a,lv=lv,bullet=False,txt=re.sub(r'%(\d)',f,d['txt']),multi='%2' in d['txt'],fmt=d['fmt'])
