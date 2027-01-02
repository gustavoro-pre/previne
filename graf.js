
/* Gráficos das telas de gestão: desenhados na largura real, com dica ao tocar, legenda e a mesma informação em tabela (botão Tabela).
   Uso: GRAF.html({ t, s, tipo: 'col' | 'pilha' | 'linha' | 'barra' | 'faixa', x, xl, se: [{ n, d }], f, fe, ly, alvo }) e depois GRAF.pinta(elemento). Estilo em graf.css. */
window.GRAF = (() => {
'use strict';
const nf = (n, d = 0) => (isFinite(n) ? n : 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }), som = (L, f) => L.reduce((t, x) => t + (f(x) || 0), 0);
const esc=s=>String(s).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const COR=['var(--s1)','var(--s2)','var(--s3)','var(--s4)'];let G=[];
const passo=m=>{if(m<=0)return 1;const p=10**Math.floor(Math.log10(m)),r=m/p;return(r<=1?.25:r<=2?.5:r<=5?1:2)*p};
/* o: {t,s,tipo:'col'|'pilha'|'linha'|'barra'|'faixa',x:[],se:[{n,d}],f,alvo} */
function graf(o){const id=G.push(o)-1;return`<section class="card gcard ${o.lar?'lar':''}"><div class="gh"><div><h3>${esc(o.t)}</h3>${o.s?`<p>${esc(o.s)}</p>`:''}</div><button type="button" data-tab="${id}" aria-pressed="false">Tabela</button></div>${o.se.length>1&&o.tipo!=='faixa'?`<div class="leg">${o.se.map((s,i)=>`<span><i style="background:${COR[i]}"></i>${esc(s.n)}</span>`).join('')}</div>`:''}<div class="g" data-g="${id}"></div></section>`}
function tabela(o){return`<div class="tb"><table><thead><tr><th>${o.hx||'Mês'}</th>${o.se.map(s=>`<th class="r">${esc(s.n)}</th>`).join('')}</tr></thead><tbody>${o.x.map((x,i)=>`<tr><td>${esc(x)}</td>${o.se.map(s=>`<td class="r">${s.d[i]==null?'':o.f(s.d[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}
const barV=(x,y,w,h,cima=1)=>{const r=Math.min(4,w/2,h);return cima?`M${x},${y+h}V${y+r}Q${x},${y} ${x+r},${y}H${x+w-r}Q${x+w},${y} ${x+w},${y+r}V${y+h}Z`:`M${x},${y+h}V${y}H${x+w}V${y+h}Z`};
function desenha(el){const o=G[+el.dataset.g],W=Math.max(240,el.clientWidth),n=o.x.length;if(o.tab){el.innerHTML=tabela(o);return}
 if(!n||o.se.every(s=>s.d.every(v=>!v))){el.innerHTML='<p class="vazio">Nada com esses filtros.</p>';return}
 let h='';
 if(o.tipo==='barra'||o.tipo==='faixa'){const LH=o.tipo==='faixa'?40:38,H=n*LH+(o.alvo!=null?20:4),lw=Math.min(W*.36,Math.max(...o.x.map(x=>x.length))*7.4+6),vw=o.tipo==='faixa'?0:74,all=o.se.flatMap(s=>s.d),pil=o.pil,tot=i=>som(o.se,s=>s.d[i]),mx=Math.max(pil?Math.max(...o.x.map((_,i)=>tot(i))):Math.max(...all),o.alvo||0)*1.02||1,mn=o.tipo==='faixa'?Math.min(...all)*.85:Math.min(0,...all),X=v=>lw+(v-mn)/(mx-mn)*(W-lw-vw-8);
  o.x.forEach((x,i)=>{const y=i*LH+LH/2;const nm=x.length*7.4>lw?x.slice(0,Math.floor(lw/7.4)-1)+'…':x;h+=`<text class="f" x="0" y="${y+4}">${esc(nm)}</text>`;
   if(o.tipo==='faixa'){const[a,b,c]=o.se.map(s=>s.d[i]);h+=`<line x1="${X(a)}" x2="${X(c)}" y1="${y}" y2="${y}" stroke="#b9c6de" stroke-width="6" stroke-linecap="round"/><circle cx="${X(b)}" cy="${y}" r="6" fill="var(--s1)" stroke="#fff" stroke-width="2"/><text x="${Math.min(W-34,Math.max(lw+30,X(b)))}" y="${y-10}" text-anchor="middle">${o.f(b)}</text>`}
   else{let ac=0;o.se.forEach((s,j)=>{const v=s.d[i]||0;if(!v)return;const x0=X(pil?ac:0),x1=X(pil?ac+v:v);ac+=v;const a=Math.min(x0,x1)+(pil&&j?1:0),w=Math.max(1,Math.abs(x1-x0)-(pil&&j?1:0));h+=`<rect x="${a}" y="${y-9}" width="${w}" height="18" rx="${o.se.length>1?2:4}" fill="${v<0?'#dc3c3d':COR[j]}"/>`});const v=pil?tot(i):o.se[0].d[i];h+=`<text x="${X(Math.max(0,v))+8}" y="${y+4}" class="f" style="paint-order:stroke;stroke:#fff;stroke-width:5px">${o.f(v)}</text>`}
   h+=`<rect class="mk" data-i="${i}" x="0" y="${i*LH}" width="${W}" height="${LH}" fill="transparent"/>`});
  if(o.alvo!=null)h=`<line x1="${X(o.alvo)}" x2="${X(o.alvo)}" y1="2" y2="${n*LH}" stroke="var(--txt)" stroke-width="1.5" stroke-dasharray="4 4"/><text x="${Math.min(X(o.alvo),W-40)}" y="${n*LH+14}" text-anchor="middle">alvo ${o.f(o.alvo)}</text>`+h;
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(o.t)}">${h}</svg>`}
 else{const H=216,T=14,B=24,L=Math.max(...[1].map(()=>o.f(1).length*0))+(o.ly||52),pil=o.tipo==='pilha',all=pil?o.x.map((_,i)=>som(o.se,s=>s.d[i])):o.se.flatMap(s=>s.d).filter(v=>v!=null);
  let mx=Math.max(...all,o.alvo||0)*1.06,mn=Math.min(0,...all)*1.06;const st=o.lim?5:passo(mx-mn);mx=Math.ceil(mx/st)*st;mn=Math.floor(mn/st)*st;if(o.lim&&Math.min(...all)>=o.lim[0])[mn,mx]=o.lim;const Y=v=>T+(mx-v)/(mx-mn)*(H-T-B),bw=(W-L-4)/n,Xc=i=>L+bw*(i+.5);
  for(let v=mn;v<=mx+1e-9;v+=st*(Math.round((mx-mn)/st)>5?2:1))h+=`<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="${Math.abs(v)<1e-9?'#b4bccb':'var(--grid)'}"/><text x="${L-8}" y="${Y(v)+4}" text-anchor="end">${(o.fe||o.f)(v)}</text>`;
  const pulo=bw<30?2:1;o.x.forEach((x,i)=>{if((n-1-i)%pulo===0)h+=`<text x="${Xc(i)}" y="${H-6}" text-anchor="middle" ${o.marca&&o.marca.includes(i)?'class="f"':''}>${esc(x)}</text>`});
  if(o.tipo==='linha'){o.se.forEach((s,j)=>{const p=s.d.map((v,i)=>v==null?null:[Xc(i),Y(v)]).filter(Boolean);h+=`<polyline points="${p.map(q=>q.join()).join(' ')}" fill="none" stroke="${COR[j]}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>`;if(!p.length)return;const u=p[p.length-1],ult=s.d.filter(v=>v!=null).pop();h+=`<circle cx="${u[0]}" cy="${u[1]}" r="4.5" fill="${COR[j]}" stroke="#fff" stroke-width="2"/>`;if(o.se.length===1)h+=`<text class="f" x="${Math.min(u[0],W-22)}" y="${o.alvo!=null&&Y(o.alvo)<u[1]+6&&u[1]-Y(o.alvo)<30?u[1]+21:u[1]-11}" text-anchor="middle" style="paint-order:stroke;stroke:#fff;stroke-width:4px">${o.f(ult)}</text>`})}
  else if(pil){const w=Math.min(24,bw*.62);o.x.forEach((_,i)=>{let ac=0;const us=o.se.map((s,j)=>[j,s.d[i]||0]).filter(x=>x[1]>0);us.forEach(([j,v],k)=>{const y1=Y(ac+v),y0=Y(ac)-(k?2:0);ac+=v;h+=`<path d="${barV(Xc(i)-w/2,y1,w,Math.max(.5,y0-y1),k===us.length-1)}" fill="${COR[j]}"/>`})})}
  else{const k=o.se.length,w=Math.min(22,(bw*.72-2*(k-1))/k);o.x.forEach((_,i)=>o.se.forEach((s,j)=>{const v=s.d[i]||0;if(!v)return;const x=Xc(i)-(w*k+2*(k-1))/2+j*(w+2);h+=v>0?`<path d="${barV(x,Y(v),w,Y(0)-Y(v))}" fill="${COR[j]}"/>`:`<rect x="${x}" y="${Y(0)}" width="${w}" height="${Y(v)-Y(0)}" rx="2" fill="#dc3c3d"/>`}))}
  if(o.alvo!=null)h+=`<line x1="${L}" x2="${W}" y1="${Y(o.alvo)}" y2="${Y(o.alvo)}" stroke="var(--txt)" stroke-width="1.5" stroke-dasharray="4 4"/><text x="${L+4}" y="${Y(o.alvo)-6}" style="paint-order:stroke;stroke:#fff;stroke-width:4px">alvo ${o.f(o.alvo)}</text>`;
  h+=`<line class="cz" x1="0" x2="0" y1="${T}" y2="${H-B}" stroke="#8a96b0" visibility="hidden"/>`;
  o.x.forEach((_,i)=>h+=`<rect class="mk" data-i="${i}" data-x="${Xc(i)}" x="${L+bw*i}" y="0" width="${bw}" height="${H}" fill="transparent"/>`);
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(o.t)}">${h}</svg>`}}
const pinta=r=>r.querySelectorAll('.g').forEach(desenha);
const dica=document.createElement('div');dica.id='dica';dica.setAttribute('role','status');dica.hidden=true;document.body.appendChild(dica);
function some(){dica.hidden=true;document.querySelectorAll('.cz').forEach(z=>z.setAttribute('visibility','hidden'))}
function mostra(e){const m=e.target.closest&&e.target.closest('.mk');if(!m){some();return}const el=m.closest('.g'),o=G[+el.dataset.g],i=+m.dataset.i;some();
 dica.innerHTML=`<b>${esc((o.xl||o.x)[i])}</b>`+o.se.map((s,j)=>s.d[i]==null?'':`<div>${o.se.length>1&&o.tipo!=='faixa'?`<i style="background:${COR[j]}"></i>`:''}${esc(s.n)}: ${o.f(s.d[i])}</div>`).join('');
 (m.closest('dialog')||document.body).appendChild(dica);dica.hidden=false;const z=el.querySelector('.cz');if(z&&m.dataset.x){z.setAttribute('x1',m.dataset.x);z.setAttribute('x2',m.dataset.x);z.setAttribute('visibility','visible')}
 const b=dica.getBoundingClientRect();dica.style.left=Math.max(8,Math.min(innerWidth-b.width-8,e.clientX+14))+'px';dica.style.top=Math.max(8,e.clientY-b.height-14)+'px'}
addEventListener('pointermove',mostra);addEventListener('pointerdown',mostra);addEventListener('scroll',some,{capture:true,passive:true});
document.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; const o = G[+b.dataset.tab]; if (!o) return; o.tab = !o.tab; b.textContent = o.tab ? 'Gráfico' : 'Tabela'; b.setAttribute('aria-pressed', o.tab); desenha(b.closest('.card').querySelector('.g')); });
let tw = innerWidth, tt; addEventListener('resize', () => { if (innerWidth === tw) return; tw = innerWidth; clearTimeout(tt); tt = setTimeout(() => pinta(document), 120); });
const solta = () => { some(); document.body.appendChild(dica); };
return { html: graf, pinta, solta, nf };
})();
