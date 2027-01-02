#!/usr/bin/env python3
# Passa um arquivo para a máscara da Previne. Uso: python3 mascarar.py dados.json pasta-de-saida
# dados.json: src, cod, tit, rev ('001'), hoje ('dd/mm/aaaa'), data (elaboração), tipo, area, unidade, cliente, elaborador, verificador, aprovador, motivo, rev0
# Word (.docx): refaz na máscara (Word + PDF). PDF: cada página original entra inteira dentro da moldura (só PDF).
# Saída: padrao.pdf, padrao.docx (se Word) e resultado.json com a conferência. Não grava em lugar nenhum além da pasta de saída.
import json,sys,os,re,subprocess,tempfile,shutil,zipfile,collections,unicodedata
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mascara as M
from mascara import W,A,T,ler,converte,el
def palavras(s): return re.findall(r'[A-Z0-9]+',''.join(c for c in unicodedata.normalize('NFD',s.upper()) if not unicodedata.combining(c)))
def pdf(src,pasta):
    perfil=tempfile.mkdtemp()
    try:
        op='pdf:writer_pdf_Export:{"ReduceImageResolution":{"type":"boolean","value":"true"},"MaxImageResolution":{"type":"long","value":"200"},"Quality":{"type":"long","value":"85"}}'
        amb={k:os.environ[k] for k in('PATH','HOME','LANG') if k in os.environ}  # o LibreOffice abre arquivo de fora: não recebe nenhuma chave
        subprocess.run(['soffice',f'-env:UserInstallation=file://{perfil}','--headless','--norestore','--convert-to',op,'--outdir',pasta,src],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=240,env=amb)
    finally: shutil.rmtree(perfil,ignore_errors=True)
    f=os.path.join(pasta,os.path.splitext(os.path.basename(src))[0]+'.pdf')
    if not os.path.exists(f): raise RuntimeError('pdf_nao_saiu')
    return f
def corpo(f):
    z=zipfile.ZipFile(f); d=ler(z.read('word/document.xml')); b=d.find(W+'body')
    t=' '.join(T(e) for e in b); im=sum(1 for x in b.iter(A+'blip','{urn:schemas-microsoft-com:vml}imagedata') if not any(a.tag==M.MC+'Fallback' for a in x.iterancestors()))
    return t,im
def abre_docx(f):
    # arquivo grande demais depois de aberto: recusa antes de ler
    with zipfile.ZipFile(f) as z:
        if 'word/document.xml' not in z.namelist(): raise RuntimeError('nao_e_word')
        if sum(i.file_size for i in z.infolist())>400*1048576: raise RuntimeError('grande_demais')
def de_word(o,pasta):
    abre_docx(o['src']); dst=os.path.join(pasta,'padrao.docx'); r=converte(o,dst)
    if len(palavras(' '.join(r['capa'])))>250: r=converte(dict(o,corte=0),dst)  # não era capa: mantém tudo
    a,ia=corpo(o['src']); b,ib=corpo(dst); fora=collections.Counter(palavras(' '.join(r['capa'])))
    ca=collections.Counter(w for w in palavras(a) if not w.isdigit() and len(w)>1); cb=collections.Counter(palavras(b)); falta=ca-cb-fora; tot=sum((ca-fora).values()) or 1
    n=sum(falta.values()); pct=round(100*(1-n/tot),1); av=[]
    if pct<98.5: av.append(f'Conferir o texto: {n} palavras do original não apareceram na máscara ({pct}% conferido).')
    if sum(fora.values())>60: av.append(f'A parte antes do objetivo ({sum(fora.values())} palavras, capa ou sumário antigo) ficou de fora.')
    if not r['seq']: av.append('O original não tem títulos numerados: confira a divisão das seções.')
    return dict(pdf=pdf(dst,pasta),docx=dst,texto=pct,figuras=[ib-1,ia],avisos=av)
