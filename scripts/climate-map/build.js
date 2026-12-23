// page.html + data.json + img/ → dist/index.html (pictures as files) and dist/one.html (one file)
const fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),ne=process.argv[2]+'/',D=J('data.json'),b=D.b,W=744,H=804;
const g=JSON.parse(fs.readFileSync(process.argv[3])),slug=n=>'/anthurium/'+n+'/';D.guide={};g.forEach(s=>{const n=s.name.replace('Anthurium ','');if(D.names.includes(n))D.guide[n]=slug(n)});
let h=fs.readFileSync('page.html','utf8');const data='window.NC='+JSON.stringify(D)+';';
fs.rmSync('dist',{recursive:true,force:true});fs.mkdirSync('dist');fs.cpSync('img','dist/img',{recursive:true,filter:s=>!/\.xml$/.test(s)});
const wrap=x=>'<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+x+'</body></html>';
fs.writeFileSync('dist/index.html',wrap(h.replace('/*DATA*/',()=>data)));
const IM={};fs.readdirSync('img').filter(x=>/png$/.test(x)).forEach(x=>IM[x.replace('.png','')]='data:image/png;base64,'+fs.readFileSync('img/'+x).toString('base64'));
const rel='data:image/webp;base64,'+fs.readFileSync('img/relief.webp').toString('base64');
const ln='data:image/webp;base64,'+fs.readFileSync('img/lines.webp').toString('base64');
fs.writeFileSync('dist/one.html',h.replace('src="img/relief.webp"',()=>'src="'+rel+'"').replace('src="img/lines.webp"',()=>'src="'+ln+'"').replace('/*DATA*/',()=>data+'window.NCIMG='+JSON.stringify(IM)+';'));
console.log('guide species',D.guide,'index',fs.statSync('dist/index.html').size,'one',fs.statSync('dist/one.html').size);
