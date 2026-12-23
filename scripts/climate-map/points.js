// rec/<CC>.json → ev/<CC>.json: one row per collecting event, checked as scripts/species-maps/5-points.js does
const fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),range=J('range.json'),D=J(process.argv[2]),only=process.argv.slice(4),adm0=J(process.argv[3]+'/ne_10m_admin_1_states_provinces.json').features;
require('./fix-names.js')(adm0);
const acc=new Set(D.accepted.concat(D.ipniNew).map(x=>x.n)),syn=new Map(D.synonyms.map(x=>[x.n,x.to]));
const box=g=>{let a=[1e9,1e9,-1e9,-1e9];(g.type==='Polygon'?[g.coordinates]:g.coordinates).forEach(P=>P[0].forEach(q=>{a=[Math.min(a[0],q[0]),Math.min(a[1],q[1]),Math.max(a[2],q[0]),Math.max(a[3],q[1])]}));return a};
adm0.forEach(f=>{if(f.geometry)f.b=box(f.geometry)});
const inR=(p,R)=>{let c=false;for(let i=0,j=R.length-1;i<R.length;j=i++){const[a,b]=R[i],[d,e]=R[j];if((b>p[1])!==(e>p[1])&&p[0]<(d-a)*(p[1]-b)/(e-b)+a)c=!c}return c};
const inP=(p,f)=>p[0]>=f.b[0]&&p[0]<=f.b[2]&&p[1]>=f.b[1]&&p[1]<=f.b[3]&&(f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates).some(P=>inR(p,P[0])&&!P.slice(1).some(h=>inR(p,h)));
const N=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(provincia|departamento|department|departement|estado|state|province|prov|dept|depto|dpto|edo|region|parish|district|distrito|comarca|municipio|autonomo|del|de|do|da|of|the)\b/g,' ').replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim();
// parts made after many sheets were written: the part they were cut from is right too. Also other spellings
const OLD={'santo domingo los tsachilas':['pichincha'],'santa elena':['guayas'],orellana:['napo'],sucumbios:['napo'],'morona santiago':['santiago zamora','morona'],'zamora chinchipe':['santiago zamora','zamora'],napo:['napo pastaza'],pastaza:['napo pastaza'],
 tocantins:['goias'],rondonia:['mato grosso','guapore'],'mato grosso sul':['mato grosso'],roraima:['amazonas','rio branco'],amapa:['para'],
 'panama oeste':['panama'],ngobe:['chiriqui','bocas toro','veraguas'],'ngabe bugle':['chiriqui','bocas toro','veraguas'],embera:['darien','panama'],'kuna yala':['san blas','panama','colon'],guna:['san blas','panama','colon'],
 'atlantico norte':['zelaya'],'atlantico sur':['zelaya'],'region autonoma atlantico norte':['zelaya'],'region autonoma atlantico sur':['zelaya'],'autonoma atlantico norte':['zelaya'],'autonoma atlantico sur':['zelaya'],'rio san juan':['zelaya'],
 cauca:[],narino:[],caqueta:[],putumayo:['caqueta'],caldas:[],risaralda:['caldas'],quindio:['caldas'],sucre:['bolivar'],cesar:['magdalena'],'norte santander':['santander'],casanare:['boyaca'],choco:[],
 'ngobe bugle':['chiriqui','bocas toro','veraguas'],colon:['canal area','canal zone'],panama:['canal area','canal zone'],'rio grande sul':['rs'],parana:['pr'],'sao paulo':['sp'],'rio janeiro':['rj'],'minas gerais':['mg'],'espirito santo':['es'],bahia:['ba'],'santa catarina':['sc'],
 ucayali:['loreto'],'delta amacuro':[],amazonas:['territorio amazonas'],vargas:['distrito federal','federal','capital'],'la guaira':['distrito federal','federal','vargas'],'capital':['distrito federal','federal'],cundinamarca:['bogota','santafe bogota'],bogota:['cundinamarca'],
 'upper takutu upper essequibo':['rupununi','u takutu u essequibo'],'upper demerara berbice':['u demerara berbice'],'cuyuni mazaruni':[],'potaro siparuni':[]};
