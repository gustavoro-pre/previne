"""Validade dos CAs: lê a base oficial do Ministério do Trabalho (CAEPI) e gera ca.json + ca/NN.json para o app.
1ª fonte: a base gerada na hora pela consulta oficial (caepi.trabalho.gov.br): uma visita e um download por dia, sem consultar CA por CA.
Reserva: o arquivo do FTP (parado em 16/07/2026). Só entra se for mais novo que a base que o app já tem.
Juntando as duas: vale a mais nova; CA suspenso ou cancelado em qualquer uma bloqueia; CA que só existe no FTP continua na base.
Se nada novo vier inteiro, fica a última base boa. "python3 caepi_update.py aviso" faz a rodada falhar (e a conferência do dia avisar) quando a base passa de 1 dia de atraso."""
import collections, csv, datetime, ftplib, html, http.cookiejar, io, json, os, re, sys, time, urllib.parse, urllib.request, zipfile, zlib

SITE = 'https://caepi.trabalho.gov.br/internet/ConsultaCAInternet.aspx'
HOST, PASTA, ARQ = 'ftp.mtps.gov.br', 'portal/fiscalizacao/seguranca-e-saude-no-trabalho/caepi', 'tgg_export_caepi.zip'
HOJE = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=3)).date()  # Brasília
MINIMO, ANOS = 30000, 10   # base menor que isso veio incompleta; validade mais de 10 anos à frente é erro de digitação na base
ruim = lambda s: bool(s) and not re.match(r'(V[ÁA]LIDO|VENCIDO)$', s)   # suspenso, cancelado ou outra situação que impede o uso

def data_iso(t):
    t = (t or '').strip()
    m = re.match(r'(\d{2})/(\d{2})/(\d{4})', t)
    if m: return f'{m.group(3)}-{m.group(2)}-{m.group(1)}'
    m = re.match(r'(\d{4})-(\d{2})-(\d{2})', t)
    return m.group(0) if m else ''

def texto(b):
    for enc in ('utf-8', 'latin-1'):
        try: return b.decode(enc)
        except UnicodeDecodeError: pass

def ler(linhas, lim):
    """linhas (a 1ª é o cabeçalho) -> {ca: [validade, situação, equipamento, fabricante]}. O mesmo CA vem em várias linhas (uma por laudo)."""
    linhas = iter(linhas); cab = [re.sub(r'^[#\ufeff\s]+', '', c).strip().upper() for c in next(linhas)]
    def col(*pal, nao=()):
        return next((i for i, c in enumerate(cab) if all(p in c for p in pal) and not any(n in c for n in nao)), None)
    i_ca, i_val, i_sit, i_eq, i_fab = col('REGISTRO', 'CA'), col('VALIDADE'), col('SITUACAO'), col('EQUIPAMENTO', nao=('DESCRICAO',)), col('RAZAO', nao=('LABORATORIO',))
    if None in (i_ca, i_val, i_sit, i_eq, i_fab): raise ValueError('colunas não reconhecidas: ' + ', '.join(cab))
    base, estranhas = {}, set()
    for p in linhas:
        if len(p) <= max(i_ca, i_val, i_sit, i_eq, i_fab): continue
        ca = re.sub(r'\D', '', p[i_ca]).lstrip('0')
        if not ca: continue
        val, sit = data_iso(p[i_val]), p[i_sit].strip().upper()
        if val > lim: estranhas.add(ca); val = ''
        a = base.get(ca)
        if a and ruim(a[1]) and not ruim(sit): continue
        if a and ruim(a[1]) == ruim(sit) and a[0] >= val: continue
        base[ca] = [val, sit, p[i_eq].strip()[:70], p[i_fab].strip()[:50]]
    return base, estranhas

def do_site():
    """A página tem um link que gera a base inteira na hora (csv.gz). Devolve (linhas, data da base)."""
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())); op.addheaders = [('User-Agent', 'Mozilla/5.0 (compatible; consulta-ca/1.0)')]
    with op.open(SITE, timeout=60) as r: pg = r.read().decode('utf-8', 'replace')
    alvo = re.search(r"__doPostBack\((?:&#39;|')([^'&]+)(?:&#39;|')[^>]*>(?:(?!</a>).)*?Base de dados", pg, re.S | re.I)
    if not alvo: raise ValueError('o link da base não está na página')
    d = {html.unescape(k): html.unescape(v) for k, v in re.findall(r'<input type="hidden" name="([^"]*)"[^>]*?value="([^"]*)"', pg)}
    d.update({'__EVENTTARGET': alvo.group(1), '__EVENTARGUMENT': ''})
    with op.open(urllib.request.Request(SITE, urllib.parse.urlencode(d).encode(), {'Referer': SITE}), timeout=240) as r:
        nome, b = r.headers.get('Content-Disposition') or '', r.read()
    if b[:2] != b'\x1f\x8b': raise ValueError('a resposta não é a base')
    o = zlib.decompressobj(31); t = o.decompress(b)   # depois do gz vem o HTML da página, que não interessa
    if not o.eof: raise ValueError('a base veio cortada')
    m = re.search(r'_(\d{4})(\d{2})(\d{2})_', nome)
    csv.field_size_limit(10 ** 9)
    return csv.reader(io.StringIO(texto(t)), delimiter=';'), '-'.join(m.groups()) if m else HOJE.isoformat()

