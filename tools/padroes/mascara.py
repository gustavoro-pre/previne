# Passa um padrão (.docx) para a máscara da Previne: capa, cabeçalho, rodapé, títulos, tabelas e histórico de revisões.
# É o conversor usado na conversão dos padrões antigos, agora recebendo os dados por parâmetro. Uso: converte(dados, destino). Chamado por robo.py.
import json,re,zipfile,copy,os
from lxml import etree
from PIL import ImageFont
from titulos import norm,flat
from numeracao import Num,W,g,v
AQUI=os.path.dirname(os.path.abspath(__file__))
SEGURO=etree.XMLParser(resolve_entities=False,no_network=True,huge_tree=False,load_dtd=False)
def ler(b): return etree.fromstring(b,SEGURO)
NS={'w':W[1:-1]}
WP='{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}'
A='{http://schemas.openxmlformats.org/drawingml/2006/main}'
MC='{http://schemas.openxmlformats.org/markup-compatibility/2006}'
R='{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
TW=9972
STD1={'OBJETIVO','OBJETIVOS','REFERENCIA (S)','REFERENCIA(S)','REFERENCIAS','REFERENCIA','DOCUMENTOS DE REFERENCIA','DOCUMENTOS COMPLEMENTARES E/OU REFERENCIAS','DEFINICAO','DEFINICOES','TERMOS E DEFINICOES','RESPONSABILIDADES','SEGURANCA E MEIO AMBIENTE','CUIDADOS ESPECIAIS','SIGLAS / ABREVIATURAS / PICTOGRAMAS','MATERIAIS E EQUIPAMENTOS','ATIVIDADES','ATIVIDADE','ATIVIDADES / DESCRICAO','ACAO CORRETIVA','ACOES CORRETIVAS','ACAO CORRETIVA (S)','ACOES CORRETIVA','INFORMACOES COMPLEMENTARES','ANEXO','ANEXOS','ANEXO(S)','ANEXO (S)','REFERENCIAS FPS E NR','TROCA DE TURNO E DIALOGO DE SEGURANCA (DDS)','PROCEDIMENTO'}
STD2={'EQUIPAMENTOS DE PROTECAO INDIVIDUAL (EPI)','EQUIPAMENTO DE PROTECAO INDIVIDUAL','EQUIPAMENTOS DE PROTECAO INDIVIDUAL','EQUIPAMENTO DE PROTECAO INDIVIDUAL (EPI)','EQUIPAMENTOS DE PROTECA O INDIVIDUAL (EPI)','ASPECTOS DE SEGURANCA','ASPECTO DE SEGURANCA','ASPECTOS AMBIENTAIS','ASPECTO AMBIENTAL','ASPECTOS DE MEIO AMBIENTE','EQUIPAMENTOS DE PROTECAO INDIVIDUAL (EPI) MOTORISTA EXTERNO'}
NAOTIT=re.compile(r'ARCELORMITTAL SUL|^O DESCARTE|^CONHECA AS|^BOTINA|^SEGREGAR|^AMOSTRA DE|^PADRAO ACRS|^ANALISAR|^NA$|^ESPECTROMETRO|^ARGOMETA')
TROCA=[(r'P\s*revine Instala[çc][õo]es El[ée]tricas(\s+Ltda\.?)?|PREVINE INSTALAÇÕES ELÉTRICAS(\s+LTDA\.?)?','PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA'),
 (r'PRADÃO','PADRÃO'),(r'AUQNTE','A QUENTE'),(r'VÁLCULAS','VÁLVULAS'),(r'\bseguraça\b','segurança'),(r'\bmanuteção\b','manutenção'),(r'\bprocedimeto','procedimento'),(r'\bequipamanto','equipamento'),(r'\bautorizacão\b','autorização')]
F={}
def larg(s,pt,b=False):
    k=(pt,b)
    if k not in F: F[k]=ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSans-%s.ttf'%('Bold' if b else 'Regular'),pt*20)
    return F[k].getlength(s)
def T(e):
    return re.sub(r'\s+',' ',''.join((k.text or '') if k.tag==W+'t' else ' ' for k in e.iter(W+'t',W+'tab',W+'br',W+'p') if not any(a.tag==MC+'Fallback' for a in k.iterancestors()))).strip()
def TP(e): # so do proprio paragrafo (sem caixas de texto)
    return re.sub(r'\s+',' ',''.join((k.text or '') if k.tag==W+'t' else ' ' for k in e.iter(W+'t',W+'tab',W+'br') if not any(a.tag in(W+'drawing',W+'pict',W+'object') for a in k.iterancestors()))).strip()
WPN='{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}'
def el(x): return etree.fromstring(f'<x xmlns:w="{W[1:-1]}" xmlns:r="{R[1:-1]}">{x}</x>')[0]
def desenho(e): return any(True for _ in e.iter(W+'drawing',W+'pict',W+'object'))
ORD=['pStyle','keepNext','keepLines','pageBreakBefore','framePr','widowControl','numPr','suppressLineNumbers','pBdr','shd','tabs','suppressAutoHyphens','kinsoku','wordWrap','overflowPunct','topLinePunct','autoSpaceDE','autoSpaceDN','bidi','adjustRightInd','snapToGrid','spacing','ind','contextualSpacing','mirrorIndents','suppressOverlap','jc','textDirection','textAlignment','textboxTightWrap','outlineLvl','divId','cnfStyle','rPr','sectPr','pPrChange']
def poe(p,tag,**k): # coloca elemento em pPr na ordem certa
    pp=p.find(W+'pPr')
    if pp is None: pp=etree.Element(W+'pPr'); p.insert(0,pp)
    o=pp.find(W+tag)
    if o is not None: pp.remove(o)
    if k.get('_del'): return
    n=etree.Element(W+tag)
    for a,b in k.items(): n.set(W+a,str(b))
    i=ORD.index(tag); pos=0
    for j,c in enumerate(pp):
        if ORD.index(c.tag.split('}')[1]) < i: pos=j+1
    pp.insert(pos,n)
RORD=['rStyle','rFonts','b','bCs','i','iCs','caps','smallCaps','strike','dstrike','outline','shadow','emboss','imprint','noProof','snapToGrid','vanish','webHidden','color','spacing','w','kern','position','sz','szCs','highlight','u','effect','bdr','shd','fitText','vertAlign','rtl','cs','em','lang','eastAsianLayout','specVanish','oMath']
def rpoe(rp,tag,**k):
    o=rp.find(W+tag)
    if o is not None: rp.remove(o)
    if k.get('_del'): return
    n=etree.Element(W+tag)
    for a,b in k.items(): n.set(W+a,str(b))
    i=RORD.index(tag); pos=0
    for j,c in enumerate(rp):
        t=c.tag.split('}')[1]
        if t in RORD and RORD.index(t)<i: pos=j+1
    rp.insert(pos,n)
SIMB=re.compile(r'symbol|wingding|webding|segoe ui (symbol|emoji)|marlett|cambria math',re.I)
def fonte(r,sz,caixa=False,**ex):
    rp=r.find(W+'rPr')
    if rp is None: rp=etree.Element(W+'rPr'); r.insert(0,rp)
    f=rp.find(W+'rFonts'); simb=f is not None and SIMB.search(f.get(W+'ascii') or '')
    if not simb: rpoe(rp,'rFonts',ascii='Arial',hAnsi='Arial',eastAsia='Arial',cs='Arial')
    if not caixa: rpoe(rp,'sz',val=sz); rpoe(rp,'szCs',val=sz)
    for t in('spacing','w','kern','position','fitText','lang'): 
        o=rp.find(W+t)
        if o is not None: rp.remove(o)
    for a,b in ex.items():
        if b is None: rpoe(rp,a,_del=1)
        elif b is True: rpoe(rp,a)
        else: rpoe(rp,a,val=b)
def run(txt,sz,b=False,cor=None):
    return el(f'<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>{"<w:b/><w:bCs/>" if b else ""}{f"<w:color w:val=%s/>"%chr(34).join(["",cor,""]) if cor else ""}<w:sz w:val="{sz}"/><w:szCs w:val="{sz}"/></w:rPr><w:t xml:space="preserve">{txt.replace("&","&amp;").replace("<","&lt;")}</w:t></w:r>')