const keys=f=>f.k||(f.k=[...new Set(['name','name_alt','name_local','name_en','gn_name','woe_name','gn_a1_code'].flatMap(k=>String(f.properties[k]||'').split('|')).map(N).filter(x=>x.length>2))]);
const same=(s,f)=>{s=N(s);if(s.length<2||s===N(f.properties.admin)||f.one||/^(trinidad|tobago|trinidad (and )?tobago|puerto rico|west indies|greater antilles|lesser antilles)$/.test(s))return null;const K=keys(f);if(!K.length)return null;return K.some(p=>s===p||(s.length>3&&(s.includes(p)||p.includes(s)))||(OLD[p]||[]).includes(s))};
const num=t=>{const m=String(t==null?'':t).match(/-?\d+(\.\d+)?/);return m?+m[0]:null},dec=x=>(String(x).split('.')[1]||'').length,clean=s=>String(s||'').replace(/^Anthurium /,'').trim();
const CULT=/\bcultiv|\bcult\.|greenhouse|glasshouse|invernadero|jard[ií]n bot[aâá]nico|jardim bot[aâ]nico|botanical garden|botanic garden|cultivad|living collection|grown at/i,free=x=>/publicdomain|licenses\/by\/4/.test(x.license||'');
const top=(o,n=10)=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,n).map(x=>x.join(' ')).join(', ');fs.mkdirSync('ev',{recursive:true});
const {collectors,sameCollector,numberOf}=require(process.env.PLAN||'../species-maps/plan.js');
for(const g of require('./regions.js')){const f0='rec/'+g.cc+'.json';if(only.length&&!only.includes(g.cc)||!fs.existsSync(f0)||!fs.existsSync('demp/'+g.cc+'.json'))continue;
 const byNum={},R=J(f0),dem=J('demp/'+g.cc+'.json'),adm=adm0.filter(f=>f.geometry&&g.admin.includes(f.properties.admin)&&(g.admin[0]!=='France'||f.properties.name===({GF:'Guyane française',GP:'Guadeloupe',MQ:'Martinique'})[g.cc])),at=(x,y)=>adm.find(f=>inP([x,y],f));
 adm.forEach(f=>f.one=adm.length===1);const why={},W=k=>why[k]=(why[k]||0)+1,ev=new Map(),odd={},bad={},noR={},conf={},out=[];
 for(const r of R){
  if(r.em&&/introduc|manag|cultiv/i.test(JSON.stringify(r.em))||CULT.test(r.loc)){W('cultivated');continue}
  if(!free(r)){W('licence');continue}if((r.unc||0)>5000){W('unc>5km');continue}if(dec(r.lat)<=1&&dec(r.lon)<=1){W('rounded');continue}
  if((r.issues||[]).some(i=>/COUNTRY_COORDINATE_MISMATCH|ZERO_COORDINATE|PRESUMED_|COORDINATE_INVALID/.test(i))){W('issue');continue}
  let n=clean(r.species);if(!n){W('no species');continue}
  if(!acc.has(n)){const t=syn.get(n),m=t&&/^Anthurium /.test(t)?clean(t).split(' ')[0]:null;if(!m){W('name not accepted');odd[n]=(odd[n]||0)+1;continue}n=m}
  // one collection = the same number by the same people, however the sheet writes their names (as ../species-maps/5-points.js, 12-23)
  const no=numberOf(r.num),who=collectors(r.rec),L=no&&who.length?byNum[n+'|'+no]=byNum[n+'|'+no]||[]:null,hit=L&&L.find(g=>(!g.year||!r.year||g.year===r.year)&&sameCollector(g.who,who));
  if(hit){hit.who=[...new Set(hit.who.concat(who))];hit.year=hit.year||r.year}
  const k=hit?hit.k:n+'|'+(L?no+'|'+L.length:r.lat.toFixed(2)+','+r.lon.toFixed(2)+','+r.year);if(L&&!hit)L.push({k,who,year:r.year});
  const e=ev.get(k)||{n,lat:r.lat,lon:r.lon,dem:dem[r.lat+','+r.lon],label:null,state:null,year:r.year,inst:r.inst};
  if(e.label==null){const l=num(r.label);if(l!=null&&l>=0&&l<5500)e.label=l}if(!e.state)e.state=r.state;if(ev.has(k)&&(e.lat!==r.lat||e.lon!==r.lon))(e.alt=e.alt||[]).push({lat:r.lat,lon:r.lon,dem:dem[r.lat+','+r.lon]});ev.set(k,e)}
 // another sheet of a collection can have another position: it is used when the first one cannot be checked
 for(const e0 of ev.values()){let first=null,done=false;for(const a of[{},...(e0.alt||[])]){const e={...e0,...a};const B=k=>first=first||k;
  let f=at(e.lon,e.lat),ok=f?same(e.state,f):null;if(!done&&!a.lat&&f&&ok===false){const c=N(e.state)+' > '+f.properties.name;conf[c]=(conf[c]||0)+1}
  if(ok!==true)for(const[dx,dy]of[[.05,0],[-.05,0],[0,.05],[0,-.05]]){const q=at(e.lon+dx,e.lat+dy);if(q&&e.state&&same(e.state,q)){ok=true;f=f||q;break}}
  const h=e.label!=null&&e.dem!=null?Math.abs(e.label-e.dem)<=300:null;
  if(ok===false&&h===true)for(const d of[.1,.15])for(const[x,y]of[[1,0],[-1,0],[0,1],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]]){const q=at(e.lon+d*x,e.lat+d*y);if(q&&same(e.state,q))ok=true}
  if(!f){B('outside');continue}if(g.cc==='EC'&&e.lon<-85){B('galapagos');continue}
  if(ok===false){B('state');continue}if(h===false){B('elevation');continue}if(ok!==true&&h!==true){B('nothing to check');continue}
  const rg=range[e.n.split(' ')[0]];if(rg&&!g.tdwg.some(c=>rg.includes(c))){B('not in the country (Kew)');if(!a.lat)noR[e.n]=(noR[e.n]||0)+1;continue}
  out.push({n:e.n.split(' ')[0],lat:e.lat,lon:e.lon,el:h?e.label:null,dem:e.dem,p:f.properties.name,pj:f.properties.name_ja||f.properties.name,y:e.year,h,inst:e.inst});done=true;break}if(!done)bad[first]=(bad[first]||0)+1}
 const by={};for(const e of ev.values()){const f=at(e.lon,e.lat),k=N(e.state);if(f&&k&&adm.length>1){const o=by[f.properties.name]=by[f.properties.name]||{};o[k]=(o[k]||0)+1}}
 const sus=Object.entries(by).map(([p,o])=>{const t=Object.entries(o).sort((a,b)=>b[1]-a[1])[0],f=adm.find(q=>q.properties.name===p);return same(t[0],f)===false&&t[1]>=3?p+' holds mostly '+t.join(' '):null}).filter(Boolean);
 fs.writeFileSync('ev/'+g.cc+'.json',JSON.stringify(out));
 console.log(`${g.cc} sheets ${R.length} events ${ev.size} kept ${out.length} species ${new Set(out.map(e=>e.n)).size} squares ${new Set(out.map(e=>Math.floor(e.lon*10)+','+Math.floor(e.lat*10))).size} elevation ok ${out.filter(e=>e.h).length}\n  sheets: ${top(why)}\n  events: ${top(bad)}\n  state>map: ${top(conf,8)}\n  outside Kew: ${top(noR,6)}\n  names: ${top(odd,4)}\n  WRONG PART NAMES? ${sus.join('; ')}`)}
