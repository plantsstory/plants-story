// the veil over the neighbours, coast, province and country lines → img/lines.webp (drawn once on a canvas)
const fs=require('fs'),pp=require('puppeteer-core'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),ne=process.argv[2]+'/',b=J('meta.json').b,W=1860,H=Math.round(W*804/744);
const f=q=>[(q[0]-b[0])/(b[2]-b[0])*W,(b[3]-q[1])/(b[3]-b[1])*H],m=150,near=p=>p[0]>-m&&p[0]<W+m&&p[1]>-m&&p[1]<H+m;
const line=(R,close)=>{const o=[];let part=[],last=null,out=false;R.forEach((q,i)=>{let p=f(q);if(!near(p)){if(!close){if(part.length>1)o.push(part);part=[];last=null;return}p=[Math.max(-m,Math.min(W+m,p[0])),Math.max(-m,Math.min(H+m,p[1]))]}if(last&&Math.hypot(p[0]-last[0],p[1]-last[1])<1.2&&i<R.length-1)return;part.push(p.map(x=>Math.round(x*10)/10));last=p});if(part.length>1)o.push(part);return o};
const rings=G=>G.type==='Polygon'?G.coordinates:G.type==='MultiPolygon'?G.coordinates.flat():G.type==='LineString'?[G.coordinates]:G.coordinates;
const F=n=>J(ne+n+'.json').features,all=(n,c,w)=>F(n).filter(w||(()=>true)).flatMap(x=>rings(x.geometry).filter(r=>r.some(q=>near(f(q)))).flatMap(r=>line(r,c)));
const land=all('ne_10m_land',true).concat(all('ne_10m_minor_islands',true)),L={land,ecu:all('ne_10m_admin_1_states_provinces',true,x=>x.properties.admin==='Ecuador'),b1:all('ne_10m_admin_1_states_provinces_lines',false),b0:all('ne_10m_admin_0_boundary_lines_land',false)};
(async()=>{const br=await pp.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:'new'}),p=await br.newPage();
const u=await p.evaluate((L,W,H)=>{const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d'),P=(R,z)=>{g.beginPath();R.forEach(r=>{r.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));if(z)g.closePath()})};g.lineJoin='round';
g.save();P(L.land,1);g.clip('evenodd');g.fillStyle='#F4F3EE';g.fillRect(0,0,W,H);g.globalCompositeOperation='destination-out';P(L.ecu,1);g.fillStyle='#000';g.fill();g.lineWidth=2;g.stroke();g.restore();
const t=document.createElement('canvas');t.width=W;t.height=H;const o=t.getContext('2d');o.globalAlpha=.62;o.drawImage(c,0,0);g.clearRect(0,0,W,H);g.drawImage(t,0,0);
g.strokeStyle='rgba(60,52,40,.42)';g.lineWidth=2.4;g.setLineDash([8,8]);P(L.b1);g.stroke();g.setLineDash([]);g.strokeStyle='#6F8EA0';g.lineWidth=3;P(L.land,1);g.stroke();g.strokeStyle='#3F382D';g.lineWidth=5;P(L.b0);g.stroke();return c.toDataURL('image/webp',.8)},L,W,H);
const B=Buffer.from(u.split(',')[1],'base64');fs.writeFileSync('img/lines.webp',B);console.log('lines.webp',Math.round(B.length/1024)+'KB');await br.close()})();
