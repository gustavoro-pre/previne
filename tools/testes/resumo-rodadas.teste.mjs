import { avalia, secao, juntar, diaDe, RHID, APP } from '../resumo-rodadas.mjs';
import assert from 'node:assert';
const T=s=>Date.parse(s), d='2026-12-29';
assert.equal(diaDe(T('2026-12-30T02:30:00Z')),d); assert.equal(diaDe(T('2026-12-30T08:59:00Z')),d); assert.equal(diaDe(T('2026-12-30T09:00:00Z')),'2026-12-30');
const h=n=>Array.from({length:17},(_,i)=>({t:T(d+'T09:10:00Z')+i*36e5,r:'ok'}));
const fim=T('2026-12-30T03:00:00Z'); assert.equal(avalia(RHID,h(),d,fim).ok,true);
const g=h().filter((x,i)=>i<4||i>7); assert.match(avalia(RHID,g,d,fim).txt,/300 min sem rodada certa, das 09:10 às 14:10/);
assert.match(avalia(RHID,[...h(),{t:T(d+'T15:00:00Z'),r:'falhou'}],d,fim).txt,/1 com falha \(12:00\)/);
assert.equal(avalia(RHID,[],d,T(d+'T10:00:00Z')).ok,true); assert.equal(avalia(RHID,[],d,fim).ok,false);
assert.equal(avalia(APP[6],[],d,T(d+'T20:00:00Z')).ok,true); assert.equal(avalia(APP[6],[],d,fim).ok,false);
assert.equal(avalia(APP[6],[{t:T(d+'T08:36:00Z'),r:'ok'}],d,fim).ok,true);
let t=''; for(let i=1;i<=16;i++){const k='2026-12-'+String(i).padStart(2,'0'); t=juntar(t,k,secao(k,[avalia(RHID,[],k,fim)],fim));}
assert.equal((t.match(/^## /gm)||[]).length,14); const t2=juntar(t,'2026-12-16',secao('2026-12-16',[],fim)); assert.equal((t2.match(/^## 2026-12-16/gm)||[]).length,1); assert.equal((t2.match(/RESUMO DAS/g)||[]).length,1);