def do_ftp():
    with ftplib.FTP(HOST, timeout=120) as ftp:
        ftp.login(); ftp.cwd(PASTA); m = re.search(r'(\d{4})(\d{2})(\d{2})', ftp.sendcmd('MDTM ' + ARQ)[3:])
        buf = io.BytesIO(); ftp.retrbinary('RETR ' + ARQ, buf.write)
    z = zipfile.ZipFile(buf); t = texto(z.read(next(n for n in z.namelist() if n.lower().endswith('.txt'))))
    return (l.split('|') for l in t.splitlines()), '-'.join(m.groups()) if m else ''

def juntar(site, ftp):
    """site e ftp: {ca: [...]} ou None, o site é o mais novo. Devolve (base, quantos CAs o FTP acrescentou, quantos ele bloqueou)."""
    if not site: return dict(ftp), 0, 0
    base, so_ftp, bloq = dict(site), 0, 0
    for ca, v in (ftp or {}).items():
        a = base.get(ca)
        if not a: base[ca] = v; so_ftp += 1
        elif ruim(v[1]) and not ruim(a[1]): base[ca] = [a[0], v[1], a[2], a[3]]; bloq += 1
        elif not a[0] and v[0]: base[ca] = [v[0], a[1], a[2], a[3]]
    return base, so_ftp, bloq

def tentar(nome, f, vezes, lim, minimo):
    erro = ''
    for i in range(vezes):
        if i: time.sleep(60)
        try:
            L, data = f(); base, estranhas = ler(L, lim)
            if len(base) < minimo: raise ValueError(f'base incompleta, {len(base)} CAs')
            print(f'{nome}: {len(base)} CAs, base de {data or "data desconhecida"}, {len(estranhas)} com validade impossível; situações', dict(collections.Counter(v[1] for v in base.values())))
            return base, data, ''
        except Exception as e: erro = f'{nome}: {type(e).__name__} {str(e)[:120]}'; print('FALHA', erro)
    return None, '', erro

def gravar_status(**d): json.dump(d, open('caepi_status.json', 'w'), ensure_ascii=False, indent=1)

def principal():
    try: antes = json.load(open('ca.json'))
    except Exception: antes = {}
    hoje, data_antes = HOJE.isoformat(), antes.get('dataArquivo') or ''
    if data_antes == hoje and antes.get('fonte') == SITE and os.environ.get('FORCAR') != '1': print('A base de hoje já está no app.'); return
    lim = HOJE.replace(year=HOJE.year + ANOS, day=min(HOJE.day, 28)).isoformat(); minimo = max(MINIMO, int(0.97 * (antes.get('total') or 0)))
    site, data, e1 = tentar('consulta oficial', do_site, 3, lim, minimo)
    ftp, data_ftp, e2 = tentar('arquivo do FTP', do_ftp, 1, lim, MINIMO)
    if not site and not (ftp and data_ftp > data_antes):   # nada mais novo que a base que já está no app
        gravar_status(verificadoEm=hoje, ok=False, mensagem=f'Base do app mantida, de {data_antes}. ' + ' | '.join(x for x in (e1, e2) if x), total=antes.get('total'), dataArquivo=data_antes); print('Base do app mantida, de', data_antes); return
    base, so_ftp, bloq = juntar(site, ftp); data, fonte = (data, SITE) if site else (data_ftp, f'ftp://{HOST}/{PASTA}/{ARQ}')
    maior = max(v[0] for v in base.values()); base = dict(sorted(base.items(), key=lambda x: int(x[0])))
    json.dump({'atualizadoEm': hoje, 'dataArquivo': data, 'fonte': fonte, 'total': len(base), 'maiorValidade': maior, 'ca': {k: v[:2] for k, v in base.items()}}, open('ca.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    os.makedirs('ca', exist_ok=True); partes = {f'{i:02d}': {} for i in range(100)}
    for ca, v in base.items(): partes[f'{int(ca) % 100:02d}'][ca] = v[2:]
    for k, v in partes.items(): json.dump(v, open(f'ca/{k}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    msg = f'{len(base)} CAs, base de {data}; {so_ftp} só no FTP e {bloq} bloqueados por ele; maior validade {maior}.'
    gravar_status(verificadoEm=hoje, ok=bool(site), mensagem=msg + (' ' + e1 if e1 else ''), total=len(base), dataArquivo=data); print(msg)

def aviso():
    data = json.load(open('ca.json')).get('dataArquivo') or '2000-01-01'; atraso = (HOJE - datetime.date.fromisoformat(data)).days
    print(f'Base de CAs de {data}, {atraso} dia(s) de atraso.')
    if atraso > 1: sys.exit('::error::A base de CAs está atrasada: a consulta oficial não respondeu como esperado.')

if __name__ == '__main__': aviso() if sys.argv[1:] == ['aviso'] else principal()