def troca_txt(p,subs,log):
    ts=[k for k in p.iter(W+'t')]
    s=''.join(k.text or '' for k in ts)
    for a,b in subs:
        for m in reversed(list(re.finditer(a,s))):
            i,j=m.span(); novo=m.expand(b) if '\\' in b else b
            if s[i:j]==novo: continue
            log.append(f'texto: "{s[i:j]}" -> "{novo}"'); pos=0; dado=False
            for k in ts:
                x=k.text or ''; a0,b0=max(i-pos,0),min(j-pos,len(x))
                if a0<b0 or (a0==b0 and False):
                    k.text=x[:a0]+('' if dado else novo)+x[b0:]; dado=True; k.set('{http://www.w3.org/XML/1998/namespace}space','preserve')
                pos+=len(x)
            s=''.join(k.text or '' for k in ts)
def escala(d,f): # escala um inline/anchor
    if abs(f-1)<.005: return
    for x in [d.find(WP+'extent')]:
        if x is not None:
            for a in('cx','cy'): x.set(a,str(int(int(x.get(a))*f)))
    gd=d.find(f'{A}graphic/{A}graphicData')
    for c in (gd if gd is not None else []):
        for s in c:
            xf=s.find(A+'xfrm') if s.tag.split('}')[1] in('spPr','grpSpPr') else None
            e=xf.find(A+'ext') if xf is not None else None
            if e is not None:
                for a in('cx','cy'): e.set(a,str(int(int(e.get(a))*f)))
def eh_foto(d):
    gd=d.find(f'{A}graphic/{A}graphicData'); return gd is not None and gd.get('uri','').endswith('/picture')
def vml_escala(p,av):
    for s in p.iter():
        st=s.get('style') if isinstance(s.tag,str) else None
        if st and re.search(r'(^|;)width:([\d.]+)pt',st) and s.getparent().tag in(W+'pict',W+'object'):
            w=float(re.search(r'(^|;)width:([\d.]+)pt',st)[2])
            if w*20>av:
                f=av/(w*20); st=re.sub(r'(^|;)(width|height):([\d.]+)pt',lambda m:f'{m[1]}{m[2]}:{float(m[3])*f:.1f}pt',st); s.set('style',st)
def anc_vml(p): 
    return any('position:absolute' in (s.get('style') or '') for s in p.iter() if isinstance(s.tag,str) and s.getparent() is not None and s.getparent().tag==W+'pict')
def imagens(cont,av,fcol,log): # cont: lista de paragrafos do mesmo recipiente; av twips; devolve True se ficou com objeto flutuante
    anc=[a for p in cont for a in p.iter(WP+'anchor') if not any(x.tag in(MC+'Fallback',W+'txbxContent') for x in a.iterancestors())]
    formas=[a for a in anc if not eh_foto(a)]
    vm=any(anc_vml(p) for p in cont if not any(True for _ in p.iter(MC+'AlternateContent')))
    flut=bool(formas) or vm
    if flut:
        f=min(1,fcol)
        for a in anc:
            escala(a,f)
            for q in('positionH','positionV'):
                o=a.find(f'{WP}{q}/{WP}posOffset')
                if o is not None: o.text=str(int(int(o.text)*f))
            for q in('distL','distR'): pass
        log.append(f'flutuantes mantidos ({len(anc)})')
    else:
        for a in anc:
            il=etree.Element(WP+'inline',nsmap=a.nsmap)
            for q in('distT','distB','distL','distR'): il.set(q,'0')
            for t in('extent','docPr','cNvGraphicFramePr'):
                x=a.find(WP+t)
                if x is not None: il.append(x)
            il.append(a.find(A+'graphic')); a.getparent().replace(a,il)
    for p in cont:
        ds=[d for d in p.iter(WP+'inline') if not any(x.tag in(W+'txbxContent',) for x in d.iterancestors())]
        for d in ds:
            x=d.find(WP+'extent'); w,h=int(x.get('cx'))/635,int(x.get('cy'))/635
            f=min(1,(av-20)/w if w else 1,(6300 if TW>10000 else 9400)/h if h else 1); escala(d,f)
        vml_escala(p,av)
    return flut
def pars(c): # paragrafos diretos (com sdt aberto)
    return [e for e in flat(c) if e.tag==W+'p']
def limpa(p):
    pp=p.find(W+'pPr')
    if pp is not None:
        for t in('framePr','pageBreakBefore','sectPr','pBdr','shd','widowControl','keepNext','keepLines','textAlignment','suppressAutoHyphens','autoSpaceDE','autoSpaceDN','adjustRightInd','snapToGrid','pPrChange','cnfStyle'):
            for o in pp.findall(W+t): pp.remove(o)
    for b in list(p.iter(W+'br')):
        if b.get(W+'type')=='page' : b.getparent().remove(b)
    for b in list(p.iter(W+'lastRenderedPageBreak',W+'proofErr')): b.getparent().remove(b)
def vazio(p): return p.tag==W+'p' and not T(p) and not desenho(p) and not any(True for _ in p.iter('{http://schemas.openxmlformats.org/officeDocument/2006/math}oMath'))
def corta(lst,flut): # tira vazios repetidos
    if flut: return
    ant=True
    for i,p in enumerate(lst):
        e=p.tag==W+'p' and vazio(p)
        if e and ant and p.getparent() is not None: p.getparent().remove(p); continue
        ant=e
CAB=re.compile(r'^(O QUE|O QUE\?|QUEM|QUEM\?|COMO|COMO\?|ANOMALIAS?( ?\(S\))?|POSSIVEL(EIS)?.*CAUSA.*|POSSIVEIS CAUSAS?|SOLUCAO|SOLUCOES|SOLUCAO ?\(S\)|TIPO DE RESIDUO|IDENTIFICACAO D[OE] COLETOR.*|CLASSIFICACAO.*|RISCOS?.*|ACA?O?ES? PREVENCION.*|ACAO PREVENTIVA.*|ASPECTOS? .*|ITEM|DESCRICAO.*|QTDE?.*|QUANTIDADE|CODIGO|TITULO|N|NOME|ATIVIDADES?|ETAPAS?|REGISTROS?|FERRAMENTAS?.*|EPI.?S?|MATERIAL|MATERIAIS|PERIODICIDADE|FREQUENCIA|RESPONSAVEL|ONDE\??|QUANDO\??|PORQUE\??|POR QUE\??|PASSO|SIGLA|SIGNIFICADO|EQUIPAMENTOS?|TAREFAS?|PONTOS?.*|LOCAL|LUBRIFICANTE.*|DOCUMENTO.*|TERMO|DEFINICAO|FUNCAO|O QUE CONFERIR|ILUSTRACAO|TRATAMENTO EM CASO.*|ANOMALIAS|CAUSAS?|ACOES|CARACTERISTICAS? D.*|PARAMETROS? .*|METODO.*)$')
def cinza(f):
    try: a,b,c=[int(f[i:i+2],16) for i in(0,2,4)]
    except: return False
    return max(a,b,c)-min(a,b,c)<14 and a>150 and a<250
def claroazul(f):
    return f.upper() in('DBE5F1','B8CCE4','DEEAF6','BDD6EE','C6D9F1','D9E2F3','B4C6E7','95B3D7','8DB3E2','8EAADB','9CC2E5','DCE6F1','ACB9CA','D5DCE4','D6E3BC')