def de_pdf(o,pasta):
    from pypdf import PdfReader,PdfWriter,Transformation
    R=PdfReader(o['src'])
    if R.is_encrypted and not R.decrypt(''): raise RuntimeError('pdf_com_senha')
    n=len(R.pages)
    if n>150: raise RuntimeError('pdf_muito_longo')
    base=os.path.join(pasta,'moldura.docx'); vazio=os.path.join(M.AQUI,'modelo','vazio.docx')
    converte(dict(o,src=vazio,corte=0),base)
    z=zipfile.ZipFile(base); d=ler(z.read('word/document.xml')); b=d.find(W+'body'); p=next(e for e in b if T(e)=='MOLDURA')
    quebra=p.getprevious()
    if quebra is not None and any(True for _ in quebra.iter(W+'br')): b.remove(quebra)
    for i in range(n): p.addprevious(el(f'<w:p><w:pPr><w:pageBreakBefore/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:rPr><w:color w:val="FFFFFF"/><w:sz w:val="8"/></w:rPr><w:t>MOLDURA</w:t></w:r></w:p>'))
    b.remove(p); h=next(e for e in b if e.tag==W+'p' and T(e)=='HISTÓRICO DE REVISÕES'); h.find(W+'pPr').insert(1,el('<w:pageBreakBefore/>'))
    m2=os.path.join(pasta,'moldura2.docx')
    from lxml import etree
    with zipfile.ZipFile(m2,'w',zipfile.ZIP_DEFLATED) as w:
        for k in z.namelist(): w.writestr(k,etree.tostring(d,xml_declaration=True,encoding='UTF-8',standalone=True) if k=='word/document.xml' else z.read(k))
    f=pdf(m2,pasta); F=PdfReader(f); x=subprocess.run(['pdftotext','-bbox','-f','2','-l','2',f,'-'],capture_output=True,text=True).stdout
    y=[float(k) for k in re.findall(r'yMin="([\d.]+)"[^>]*>MOLDURA<',x)]; rod=[float(k) for k in re.findall(r'yMin="([\d.]+)"',x)]
    if not y or len(F.pages)<n+2: raise RuntimeError('moldura')
    # tira a margem branca do original, igual em todas as páginas, para a letra ficar maior
    from PIL import Image,ImageOps
    import glob
    subprocess.run(['pdftoppm','-r','36','-gray','-cropbox',o['src'],os.path.join(pasta,'mini')],timeout=120); cx=[1,1,0,0]
    for m in glob.glob(os.path.join(pasta,'mini*.pgm')):
        with Image.open(m) as im: c=ImageOps.invert(im).point(lambda v:255 if v>25 else 0).getbbox(); a,b_=im.size
        if c: cx=[min(cx[0],c[0]/a),min(cx[1],c[1]/b_),max(cx[2],c[2]/a),max(cx[3],c[3]/b_)]
        os.remove(m)
    cx=[max(0,cx[0]-.015),max(0,cx[1]-.015),min(1,cx[2]+.015),min(1,cx[3]+.015)] if cx[2]>cx[0] else [0,0,1,1]
    S=PdfWriter()
    for i,pg in enumerate(F.pages):
        if 1<=i<=n:
            q=R.pages[i-1]
            if q.get('/Rotate'): q.transfer_rotation_to_content()
            bx=q.cropbox; lw,lh=float(pg.mediabox.width),float(pg.mediabox.height); topo=lh-y[0]; base_=max(54,lh-max(rod)+8); esq=40
            L_,H_=float(bx.width),float(bx.height); e_,t_=float(bx.left)+cx[0]*L_,float(bx.top)-cx[1]*H_; l_,h_=(cx[2]-cx[0])*L_,(cx[3]-cx[1])*H_
            k=min((lw-2*esq)/l_,(topo-base_)/h_,1.15); tx=(lw-k*l_)/2-k*e_; ty=topo-k*t_
            pg.merge_transformed_page(q,Transformation().scale(k).translate(tx,ty),over=True)
        S.add_page(pg)
    S.compress_identical_objects(); out=os.path.join(pasta,'padrao.pdf'); S.write(out)
    tx=''.join((p.extract_text() or '') for p in R.pages[:6]); av=['Veio em PDF: as páginas originais entraram dentro da máscara, com o cabeçalho antigo ainda visível. Para refazer o texto na máscara, suba o Word.']
    if len(palavras(tx))<40: av.append('O PDF é uma imagem escaneada: não deu para comparar o texto.')
    return dict(pdf=out,docx='',texto=None,figuras=None,avisos=av)
if __name__=='__main__':
    o=json.load(open(sys.argv[1],encoding='utf8')); pasta=sys.argv[2]; os.makedirs(pasta,exist_ok=True)
    try:
        r=(de_pdf if o['src'].lower().endswith('.pdf') else de_word)(o,pasta); f=os.path.join(pasta,'padrao.pdf')
        x=subprocess.run(['pdfinfo',f],capture_output=True,text=True).stdout; r['paginas']=int((re.search(r'Pages:\s*(\d+)',x) or [0,0])[1]); r['ok']=True
    except Exception as e:
        if os.environ.get('DEPURAR'): raise
        r=dict(ok=False,erro=str(e) if re.match(r'^[a-z_]+$',str(e)) else type(e).__name__)
    json.dump(r,open(os.path.join(pasta,'resultado.json'),'w',encoding='utf8'),ensure_ascii=False)
