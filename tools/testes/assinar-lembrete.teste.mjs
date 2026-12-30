import { lembrar, mensagem, FONTES } from '../assinar-lembrete.mjs'; import { canalEmail, emailOk } from '../envio.mjs'; import assert from 'node:assert';
const mk = D => { const ref=(c,id)=>({id,get:async()=>({exists:!!D[c][id],data:()=>D[c][id]}),set:async d=>{D[c][id]=d},update:async d=>Object.assign(D[c][id],d)});
  const col=(c,f=()=>true)=>({where:(k,o,v)=>col(c,x=>f(x)&&x[k]===v),get:async()=>({docs:Object.entries(D[c]).filter(([,x])=>f(x)).map(([id,x])=>({id,ref:ref(c,id),data:()=>x}))})});
  return {collection:col,doc:p=>ref(...p.split('/'))}; };
const T = s => Date.parse(s); const e=(f,data,x={})=>({funcionarioId:f,data,epiNome:'Luva',qtd:1,assinStatus:'pendente',...x});
const D = { push_estado:{}, funcionarios:{a:{nome:'ANA TESTE',email:'ana@exemplo.com'},b:{nome:'Beto Teste',email:'beto@exemplo.com'},c:{nome:'Caio Teste'},d:{nome:'Davi',ativo:false,email:'d@exemplo.com'},e:{nome:'Edu',email:'ruim@exemplo.com'}},
usuarios:{ua:{papel:'funcionario',funcionarioId:'a',trocarSenha:true},ub:{papel:'funcionario',funcionarioId:'b'},x:{papel:'almox'},y:{papel:'tst'},z:{papel:'admin'},g:{papel:'gestao',ativo:false}},
push_tokens:{t1:{uid:'ub',token:'1'},t2:{uid:'x',token:'2'},t3:{uid:'z',token:'3'},t4:{uid:'g',token:'4'}},
entregas:{1:e('a','2026-12-28T13:00:00Z'),2:e('a','2026-12-29T13:00:00Z'),3:e('b','2026-12-28T13:00:00Z'),4:e('c','2026-12-27T13:00:00Z'),5:e('d','2026-12-01T13:00:00Z'),6:e('e','2026-12-30T12:00:00Z'),7:e('a','2026-12-01T13:00:00Z',{assinStatus:'assinada'})}};
const ms=[],ps=[]; const mail=(o={})=>({nome:'email',ligado:true,max:60,destino:f=>emailOk(f.email),pronto:async()=>true,espera:async()=>{},enviar:async m=>{ms.push(m);return m.para.startsWith('ruim')?'destino':'ok'},...o}); const push=async(t,d)=>{ps.push([t.token,d]);return true}; const o={push,canais:[mail()],enviar:true,carimbo:()=>'TS'};
const ag=T('2026-12-30T14:00:00Z'); let R=await lembrar({db:mk(D),...o,enviar:false,agora:ag}); assert.equal(ms.length+ps.length,0); assert.equal(D.entregas[1].avisoEm,undefined); assert.deepEqual(D.push_estado,{});
R=await lembrar({db:mk(D),...o,agora:ag}); console.log(JSON.stringify(R)); assert.deepEqual(ms.map(m=>m.para).sort(),['ana@exemplo.com','beto@exemplo.com','ruim@exemplo.com']); assert.equal(R.recusados,1); assert.equal(R.desligadas,1); assert.equal(D.entregas[3].avisoVia,'celular+email'); assert.equal(D.entregas[2].avisoVia,'email'); assert.equal(D.entregas[7].avisoEm,undefined);
assert.deepEqual(ps.map(p=>p[0]),['1','2']); assert.equal(ps[1][1].body,'3 pessoas ainda não assinaram o EPI que receberam. 1 sem lembrete automático: use o botão do WhatsApp.');
const an=ms.find(m=>m.para[0]==='a'); console.log(an.assunto+'\n'+an.texto); assert.match(an.texto,/Lembrete[\s\S]*2 itens de EPI, recebidos em 28\/12 e 29\/12[\s\S]*#e=1[\s\S]*Na primeira vez/); assert.doesNotMatch(ms.find(m=>m.para[0]==='r').texto,/Lembrete:/);
const n=ms.length,k=ps.length; R=await lembrar({db:mk(D),...o,agora:ag+36e5}); assert.equal(ms.length,n); assert.equal(ps.length,k); assert.equal(R.jaAvisadas,2);
await lembrar({db:mk(D),...o,agora:ag+864e5}); assert.equal(ms.length,n+3);
for (const h of ['2027-01-01T02:00:00Z','2027-01-01T10:59:00Z','2027-01-01T23:00:00Z']) assert.ok((await lembrar({db:mk(D),...o,agora:T(h)})).foraDoHorario);
D.entregas[1].lembEm='2027-01-02T12:00:00Z'; let q=ms.length; await lembrar({db:mk(D),...o,agora:T('2027-01-02T14:00:00Z')}); assert.equal(ms.length,q+2);
R=await lembrar({db:mk(D),...o,canais:[mail({max:1})],agora:T('2027-01-03T14:00:00Z')}); assert.equal(R.email,1); assert.ok(R.deixadas>=1);
let c=0; R=await lembrar({db:mk(D),...o,canais:[mail({enviar:async()=>{c++;return 'fora'}})],agora:T('2027-01-04T14:00:00Z')}); assert.equal(c,1); assert.deepEqual(R.fora,['email']);
R=await lembrar({db:mk(D),...o,canais:[canalEmail({})],agora:T('2027-01-05T14:00:00Z')}); assert.equal(R.email,0); assert.equal(R.celular,1); assert.deepEqual(R.fora,[]);
// outra fonte junto: uma mensagem só
q=ms.length; const doc=async()=>[{fid:'b',desde:'2026-12-20',dias:['2026-12-20'],curto:'1 documento',resumo:'1 documento',hash:'',avisos:[],falhou:[],gravar:async()=>{}}]; await lembrar({db:mk(D),...o,fontes:[FONTES.epi,doc],agora:T('2027-01-06T14:00:00Z')}); const b=ms.slice(q).filter(m=>m.para[0]==='b'); assert.equal(b.length,1); assert.match(b[0].texto,/item de EPI[\s\S]*1 documento/);
// canal de e-mail
const E={SISTEMAS_SMTP_USUARIO:'s@x.com',SISTEMAS_SMTP_SENHA:'x'}; let env=[],er=null; const cr=async()=>({verify:async()=>{},sendMail:async m=>{if(er)throw er;env.push(m)}}); const ce=canalEmail(E,cr); assert.equal(canalEmail({}).ligado,false); assert.equal(await ce.enviar({para:'a@b.com'}),'fora'); assert.equal(await ce.pronto(),true); assert.equal(await ce.enviar({para:'a@b.com',assunto:'x',texto:'y'}),'ok'); assert.equal(env[0].from.address,'s@x.com'); er={code:'EENVELOPE'}; assert.equal(await ce.enviar({para:'a@b.com'}),'destino'); er={code:'EAUTH'}; assert.equal(await ce.enviar({para:'a@b.com'}),'fora'); assert.equal(await canalEmail(E,async()=>{throw 0}).pronto(),false);
for (const [a,x] of [['A@B.com ','a@b.com'],['a@b',''],['a@b.com, c@d.com',''],[null,'']]) assert.equal(emailOk(a),x);
// itens de teste: fora do aviso da equipe; SO_TESTE manda só para quem tem apenas itens de teste, a qualquer hora
const D2={push_estado:{},funcionarios:{a:{nome:'Ana'},b:{nome:'Beto'}},usuarios:{ua:{papel:'funcionario',funcionarioId:'a'},ub:{papel:'funcionario',funcionarioId:'b'},x:{papel:'almox'}},push_tokens:{t1:{uid:'ua',token:'A'},t2:{uid:'ub',token:'B'},t3:{uid:'x',token:'X'}},entregas:{1:e('a','2026-12-28T13:00:00Z',{teste:true}),2:e('b','2026-12-28T13:00:00Z')}};
let z=ps.length; await lembrar({db:mk(D2),...o,soTeste:true,agora:T('2026-12-30T04:00:00Z')}); assert.deepEqual(ps.slice(z).map(p=>p[0]),['A']); assert.deepEqual(D2.push_estado,{});
z=ps.length; await lembrar({db:mk(D2),...o,agora:T('2026-12-31T14:00:00Z')}); assert.deepEqual(ps.slice(z).map(p=>p[0]),['A','B','X']); assert.match(ps[ps.length-1][1].body,/^1 pessoa/);
console.log('robô: tudo certo');