def tabela(t,larg_tot,log,prof=0):
    coleta='TIPO DE RESIDUO' in norm(T(t)[:600]) or 'PROGRAMA DE COLETA' in norm(T(t)[:200])
    pr=t.find(W+'tblPr'); grid=[int(float(c.get(W+'w') or 0)) for c in t.findall(f'{W}tblGrid/{W}gridCol')]
    rows=[r for r in t.iter(W+'tr') if next(a for a in r.iterancestors() if a.tag==W+'tbl') is t]
    def cels(r): return [c for c in r.iter(W+'tc') if next(a for a in c.iterancestors() if a.tag==W+'tr') is r]
    # sem borda no original? (tabela so para posicionar)
    bs=pr.find(W+'tblBorders') if pr is not None else None; sty=v(g(pr,'w:tblStyle'))
    temb=(bs is not None and any(v(b) not in('nil','none',None) for b in bs)) or any(v(b) not in('nil','none',None) for r in rows for c in cels(r) for b in (c.find(f'{W}tcPr/{W}tcBorders') if c.find(f'{W}tcPr/{W}tcBorders') is not None else [])) or (sty not in(None,'TableNormal','Tabelanormal'))
    nc=0
    for r in rows:
        k=int(v(g(r,'w:trPr/w:gridBefore')) or 0)
        for c in cels(r): k+=int(v(g(c,'w:tcPr/w:gridSpan')) or 1)
        nc=max(nc,k+int(v(g(r,'w:trPr/w:gridAfter')) or 0))
    # colunas vazias que sobraram a direita
    ult=-1
    for r in rows:
        k=int(v(g(r,'w:trPr/w:gridBefore')) or 0)
        for c in cels(r):
            sp=int(v(g(c,'w:tcPr/w:gridSpan')) or 1)
            if T(c) or desenho(c): ult=max(ult,k if sp>1 and k+sp==nc else k+sp-1)
            k+=sp
    if len(grid)==nc and 2<=ult+1<nc and sum(grid[ult+1:])<.12*sum(grid):
        for r in rows:
            k=int(v(g(r,'w:trPr/w:gridBefore')) or 0)
            for c in cels(r):
                q=g(c,'w:tcPr/w:gridSpan'); sp=int(v(q) or 1)
                if k>ult: c.getparent().remove(c)
                elif k+sp>ult+1: q.set(W+'val',str(ult+1-k))
                k+=sp
            ga=g(r,'w:trPr/w:gridAfter')
            if ga is not None: ga.getparent().remove(ga)
        log.append(f'colunas vazias a direita retiradas ({nc-ult-1})'); nc=ult+1; grid=grid[:nc]
    if len(grid)!=nc or sum(grid)<=0 or min(grid)<=0:
        # refaz pelas larguras das celulas da linha com mais celulas
        gg=[0]*nc
        for r in sorted(rows,key=lambda r:-len(cels(r))):
            k=int(v(g(r,'w:trPr/w:gridBefore')) or 0)
            for c in cels(r):
                sp=int(v(g(c,'w:tcPr/w:gridSpan')) or 1); w=c.find(f'{W}tcPr/{W}tcW'); w=int(float(w.get(W+'w') or 0)) if w is not None and w.get(W+'type')=='dxa' else 0
                if sp==1 and w and not gg[k]: gg[k]=w
                k+=sp
        m=sum(gg)/max(1,sum(1 for x in gg if x)) or 1000; grid=[x or m for x in gg]
    tot=sum(grid); full=prof>0 or tot>5600 or True
    alvo=larg_tot if tot>4200 or nc>=3 or tot>larg_tot else max(tot,3600)
    grid=[x*alvo/tot for x in grid]; orig=list(grid)
    n5=nc>=5; sz=18 if nc>=5 else 20
    if len(rows) and max(len(cels(r)) for r in rows)<5: sz=20
    if max((len(cels(r)) for r in rows),default=0)>=8: sz=16
    # largura minima pela maior palavra
    mar=160
    need=[0]*nc
    for r in rows:
        k=int(v(g(r,'w:trPr/w:gridBefore')) or 0)
        for c in cels(r):
            sp=int(v(g(c,'w:tcPr/w:gridSpan')) or 1)
            if sp==1 and k<nc and c.find(f'{W}tcPr/{W}textDirection') is None:
                cab=r is rows[0]
                for p in c.iter(W+'p'):
                    for q in re.split(r'[\s/\-–]+',TP(p)):
                        if 0<len(q)<=20: need[k]=max(need[k],larg(q,sz//2,True)*1.03+mar+(360 if p.find(f'{W}pPr/{W}numPr') is not None else 0))
            k+=sp
    need=[min(x,alvo*.45) for x in need]
    if sum(need)<=alvo:
        for _ in range(30):
            falta=[max(0,need[i]-grid[i]) for i in range(nc)]; S=sum(falta)
            if S<5: break
            sob=[max(0,grid[i]-need[i]) for i in range(nc)]; SS=sum(sob)
            if SS<=0: break
            q=min(1,SS/S)
            for i in range(nc): grid[i]+=falta[i]*q-sob[i]/SS*S*q

    # reparte a largura pelo tamanho do texto de cada coluna (inclui celulas mescladas)
    if nc>=3 and prof==0 and not coleta and len(rows)<=400:
        dados=[]; img=[0]*nc; cheia=[False]*nc
        for r in rows:
            k=int(v(g(r,'w:trPr/w:gridBefore')) or 0); L=[]
            for c in cels(r):
                sp=int(v(g(c,'w:tcPr/w:gridSpan')) or 1)
                if k+sp<=nc and sp<nc:
                    ps=[TP(p) for p in c.iter(W+'p')]; pal=max([larg(q,sz//2,True)*1.03+mar for t_ in ps for q in re.split(r'[\s/\-–]+',t_) if 0<len(q)<=20] or [0])
                    li=[larg(t_,sz//2)*1.06 for t_ in ps]
                    if any(li) or desenho(c):
                        L.append((k,sp,li,min(pal,alvo*.45)))
                        if sp==1: cheia[k]=True
                    if desenho(c):
                        w_=max([int(x.get('cx'))/635 for x in c.iter(WP+'extent')] or [0])
                        L.append((k,sp,[],min(w_+170,sum(grid[k:k+sp]))*.97))
                k+=sp
            if L: dados.append(L)
        piso=[max(min(need[i_],grid[i_]) if not cheia[i_] else need[i_],700 if cheia[i_] else 60) for i_ in range(nc)]
        def alt(gr):
            tot_=0
            for L in dados:
                h=0
                for k,sp,li,mn in L:
                    w=gr[k] if sp==1 else sum(gr[k:k+sp]); x=0
                    for a_ in li: x+=max(1,-(-a_//max(120,w-mar)))
                    if w<mn: tot_+=6*(1+(mn-w)/100)
                    if x>h: h=x
                tot_+=h
            return tot_
        import time as _t; t0_=_t.time()
        cur=alt(grid)
        for passo in(700,350,150):
            for _ in range(20):
                best=None
                if _t.time()-t0_>25: break
                for a in range(nc):
                    if grid[a]-passo<piso[a]: continue
                    for b in range(nc):
                        if a==b: continue
                        q=list(grid); q[a]-=passo; q[b]+=passo; h=alt(q)
                        if h<cur*.997 and (best is None or h<best[0]): best=(h,q)
                if not best: break
                cur,grid=best
    grid=[int(round(x)) for x in grid]; grid[-1]+=int(alvo)-sum(grid)
    # propriedades
    novo=el(f'<w:tblPr><w:tblW w:w="{int(alvo)}" w:type="dxa"/><w:jc w:val="center"/>'+('<w:tblBorders>'+''.join(f'<w:{x} w:val="single" w:sz="4" w:space="0" w:color="C9D0DB"/>' for x in('top','left','bottom','right','insideH','insideV'))+'</w:tblBorders>' if temb else '')+'<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>')
    if pr is not None: t.replace(pr,novo)
    else: t.insert(0,novo)
    for x in t.findall(W+'tblGrid'): t.remove(x)
    novo.addnext(el('<w:tblGrid>'+''.join(f'<w:gridCol w:w="{x}"/>' for x in grid)+'</w:tblGrid>'))
    for x in t.findall(W+'tblPrEx'): t.remove(x)
    # linhas de cabecalho
    nh=0
    for r in rows[:3]:
        tx=[norm(T(c)) for c in cels(r)]; ch=[x for x in tx if x]
        hit=sum(1 for x in ch if CAB.match(x))
        if len(ch)>=2 and hit>=max(2,len(ch)*.6) and all(len(x)<60 for x in ch) and not any(desenho(c) for c in cels(r)): nh=rows.index(r)+1; break
    def neg(c): 
        rs=[q for q in c.iter(W+'r') if any((k.text or '').strip() for k in q.iter(W+'t'))]
        return bool(rs) and all(q.find(f'{W}rPr/{W}b') is not None and v(q.find(f'{W}rPr/{W}b')) not in('0','false') for q in rs)
    if not nh and len(rows)>2 and nc>=2 and not any(desenho(c) for c in cels(rows[0])):
        c0=cels(rows[0]); c1=[c for q in rows[1:3] for c in cels(q)]
        if len(c0)==len(cels(rows[1])) and all(T(c) and len(T(c))<60 and neg(c) for c in c0) and not all(neg(c) for c in c1 if T(c)): nh=1
    if nh and nh<len(rows)-1:
        q=[c for c in cels(rows[nh])]
        if q and sum(1 for c in q if T(c))>=2 and all((not T(c)) or (neg(c) and len(T(c))<45) for c in q) and not any(desenho(c) for c in q) and any(v(g(c,'w:tcPr/w:gridSpan')) for c in cels(rows[nh-1])): nh+=1; dois=True
        else: dois=False
    else: dois=False
    if nh and nh>1 and not dois and not all(len(cels(r))<=2 and len(T(r))<170 for r in rows[:nh-1]): 
        ini=nh-1
    else: ini=0
    for ri,r in enumerate(rows):
        tp=r.find(W+'trPr'); cab=nh and ini<=ri<nh
        ex=r.find(W+'tblPrEx')
        if ex is not None: r.remove(ex)
        gb=v(g(tp,'w:gridBefore')); ga=v(g(tp,'w:gridAfter')); cs=cels(r); k=int(gb or 0); flutl=False; info=[]
        for c in cs:
            cp=c.find(W+'tcPr')
            if cp is None: cp=etree.Element(W+'tcPr'); c.insert(0,cp)
            sp=int(v(g(cp,'w:gridSpan')) or 1); wn=sum(grid[k:k+sp]); wo=sum(orig[k:k+sp])*tot/alvo or 1; k+=sp
            sh=cp.find(W+'shd'); fill=(sh.get(W+'fill') or 'auto') if sh is not None else 'auto'
            manter={}
            for q in('gridSpan','vMerge','hMerge','textDirection','noWrap'):
                o=cp.find(W+q)
                if o is not None: manter[q]=o
            va=v(g(cp,'w:vAlign'))
            for o in list(cp): cp.remove(o)
            cp.append(el(f'<w:tcW w:w="{wn}" w:type="dxa"/>'))
            for q in('gridSpan','hMerge','vMerge'):
                if q in manter: cp.append(manter[q])
            nf=None
            if cab: nf='1F4E9C'
            elif fill.upper() in('AUTO','FFFFFF',''): nf=None
            elif coleta: nf=fill
            elif cinza(fill) or claroazul(fill): nf='F4F6F9'
            else: nf=fill
            if nf: cp.append(el(f'<w:shd w:val="clear" w:color="auto" w:fill="{nf}"/>'))
            if 'textDirection' in manter: cp.append(manter['textDirection'])
            cp.append(el(f'<w:vAlign w:val="{"center" if cab or va=="center" or nf=="F4F6F9" else "top"}"/>'))
            ps=pars(c); fl=imagens(ps,wn-170,wn/wo,log)
            for p_ in ps: # fila de fotos que passa um pouco da largura: reduz para caber numa linha so
                ex_=[x for x in p_.iter(WPN+'inline')]; lg=[int(x.find(WPN+'extent').get('cx')) for x in ex_]; lim=(wn-190)*635
                if len(ex_)>1 and not T(p_).strip() and lim<sum(lg)<=1.4*lim:
                    q_=lim/sum(lg)*.985
                    for x in ex_:
                        for e_ in [x.find(WPN+'extent')]+[z for z in x.iter(A+'ext') if z.get('cx')]:
                            e_.set('cx',str(int(int(e_.get('cx'))*q_))); e_.set('cy',str(int(int(e_.get('cy'))*q_)))
            flutl|=fl; info.append((c,wn,nf,fl))
        if gb or ga or tp is not None:
            ntp=etree.Element(W+'trPr')
            if gb and gb!='0': ntp.append(el(f'<w:gridBefore w:val="{gb}"/>'))
            if ga and ga!='0': ntp.append(el(f'<w:gridAfter w:val="{ga}"/>'))
            if gb and gb!='0': ntp.append(el(f'<w:wBefore w:w="{sum(grid[:int(gb)])}" w:type="dxa"/>'))
            if ga and ga!='0': ntp.append(el(f'<w:wAfter w:w="{sum(grid[nc-int(ga):])}" w:type="dxa"/>'))
            h=tp.find(W+'trHeight') if tp is not None else None
            r.replace(tp,ntp) if tp is not None else r.insert(0,ntp); tp=ntp
        else: tp=etree.Element(W+'trPr'); r.insert(0,tp); h=None
        curto=not desenho(r) and len(T(r))<500
        if cab or (curto and not flutl): tp.append(el('<w:cantSplit/>'))
        if h is not None:
            hv=int(float(h.get(W+'val') or 0))
            if flutl: tp.append(el(f'<w:trHeight w:val="{hv}"/>'))
            elif not T(r) and not desenho(r): tp.append(el(f'<w:trHeight w:val="{min(max(hv,300),900)}"/>'))
        if cab: tp.append(el('<w:tblHeader/>'))
        for c,wn,nf,fl in info:
            for q in list(flat(c)):
                if q.tag==W+'tbl': tabela(q,wn-170,log,prof+1)
            ps=pars(c)
            for p in ps: limpa(p)
            corta(ps,fl); ps=pars(c)
            if len(ps)>1 and not fl and vazio(ps[-1]) and ps[-1].getprevious() is not None and ps[-1].getprevious().tag==W+'p': ps[-1].getparent().remove(ps[-1]); ps=ps[:-1]
            if not ps or c[-1].tag!=W+'p':
                np_=etree.SubElement(c,W+'p'); ps=ps+[np_]
            for p in ps:
                num=p.find(f'{W}pPr/{W}numPr') is not None; jc=v(g(p,'w:pPr/w:jc')); st=v(g(p,'w:pPr/w:pStyle'))
                txt=T(p); arte=desenho(p)
                poe(p,'spacing',before=0,after=0 if p is ps[-1] else 40,line=240,lineRule='auto')
                if not num: poe(p,'ind',left=0,right=0,firstLine=0)
                else:
                    ind=g(p,'w:pPr/w:ind'); poe(p,'ind',left=min(260,wn//5),hanging=min(260,wn//5))
                if cab: j='center'
                elif arte and not txt: j='center'
                elif jc=='center' or (nc>=2 and len(T(c))<=14 and wn<1500 and jc!='both' and jc!='left'): j='center'
                elif wn<2300 or len(txt)<40: j='left'
                else: j='both'
                poe(p,'jc',val=j)
                for rr in p.iter(W+'r'):
                    cx=any(a.tag in(W+'txbxContent',) for a in rr.iterancestors())
                    if cab: fonte(rr,sz,cx,b=True,color='FFFFFF',highlight=None,shd=None,i=None,u=None)
                    else: fonte(rr,sz,cx)
    return nh
LIXO=re.compile(r'^(Revis[ãa]o:\s*\d+\s+P[áa]g\.?:.*|Agentes? de Risco:?|P[áa]g\.?:\s*\d+/\d+)$',re.I)
def faixas(t,log):
    # linha muito alta: alinha Risco N com Acao N e cada figura com o passo de mesmo nome (o original fazia isso com linhas em branco)
    tot=0
    for r in t.findall(W+'tr'):
        cs=r.findall(W+'tc')
        if len(cs)<4 or max(len(T(c)) for c in cs)<1500: continue
        P=[[q for q in c if q.tag in(W+'p',W+'tbl')] for c in cs]; X=[[norm(T(q)) if q.tag==W+'p' else '' for q in l] for l in P]
        cand=[]
        for j,l in enumerate(X):
            q=[]
            for i,x in enumerate(l):
                m=re.match(r'(?:SEG|MA|QL|QUA)?\s*[- ]*\s*RISCO\s*(\d+)\b',x)
                if m: q.append((i,'R',m[1])); continue
                m=re.match(r'\s*F\s*(\d+\.\d+)',T(P[j][i])) if P[j][i].tag==W+'p' else None
                if m: q.append((i,'L',m[1])); continue
                m=re.match(r'FIGURA\s*\d*\s*[:\-]?\s*(.{4,})',x)
                if m: q.append((i,'F',m[1].strip(' .')))
            if len(q)>len(cand): cand=q; J=j
        if len(cand)<2: continue
        ult={}; ac=[]
        for i,tp,nm in cand:
            ach=None
            for k,l in enumerate(X):
                if k==J: continue
                for z in range(ult.get(k,-1)+1,len(l)):
                    x=l[z]
                    if not x: continue
                    if tp=='R':
                        if re.match(r'ACAO\s*'+nm+r'\b',x): ach=(k,z); break
                    elif tp=='L':
                        if re.search(r'Fotos?\s*'+re.escape(nm)+r'(?!\d)',T(P[k][z])): ach=(k,z); break
                    elif len(x)<60 and not x.startswith('FIGURA'):
                        a_,b_=[set(w[:7] for w in re.findall(r'[A-Z]{4,}',y)) for y in(nm,x)]
                        if a_ and b_ and (a_<=b_ or b_<=a_): ach=(k,z); break
                if ach: break
            if ach is None: continue
            ult[ach[0]]=ach[1]
            if i==next((h for h,x in enumerate(X[J]) if x or desenho(P[J][h])),0): continue  # a primeira ja esta no alto
            ac.append((i,ach))
        if not ac: continue
        N=len(ac)+1; fx_=[[[] for _ in cs] for _ in range(N)]
        for k,l in enumerate(P):
            ini=[(0,0)]+[(i if k==J else (z[1] if z[0]==k else None),b+1) for b,(i,z) in enumerate(ac)]
            ini=[(a_,b_) for a_,b_ in ini if a_ is not None]
            for h,q in enumerate(l): fx_[max(b_ for a_,b_ in ini if a_<=h)][k].append(q)
        novas=[]
        for b in range(N):
            nr=etree.Element(W+'tr'); tp_=r.find(W+'trPr')
            if tp_ is not None:
                tp_=copy.deepcopy(tp_)
                for z in tp_.findall(W+'trHeight'): tp_.remove(z)
                nr.append(tp_)
            for k,c in enumerate(cs):
                nc_=etree.Element(W+'tc'); cp=c.find(W+'tcPr'); cp=copy.deepcopy(cp) if cp is not None else etree.Element(W+'tcPr'); nc_.append(cp)
                if k<J and k<2 and not any(T(q) for f in fx_[1:] for q in f[k]) and cp.find(W+'vMerge') is None:
                    cp.append(el('<w:vMerge w:val="restart"/>' if b==0 else '<w:vMerge/>'))
                l=fx_[b][k]
                while l and vazio(l[0]): l=l[1:]
                while l and vazio(l[-1]): l=l[:-1]
                br=False
                for q in l:
                    if vazio(q):
                        if br: continue
                        br=True
                    else: br=False
                    nc_.append(q)
                if nc_[-1].tag!=W+'p': nc_.append(el('<w:p/>'))
                nr.append(nc_)
            novas.append(nr)
        pai=r.getparent(); pos=pai.index(r); pai.remove(r)
        for z,nr in enumerate(novas): pai.insert(pos+z,nr)
        tot+=len(novas)
    if tot: log.append(f'linhas altas abertas em {tot} faixas (risco com acao, figura com passo)')
def prepara(itens,log,o):
    # tira cabecalho antigo solto no corpo
    k=[]
    for e in itens:
        if e.tag==W+'p' and LIXO.match(T(e)) and not any(True for _ in e.iter(A+'blip')): log.append('cabecalho solto: '+T(e)[:60]); continue
        k.append(e)
    itens=k; k=[]
    # abre tabela de uma celula so que embrulha o texto
    for e in itens:
        if e.tag==W+'tbl':
            rows=e.findall(W+'tr'); cs=[c for r in rows for c in r.findall(W+'tc')]
            if len(rows)<=8 and len(cs)==len(rows) and len(T(e))>1500:
                log.append(f'moldura de tabela aberta ({len(rows)} cel.)')
                for c in cs: k+=[q for q in flat(c) if q.tag in(W+'p',W+'tbl')]
                continue
        k.append(e)
    itens=k; k=[]
    # junta tabelas cortadas por pagina
    def nc(t): return max(sum(int(v(g(c,'w:tcPr/w:gridSpan')) or 1) for c in r.findall(W+'tc')) for r in t.findall(W+'tr')) if t.findall(W+'tr') else 0
    def eixo(t):
        x=[0]
        for c in t.findall(f'{W}tblGrid/{W}gridCol'): x.append(x[-1]+int(float(c.get(W+'w') or 0)))
        return x
    pend=[]
    for e in itens:
        ant=next((q for q in reversed(k) if q.tag==W+'tbl'),None) if k else None
        if e.tag==W+'tbl' and ant is not None and k[-1] is ant or (e.tag==W+'tbl' and pend and ant is not None):
            a,b=nc(ant),nc(e); r1=[norm(T(c)) for c in e.findall(W+'tr')[0].findall(W+'tc')] if e.findall(W+'tr') else []
            novo=sum(1 for x in r1 if CAB.match(x))>=2
            if (a==b and a>=3 and not novo) or (o.get('alinha') and a>=5 and abs(a-b)<=2 and not novo):
                if a!=b:
                    X=eixo(ant); Y=eixo(e); esc=X[-1]/Y[-1]
                    for r in e.findall(W+'tr'):
                        j=0; alvo={}
                        for c in r.findall(W+'tc'):
                            sp=int(v(g(c,'w:tcPr/w:gridSpan')) or 1); m=(Y[j]+Y[min(j+sp,len(Y)-1)])/2*esc; j+=sp
                            q=max(0,min(a-1,sum(1 for x in X[1:] if x<=m)))
                            cp=c.find(W+'tcPr'); 
                            for z in(cp.findall(W+'gridSpan') if cp is not None else []): cp.remove(z)
                            if q in alvo:
                                pa=[p for p in alvo[q].findall(W+'p')]; pb=[p for p in c.findall(W+'p') if not vazio(p)]
                                if pb and pa and len(pb)==1:
                                    pa[-1].append(run(' ',20)); 
                                    for rr in pb[0].findall(W+'r'): pa[-1].append(rr)
                                else:
                                    for p in pb: alvo[q].append(p)
                                r.remove(c)
                            else: alvo[q]=c
                        cs=[alvo.get(q) for q in range(a)]
                        for c in r.findall(W+'tc'): r.remove(c)
                        for c in cs: r.append(c if c is not None else el('<w:tc><w:tcPr/><w:p/></w:tc>'))
                for r in e.findall(W+'tr'): ant.append(r)
                log.append('tabela cortada por pagina juntada'); pend=[]; continue
        if e.tag==W+'p' and vazio(e): pend.append(e); 
        else: pend=[]
        k.append(e)
    if o.get('faixas') or 20<=o.get('n',0)<=37:
        for e in k:
            if e.tag==W+'tbl': faixas(e,log)
    # linha de etapa ("1. Bloqueio...") ocupa a tabela toda; se logo abaixo vem outro cabecalho O QUE/QUEM, abre tabela nova
    itens=k; k=[]
    for e in itens:
        k.append(e)
        if e.tag!=W+'tbl': continue
        while True:
            rs=e.findall(W+'tr'); corte=None
            for i,r in enumerate(rs):
                cs=r.findall(W+'tc')
                if not(2<=len(cs)<=3 and T(cs[0]) and re.match(r'\s*\d+(\.\d+)*\s*[\.\-–\s]',T(cs[0])) and not any(T(c) or desenho(c) for c in cs[1:]) and any(g(c,"w:tcPr/w:gridSpan") is not None for c in cs)): 
                    continue
                t=sum(int(v(g(c,'w:tcPr/w:gridSpan')) or 1) for c in cs); cp=cs[0].find(W+'tcPr')
                if cp is None: cp=etree.Element(W+'tcPr'); cs[0].insert(0,cp)
                for z in cp.findall(W+'gridSpan')+cp.findall(W+'vMerge')+cp.findall(W+'tcW'): cp.remove(z)
                cp.insert(0,el(f'<w:gridSpan w:val="{t}"/>'))
                for c in cs[1:]: r.remove(c)
                log.append('linha de etapa em toda a largura: '+T(cs[0])[:40])
            for i,r in enumerate(rs):
                cs=r.findall(W+'tc')
                if i and len(cs)==1 and i+1<len(rs) and re.match(r'\s*\d+(\.\d+)*\s*[\.\-–\s]',T(cs[0])) and sum(1 for c in rs[i+1].findall(W+'tc') if CAB.match(norm(T(c))))>=3: corte=i; break
            if corte is None: break
            nt=etree.Element(W+'tbl')
            for z in e:
                if z.tag in(W+'tblPr',W+'tblGrid'): nt.append(copy.deepcopy(z))
            for r in rs[corte:]: nt.append(r)
            k.append(el('<w:p/>')); k.append(nt); e=nt
    return k
def historico(rows):
    def cel(w,x,jc,cab):
        return f'<w:tc><w:tcPr><w:tcW w:w="{w}" w:type="dxa"/>{"<w:shd w:val=%sclear%s w:color=%sauto%s w:fill=%s1F4E9C%s/>".replace("%s",chr(34)) if cab else ""}<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="{jc}"/></w:pPr>'+etree.tostring(run(x,20,cab,'FFFFFF' if cab else '222222'),encoding='unicode')+'</w:p></w:tc>'
    s='<w:tbl><w:tblPr><w:tblW w:w="9972" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>'+''.join(f'<w:{x} w:val="single" w:sz="4" w:space="0" w:color="C9D0DB"/>' for x in('top','left','bottom','right','insideH','insideV'))+'</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="1230"/><w:gridCol w:w="1609"/><w:gridCol w:w="7133"/></w:tblGrid>'
    for i,r in enumerate([('Revisão','Data','O que foi alterado')]+rows):
        s+='<w:tr><w:trPr><w:cantSplit/>'+('<w:tblHeader/>' if i==0 else '')+'</w:trPr>'+cel(1230,r[0],'center',i==0)+cel(1609,r[1],'center',i==0)+cel(7133,r[2],'center' if i==0 else 'both',i==0)+'</w:tr>'
    return el(s+'</w:tbl>')
def titulo_p(txt,lv,num,quebra=False):
    st={1:'PadTit1',2:'PadTit2',3:'PadTit3'}[lv]; x=(f'{num}   ' if num else '')+txt
    return el(f'<w:p><w:pPr><w:pStyle w:val="{st}"/>{"<w:pageBreakBefore/>" if quebra else ""}</w:pPr><w:r><w:t xml:space="preserve">{x.replace("&","&amp;")}</w:t></w:r></w:p>')
ESTILOS=''.join(f'<w:style w:type="paragraph" w:customStyle="1" w:styleId="PadTit{l}"><w:name w:val="Padrao Titulo {l}"/><w:basedOn w:val="{{N}}"/><w:next w:val="{{N}}"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:numPr><w:numId w:val="0"/></w:numPr>{b}<w:spacing w:before="{bf}" w:after="{af}" w:line="240" w:lineRule="auto"/><w:ind w:left="{ind}" w:right="0" w:firstLine="0"/><w:jc w:val="left"/><w:outlineLvl w:val="{l-1}"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:b/><w:bCs/><w:color w:val="{c}"/><w:sz w:val="{s}"/><w:szCs w:val="{s}"/></w:rPr></w:style>' for l,b,bf,af,ind,c,s in[(1,'<w:pBdr><w:top w:val="single" w:sz="24" w:space="1" w:color="14213D"/><w:bottom w:val="single" w:sz="24" w:space="1" w:color="14213D"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="14213D"/>',280,140,0,'FFFFFF',22),(2,'<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="C9D0DB"/></w:pBdr>',200,100,0,'1F4E9C',21),(3,'',160,80,0,'14213D',20)])
def revs_orig(z,o):
    best=''
    for n in z.namelist():
        if re.match(r'word/header\d*\.xml',n):
            d=ler(z.read(n)); x=' '.join(TP(p) for p in d.iter(W+'p') if TP(p))
            if len(x)>len(best): best=x
    m=re.search(r'Aprovador\s*:?.*?Revis[ãa]o\s*:(.*)$',best); r=m[1] if m else ''
    r=re.split(r'Agentes? de Risco|Cópia não controlada',r)[0].strip()
    if not r or re.match(r'(Não (se )?[Aa]plic)',r): return []
    ps=[x.strip(' ;') for x in re.split(r'(?=R(?:ev(?:is[ãa]o)?|EV(?:IS[ÃA]O)?|v|V)\s*\.?\s*0*\d{1,3}(?!\d|/|\.\d))',r) if x.strip(' ;')]
    out=[]
    for x in ps:
        m=re.match(r'R\w*\s*\.?\s*0*(\d{1,3})\s*[:.\-–]*\s*(.*)$',x,re.S)
        if m and m[2]: out.append((f'{int(m[1]):03d}','—',m[2].strip()))
        elif x: out.append(('—','—',x))
    return out
def converte(o,dst,subs_cod=(),orient=None):
    global TW
    TW=13572 if o.get('paisagem') else 9972
    log=[]; capa_fora=[]; HOJE=o['hoje']; z=zipfile.ZipFile(o['src']); d=ler(z.read('word/document.xml')); body=d.find(W+'body'); nn=z.namelist()
    sty=ler(z.read('word/styles.xml')); num=ler(z.read('word/numbering.xml')) if 'word/numbering.xml' in nn else None
    E=Num(num,sty); normal=next((s.get(W+'styleId') for s in sty.findall(W+'style') if s.get(W+'default')=='1' and s.get(W+'type')=='paragraph'),'Normal')
    nomes={s.get(W+'styleId'):(v(g(s,'w:name')) or '').lower() for s in sty.findall(W+'style')}
    itens=list(flat(body)); secs=[e for e in itens if e.tag==W+'sectPr']; itens=[e for e in itens if e.tag in(W+'p',W+'tbl')]
    for e in list(body): body.remove(e)
    for e in itens: body.append(e)
    # rotulos automaticos na ordem
    lab={}
    for p in body.iter(W+'p'):
        if any(a.tag==MC+'Fallback' for a in p.iterancestors()): continue
        l=E.label(p)
        if l: lab[p]=l
    itens=prepara(itens,log,o)
    for e in list(body): body.remove(e)
    for e in itens: body.append(e)
    # capa
    ini=None
    for k,e in enumerate(itens):
        if e.tag==W+'p' and norm(TP(e)) in('OBJETIVO','OBJETIVOS','FINALIDADE') : ini=k; break
    corte=o.get('corte')
    if corte is not None: ini=corte
    if ini is None:
        ini=0; visto_c=False
        for k,e in enumerate(itens):
            x=T(e)
            if visto_c and not x and any(True for _ in e.iter(A+'blip','{urn:schemas-microsoft-com:vml}imagedata')): break
            visto_c|=bool(re.search('ARCELORMITTAL SUL FLU',x.upper()))
            if (not x) or (e.tag==W+'p' and re.search(r'PREVINE INSTALA|ARCELORMITTAL SUL FLU',x.upper())): ini=k+1
            else: break
    for e in itens[:ini]:
        x=T(e)
        if x or desenho(e): log.append(f'capa retirada: {x[:230]} [{len(list(e.iter(A+"blip")))} img]')
        capa_fora.append(x); body.remove(e)
    itens=itens[ini:]
    for a_,b_ in o.get('swap',[]):
        pa=next(e for e in itens if e.tag==W+'p' and norm(TP(e)).startswith(a_)); pb=next(e for e in itens if e.tag==W+'p' and norm(TP(e)).startswith(b_)); i_,j_=itens.index(pa),itens.index(pb); itens[i_],itens[j_]=pb,pa; log.append('ordem dos titulos trocada: '+a_+' / '+b_)
    if o.get('insere'): itens.insert(0,el(f'<w:p><w:r><w:t>{o["insere"]}</w:t></w:r></w:p>')); log.append('titulo que faltava: '+o['insere'])
    # titulos
    tit={}; ns={W+'p'}
    def nivel_est(p):
        st=nomes.get(v(g(p,'w:pPr/w:pStyle')) or '',''); m=re.match(r'(heading|t[íi]tulo) (\d)$',st); return int(m[2]) if m else 0
    nm=[norm(TP(e)) if e.tag==W+'p' else '' for e in itens]
    padrao=any(x in('SEGURANCA E MEIO AMBIENTE','CUIDADOS ESPECIAIS') for x in nm)
    vis=set()
    for e,x in zip(itens,nm):
        if not x or e.tag!=W+'p': continue
        lv=nivel_est(e); L=lab.get(e); dep=0
        if L and not L['bullet']: dep=len(re.findall(r'\d+',L['txt']))
        if not dep:
            m=re.match(r'^\s*(\d{1,2}(?:\.\d{1,2})*)[.ª\s]',TP(e)); dep=m[1].count('.')+1 if m else 0
        if o.get('tit_re') and re.match(o['tit_re'],TP(e)) and TP(e).upper()[:8]==TP(e)[:8]: n=1
        elif x in STD1 and (x not in vis or lv or (o.get('repete') and dep)): n=1
        elif x in STD2 and (padrao or lv or dep): n=2 if padrao else (dep or lv or 1)
        elif lv and not NAOTIT.search(x) and len(x)<=95 and (TP(e).upper()==TP(e) or dep): n=dep or lv
        else: continue
        if o.get('naotit') and re.search(o['naotit'],x): continue
        if x in('PROCEDIMENTO','DEFINICAO','ATIVIDADE','ANEXO') and TP(e).upper()!=TP(e) and not(L and not L['bullet']) and not lv: continue
        vis.add(x); tit[e]=(min(n,3),L,x)
    abst={L['a'] for (_,L,_) in tit.values() if L and not L['bullet']}
    c=[0,0,0]; seq=[]
    prim=True; novos=[]
    for e in itens:
        if e not in tit: novos.append(e); continue
        n,L,x=tit[e]; t0=TP(e); m=re.match(r'^[\s]*([\dª][\dª.\s]*)',t0); ant=(L['txt'].strip(' .') if L and not L['bullet'] else (m[1].strip(' .ª') if m else ''))
        tx=re.sub(r'^[\s\dª.\-–)]+(?=\D)','',t0).strip(' :;.'); tx=re.sub(r'\s+',' ',tx).upper()
        tx=re.sub(r'\s*\(S\)$','S',tx) if x.startswith('REFER') else tx
        tx=tx.replace('AÇÕES CORRETIVA','AÇÕES CORRETIVAS').replace('CORRETIVASS','CORRETIVAS').replace('PROTEÇÃ O','PROTEÇÃO').replace('REFERENCIA','REFERÊNCIA').replace('DEFINIÇAO','DEFINIÇÃO').replace('AÇAO','AÇÃO')
        com=x in STD1 or x in STD2 or bool(ant) or o.get('numtodos')
        if com:
            c[n-1]+=1
            for q in range(n,3): c[q]=0
            for q in range(n-1): c[q]=c[q] or 1
            nu='.'.join(map(str,c[:n]))
        else: nu=''
        if ant and nu!=re.sub(r'ª.*','',ant).strip(' .'): log.append(f'numero: "{ant}" -> "{nu}" em {tx[:40]}')
        seq.append(f'{nu} {tx}'); h=titulo_p(tx,n,nu,prim); prim=False; novos.append(h)
        if o.get('quebra') and re.search(o['quebra'],x): h.find(W+'pPr').insert(1,el('<w:pageBreakBefore/>'))
        if desenho(e):
            for rr in list(e.iter(W+'t')):
                if not any(a.tag in(W+'drawing',W+'pict',W+'object') for a in rr.iterancestors()): rr.getparent().remove(rr)
            pp=e.find(W+'pPr')
            if pp is not None: e.remove(pp)
            novos.append(e)
    itens=novos
    for e in list(body): body.remove(e)
    for e in itens: body.append(e)
    # rotulos automaticos ligados aos titulos viram texto
    for p in list(body.iter(W+'p')):
        L=lab.get(p)
        if not L or L['bullet'] or p.getparent() is None or v(g(p,'w:pPr/w:pStyle'))in('PadTit1','PadTit2','PadTit3'): continue
        if (L['a'] in abst or L['multi'] or nivel_est(p)) :
            poe(p,'numPr',numId=0); pp=p.find(W+'pPr'); nnp=pp.find(W+'numPr'); nnp.attrib.clear(); nnp.append(el('<w:numId w:val="0"/>'))
            if TP(p) or (desenho(p) and not nivel_est(p)):
                r=run(L['txt'].strip()+' ',20); pp.addnext(r); log.append(f'rotulo fixo {L["txt"]} | {TP(p)[:40]}') if o.get('verb') else None
    # segmentos do corpo
    seg=[]; cur=[]
    for e in itens:
        if v(g(e,'w:pPr/w:pStyle'))in('PadTit1','PadTit2','PadTit3'): seg.append(cur); cur=[]
        else: cur.append(e)
    seg.append(cur); ntab=0
    for s in seg:
        # grupos de paragrafos entre tabelas
        grp=[]; G=[grp]
        for e in s:
            if e.tag==W+'tbl': tabela(e,TW,log); ntab+=1; grp=[]; G.append(grp)
            else: grp.append(e)
        for gr in G:
            fl=imagens(gr,TW,1,log)
            for p in gr: limpa(p)
            corta(gr,fl)
            for p in gr:
                if p.getparent() is None: continue
                pp=p.find(W+'pPr'); st=v(g(p,'w:pPr/w:pStyle')); lista=E.ref(p) is not None; neg=bool(nivel_est(p))
                if nivel_est(p): poe(p,'pStyle',val=normal)
                jc=v(g(p,'w:pPr/w:jc')); txt=TP(p); arte=desenho(p)
                ind=g(p,'w:pPr/w:ind'); lf=int(float((ind.get(W+'left') or ind.get(W+'start') or 0))) if ind is not None else 0
                poe(p,'spacing',before=0,after=80,line=252,lineRule='auto')
                if not fl or lista:
                    if lista and lab.get(p): 
                        l=360+min(lab[p]['lv'],3)*300; poe(p,'ind',left=l,hanging=300)
                    else: poe(p,'ind',left=0 if lf<200 else min(lf,700),right=0,firstLine=0)
                poe(p,'contextualSpacing',_del=1)
                poe(p,'jc',val='center' if (arte and not txt and not fl) or jc=='center' else 'both')
                for rr in p.iter(W+'r'):
                    cx=any(a.tag in(W+'txbxContent',) for a in rr.iterancestors())
                    fonte(rr,20,cx,**({'b':True} if neg and not cx else {}))
    # vazios junto de titulos/tabelas
    k=list(body)
    for i,e in enumerate(k):
        if vazio(e) and v(g(e,'w:pPr/w:pStyle'))not in('PadTit1','PadTit2','PadTit3'):
            pr,nx=(k[i-1] if i else None),(k[i+1] if i+1<len(k) else None)
            tt=lambda q:q is not None and v(g(q,'w:pPr/w:pStyle'))in('PadTit1','PadTit2','PadTit3')
            if (tt(pr) or tt(nx) or nx is None) and not(pr is not None and pr.tag==W+'tbl' and nx is not None and nx.tag==W+'tbl') and e.getparent() is not None: body.remove(e)
            elif any(q.tag==W+'p' and any(z.find(WPN+'wrapNone') is not None or z.find(WPN+'wrapSquare') is not None for z in q.iter(WPN+'anchor')) for q in k[max(0,i-20):i+1]):
                poe(e,'spacing',before=0,after=0,line=240,lineRule='auto')  # vazio que reserva o lugar de figura solta
            else:
                poe(e,'spacing',before=0,after=0,line=160,lineRule='auto')
    # textos
    for p in body.iter(W+'p'):
        if any(a.tag==W+'p' for a in p.iterancestors()): pass
        troca_txt(p,list(TROCA)+list(subs_cod)+[(a,b) for a,b in o.get('trocas',[])],log)
    # capa e cabecalho novos
    MOD=AQUI+'/modelo/'; md=etree.parse(MOD+'capa.xml').getroot().find(W+'body'); cap=[]
    for e in md:
        cap.append(e)
        if 'Homero Leite' in T(e): break
    ru=o['motivo']; VAL={'TIPO':o['tipo'],'TIPO_M':o['tipo'].upper(),'TITULO':o['tit'],'COD':o['cod'],'REV':o['rev'],'CLIENTE':(o.get('cliente') or 'PREVINE').upper(),'AREA':o['area'],'AREA_M':o['area'].upper(),'DATA':HOJE,'ELABORACAO':o['data'] or 'Não consta no original','UNIDADE':o['unidade'],'ELABORADOR':o['elaborador'],'VERIFICADOR':o.get('verificador') or '—','APROVADOR':o['aprovador'],'MOTIVO':ru}
    def poe_val(r):
        for q in r.iter(W+'t'):
            if q.text and '{{' in q.text: q.text=re.sub(r'\{\{(\w+)\}\}',lambda m:VAL[m[1]],q.text)
    cap=[copy.deepcopy(e) for e in cap]
    for e in cap: poe_val(e)
    nc=cap; L=len(o['tit']); s1=56 if L<=45 else 44 if L<=80 else 36; s2=26 if L<=45 else 21 if L<=85 else 17
    for e in nc:
        for q in e.iter(W+'sz',W+'szCs'):
            if q.get(W+'val')=='56': q.set(W+'val',str(s1))
            if q.get(W+'val')=='17' and False: pass
    if s1<56: # titulo longo ocupa mais linhas: reduz o vao
        for e in nc:
            sp=g(e,'w:pPr/w:spacing')
            if sp is not None and sp.get(W+'after')=='1600': sp.set(W+'after','1000')
    for i,e in enumerate(nc): body.insert(i,e)
    if prim and not o.get('paisagem'): # sem titulo: quebra de pagina apos a capa
        body.insert(len(nc),el('<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>'))
    rv=[tuple(x) for x in o['rvs']] if o.get('rvs') is not None else revs_orig(z,o); 
    r0=o['rev0']; 
    if r0 is not None:
        cod0=f'{int(r0):03d}'; ach=False
        for i,(a,b,cx) in enumerate(rv):
            if a==cod0: rv[i]=(a,o['data'] or 'Não consta',cx); ach=True
        if not ach and (len(rv)==1 and rv[0][0]=='—'): rv=[(cod0,o['data'] or 'Não consta',rv[0][2])]; ach=True
        if not ach: rv.append((cod0,o['data'] or 'Não consta','Emissão original no modelo anterior.' if int(r0)==0 else 'Revisão anterior, no modelo antigo (o original não descreve a alteração).'))
    rv.sort(key=lambda a:-int(a[0]) if a[0].isdigit() else 1) if all(a[0].isdigit() for a in rv) else rv.reverse()
    body.append(titulo_p('HISTÓRICO DE REVISÕES',1,'',o.get('hist_nova',False))); body.append(historico([(o['rev'],HOJE,ru)]+rv))
    sf=copy.deepcopy(md.findall(W+'sectPr')[-1])
    if o.get('paisagem'):
        s1x=copy.deepcopy(sf); 
        for q in list(s1x):
            if q.tag==W+'titlePg': s1x.remove(q)
            elif q.tag in(W+'headerReference',W+'footerReference'):
                q.set(R+'id',{'header':'rIdhdrCapa','footer':'rIdftrCapa'}[q.tag.split('}')[1][:6]])
        body.insert(len(nc),el('<w:p><w:pPr/></w:p>')); body[len(nc)].find(W+'pPr').append(s1x)
        for q in body.iter(W+'pageBreakBefore'): q.getparent().remove(q); break
        for q in list(sf):
            if q.tag==W+'titlePg': sf.remove(q)
        for q in list(sf):
            if q.tag in(W+'headerReference',W+'footerReference') and q.get(W+'type')=='first': sf.remove(q)
        pz=sf.find(W+'pgSz'); pz.set(W+'w','15840'); pz.set(W+'h','12240'); pz.set(W+'orient','landscape')
    body.append(sf)
    for q in list(body.iter(W+'bookmarkStart',W+'bookmarkEnd')): 
        if q.getparent() is body: body.remove(q)
    # ids unicos de desenho
    k=5000
    for dp in body.iter(WP+'docPr'): k+=1; dp.set('id',str(k))
    # estilos
    for x in etree.fromstring(f'<x xmlns:w="{W[1:-1]}">'+ESTILOS.replace('{N}',normal)+'</x>'): sty.append(x)
    hx=etree.parse(MOD+'hdrNovo.xml').getroot()
    for kk in hx.iter(W+'t'):
        if kk.text=='{{TITULO}}':
            for q in kk.getparent().iter(W+'sz',W+'szCs'): q.set(W+'val',str(s2))
    poe_val(hx)
    if TW>10000:
        for q in hx.iter(W+'tblW',W+'gridCol',W+'tcW'): q.set(W+'w',str(int(int(q.get(W+'w'))*TW/9972)))
    # o modelo aponta estilos "Normal": usa o id deste documento
    def fixn(r):
        for q in r.iter(W+'pStyle'):
            if q.get(W+'val')=='Normal': q.set(W+'val',normal)
    fixn(hx)
    if normal!='Normal':
        for e in body: fixn(e)
    rel=ler(z.read('word/_rels/document.xml.rels')); RN='{http://schemas.openxmlformats.org/package/2006/relationships}'; fora=set()
    for r in list(rel):
        if r.get('Type').rsplit('/',1)[1] in('header','footer'): fora.add('word/'+r.get('Target')); rel.remove(r)
    fora|={re.sub(r'word/(.*)$',r'word/_rels/\1.rels',f) for f in fora}
    RT='http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
    for a,b,cx in[('rIdhdrNovo','header','hdrNovo.xml'),('rIdhdrCapa','header','hdrCapa.xml'),('rIdftrNovo','footer','ftrNovo.xml'),('rIdftrCapa','footer','ftrCapa.xml'),('rIdLogoDoc','image','media/logo_previne.png')]:
        q=etree.SubElement(rel,RN+'Relationship'); q.set('Id',a); q.set('Type',RT+b); q.set('Target',cx)
    ct=ler(z.read('[Content_Types].xml')); CN='{http://schemas.openxmlformats.org/package/2006/content-types}'
    for q in list(ct):
        if q.tag==CN+'Override' and q.get('PartName').lstrip('/') in fora: ct.remove(q)
    if not any(q.get('Extension','').lower()=='png' for q in ct): q=etree.Element(CN+'Default'); q.set('Extension','png'); q.set('ContentType','image/png'); ct.insert(0,q)
    for a,b in[('hdrNovo','header'),('hdrCapa','header'),('ftrNovo','footer'),('ftrCapa','footer')]:
        q=etree.SubElement(ct,CN+'Override'); q.set('PartName',f'/word/{a}.xml'); q.set('ContentType',f'application/vnd.openxmlformats-officedocument.wordprocessingml.{b}+xml')
    troca={'word/document.xml':etree.tostring(d,xml_declaration=True,encoding='UTF-8',standalone=True),'word/styles.xml':etree.tostring(sty,xml_declaration=True,encoding='UTF-8',standalone=True),'word/_rels/document.xml.rels':etree.tostring(rel,xml_declaration=True,encoding='UTF-8',standalone=True),'[Content_Types].xml':etree.tostring(ct,xml_declaration=True,encoding='UTF-8',standalone=True)}
    if 'word/settings.xml' in nn:
        s=ler(z.read('word/settings.xml'))
        for q in list(s):
            if q.tag.split('}')[1] in('evenAndOddHeaders','documentProtection','trackRevisions','attachedTemplate','writeProtection','mailMerge'): s.remove(q)
        troca['word/settings.xml']=etree.tostring(s,xml_declaration=True,encoding='UTF-8',standalone=True)
        if 'word/_rels/settings.xml.rels' in nn: fora.add('word/_rels/settings.xml.rels')
    if 'docProps/core.xml' in nn:
        q=ler(z.read('docProps/core.xml'))
        DC='{http://purl.org/dc/elements/1.1/}'; 
        for t_,x in[(DC+'title',f"{o['cod']} - {o['tit']}"),(DC+'creator','PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA')]:
            e=q.find(t_)
            if e is None: e=etree.SubElement(q,t_)
            e.text=x
        for e in list(q):
            if e.tag.split('}')[1] in('lastModifiedBy','description','keywords','subject'): e.text=''
        troca['docProps/core.xml']=etree.tostring(q,xml_declaration=True,encoding='UTF-8',standalone=True)
    os.makedirs(os.path.dirname(dst),exist_ok=True)
    with zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED) as w:
        for n in nn:
            if n in fora or n in troca or n.endswith('/'): continue
            w.writestr(n,z.read(n))
        for a,b in troca.items(): w.writestr(a,b)
        w.writestr('word/hdrNovo.xml',etree.tostring(hx,xml_declaration=True,encoding='UTF-8',standalone=True))
        for a in('hdrCapa.xml','ftrNovo.xml','ftrCapa.xml'):
            q=etree.parse(MOD+a).getroot(); fixn(q); poe_val(q)
            w.writestr('word/'+a,etree.tostring(q,xml_declaration=True,encoding='UTF-8',standalone=True))
        w.writestr('word/_rels/hdrNovo.xml.rels',open(MOD+'hdrNovo.xml.rels','rb').read()); w.write(MOD+'media/logo_previne.png','word/media/logo_previne.png')
    return dict(seq=seq,log=log,tabs=ntab,rev=rv,capa=capa_fora)
