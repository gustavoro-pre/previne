// Lê planilha no formato SYLK (.slk), que é como o RH salva a roleta da ArcelorMittal. Devolve linhas (listas de células). A posição pode vir na célula (C) ou no formato antes dela (F).
// acentos no SYLK: ESC N + sinal + letra ("ç" = ESC N K c)
const SINAL = { A: '\u0300', B: '\u0301', C: '\u0302', D: '\u0303', H: '\u0308', J: '\u030a', K: '\u0327' };
const acentos = t => t.replace(/\x1bN([ABCDHJK])(.)/g, (m, a, l) => (l + SINAL[a]).normalize('NFC')).replace(/\x1b(N.)?/g, '');
export function lerSlk(txt) {
  const L = []; let x = 1, y = 1;
  for (const li of String(txt).split(/\r?\n/)) {
    if (li[1] !== ';' || (li[0] !== 'C' && li[0] !== 'F')) continue;
    // ";;" dentro do texto é um ponto e vírgula de verdade
    const p = li.replace(/;;/g, '\u0001').split(';').slice(1); let k;
    for (const c of p) { if (/^X\d+$/.test(c)) x = +c.slice(1); else if (/^Y\d+$/.test(c)) y = +c.slice(1); else if (li[0] === 'C' && c[0] === 'K' && k === undefined) k = c.slice(1).replace(/\u0001/g, ';'); }
    if (li[0] !== 'C' || k === undefined) continue;
    (L[y - 1] = L[y - 1] || [])[x - 1] = k[0] === '"' ? acentos(k.slice(1, k.endsWith('"') ? -1 : undefined)) : k !== '' && isFinite(k) ? +k : k;
  }
  return Array.from(L, r => r ? Array.from(r, v => v === undefined ? '' : v) : []);
}
