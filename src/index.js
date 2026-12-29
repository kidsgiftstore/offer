/* KidsGift Worker: clean URLs (/blog/slug, /category/id), SEO tags, 404s, sitemap and robots.
   Static files are served from the "public" folder through the ASSETS binding. */
const slugf=s=>String(s).toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const enc=encodeURIComponent;
const E=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const XML=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const catPath=(id,sub)=>'/category/'+enc(id)+(sub?'/'+slugf(sub):'');

function buildSlugs(D){
  const map={};
  const add=(kind,it,title)=>{let s=slugf(it.slug||title)||kind+'-'+it.id,b=s,n=2;while(map[s])s=b+'-'+n++;map[s]={kind,it};it._slug=s};
  (D.products||[]).filter(p=>p.active!==false).forEach(p=>add('prod',p,p.title));
  (D.hero||[]).filter(h=>h.active!==false).forEach(h=>{
    const linked=h.pid&&(D.products||[]).find(p=>p.id===h.pid&&p.active!==false);
    if(linked)h._slug=linked._slug;else add('hero',h,h.name);
  });
  return map;
}
async function getJSON(env,origin,path){
  try{const r=await env.ASSETS.fetch(new Request(origin+path));if(!r.ok)return null;return await r.json()}catch(e){return null}
}
async function getAsset(env,origin,path){return env.ASSETS.fetch(new Request(origin+path))}

function faqFromBody(b){
  const L=String(b||'').replace(/\r/g,'').split('\n');let s=-1,lv=0;
  for(let i=0;i<L.length;i++){const m=L[i].match(/^(#{2,4})\s+(.*)/);if(m&&/faq|frequently asked/i.test(m[2])){s=i;lv=m[1].length;break}}
  if(s<0)return[];
  const out=[];let q=null;
  const st=x=>x.replace(/\*\*|__|`/g,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/\*(.+?)\*/g,'$1').replace(/^\s*[-*]\s+/,'').trim();
  for(let i=s+1;i<L.length;i++){
    const l=L[i],h=l.match(/^(#{2,6})\s+(.*)/);
    if(h){if(h[1].length<=lv)break;if(q)out.push(q);q={q:st(h[2]).replace(/^(Q\d*[.:)]\s*|\d+[.)]\s*)/i,''),a:''};continue}
    let m=l.match(/^\s*(?:\d+[.)]\s*)?\*\*(.+?\?)\*\*\s*(.*)$/);
    if(m){if(q)out.push(q);q={q:st(m[1]),a:st(m[2])};continue}
    m=l.match(/^\s*Q\d*[.:)]\s*(.+)$/i);if(m){if(q)out.push(q);q={q:st(m[1]),a:''};continue}
    m=l.match(/^\s*A\d*[.:)]\s*(.*)$/i);if(m&&q){q.a=(q.a+' '+st(m[1])).trim();continue}
    if(q&&l.trim())q.a=(q.a+' '+st(l)).trim();
  }
  if(q)out.push(q);
  return out.filter(x=>x.q&&x.a).slice(0,10);
}

function inject(html,m,base){
  const url=base+m.path;
  const set=(id,attr,val)=>{html=html.replace(new RegExp('(<(?:meta|link)[^>]*\\sid="'+id+'"[^>]*?\\s'+attr+'=")[^"]*(")'),(x,a,b)=>a+E(val)+b)};
  html=html.replace(/<title>[\s\S]*?<\/title>/,()=>'<title>'+E(m.title)+'</title>');
  set('md','content',m.desc);set('cn','href',url);
  set('ogti','content',m.title);set('ogd','content',m.desc);set('ogu','content',url);set('ogt','content',m.type||'website');
  const im=m.image||'logo.png';
  set('ogi','content',/^https?:/i.test(im)?im:base+'/'+im.replace(/^\/+/,''));
  set('rb','content',m.noindex?'noindex,follow':'index,follow,max-image-preview:large');
  const ld=(m.ld||[]).map(o=>'<script type="application/ld+json" class="ldj">'+JSON.stringify(o).replace(/</g,'\\u003c')+'</script>').join('');
  if(ld)html=html.replace('</head>',()=>ld+'</head>');
  html=html.replace('<div id="app"></div>',()=>'<div id="app"><noscript><h1>'+E(m.h1||m.title)+'</h1><p>'+E(m.desc)+'</p></noscript></div>');
  return html;
}

function buildSitemap(D,B,base){
  const x=[],today=new Date().toISOString().slice(0,10);
  const add=(p,d)=>x.push('<url><loc>'+XML(base+p)+'</loc>'+(d?'<lastmod>'+d+'</lastmod>':'')+'</url>');
  const act=(D.products||[]).filter(p=>p.active!==false&&!p.dummy),live=(B.posts||[]).filter(p=>p.live!==false);
  add('/',today);
  add('/category',today);
  if(act.some(p=>p.badge||p.deal||(+p.mrp>+p.price&&+p.price>0)))add('/deals',today);
  if(live.length)add('/blog',live.map(p=>p.date||'').sort().pop()||today);
  live.forEach(p=>add('/blog/'+enc(p.slug),p.date||today));
  const SL=buildSlugs(D);
  Object.keys(SL).forEach(k=>{const e=SL[k];if(!e.it.dummy)add('/product/'+enc(k),today)});
  (D.categories||[]).forEach(c=>{
    if(!act.some(p=>p.category===c.id))return;
    add(catPath(c.id),today);
    (c.subs||[]).forEach(sn=>{if(act.some(p=>p.category===c.id&&p.sub===sn))add(catPath(c.id,sn),today)});
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+x.join('\n')+'\n</urlset>\n';
}

export default{
  async fetch(request,env){
    const url=new URL(request.url),origin=url.origin;
    if(request.method!=='GET'&&request.method!=='HEAD')return env.ASSETS.fetch(request);
    const path=url.pathname.replace(/\/+$/,'')||'/';
    try{
      const D=(await getJSON(env,origin,'/products.json'))||{settings:{},categories:[],products:[]};
      const B=(await getJSON(env,origin,'/blog.json'))||{posts:[]};
      const base=((D.settings&&D.settings.siteUrl)||origin).replace(/\/+$/,'');
      const P=new URLSearchParams(url.search);

      if(path==='/robots.txt')return new Response('User-agent: *\nAllow: /\nDisallow: /admin.html\n\nSitemap: '+base+'/sitemap.xml\n',{headers:{'content-type':'text/plain; charset=utf-8'}});
      if(path==='/sitemap.xml')return new Response(buildSitemap(D,B,base),{headers:{'content-type':'application/xml; charset=utf-8','cache-control':'public, max-age=3600'}});

      /* old ?p= style links -> clean URLs (301) */
      if(path==='/'&&url.search){
        let to='';
        if(P.get('p'))to='/blog/'+enc(P.get('p'));
        else if(P.has('blog'))to='/blog';
        else if(P.has('deals'))to='/deals';
        else if(P.get('c')){const c=(D.categories||[]).find(k=>k.id===P.get('c'));to=catPath(P.get('c'),P.get('s')&&c&&(c.subs||[]).includes(P.get('s'))?P.get('s'):'')}
        if(to)return Response.redirect(origin+to,301);
        return env.ASSETS.fetch(request);
      }

      let m=null,m2;
      const live=(B.posts||[]).filter(p=>p.live!==false);
      const act=(D.products||[]).filter(p=>p.active!==false);
      if(path==='/deals'){
        const d=act.filter(p=>!p.dummy&&(p.badge||p.deal||(+p.mrp>+p.price&&+p.price>0)));
        m={path:'/deals',title:'Deals & Offers on Kids Gifts | KidsGift',desc:'Latest offers on toys, games and gifts for kids. Hand-picked deals with the best prices.',noindex:!d.length,h1:'Deals & Offers'};
      }else if(path==='/blog'){
        m={path:'/blog',title:'Blog: Kids Gift Guides & Ideas | KidsGift',desc:'Gift guides, toy ideas and smart buying tips for every age, with the best Amazon deals for kids.',noindex:!live.length,h1:'KidsGift Blog'};
      }else if(m2=path.match(/^\/blog\/([^\/]+)$/)){
        const slug=decodeURIComponent(m2[1]),p=live.find(x=>x.slug===slug);
        if(p){
          const d=p.desc||p.title,u=base+'/blog/'+enc(p.slug);
          const faq=((p.faq||[]).filter(f=>f.q&&f.a).length?p.faq:faqFromBody(p.body));
          const ld=[
            {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:base+'/'},{'@type':'ListItem',position:2,name:'Blog',item:base+'/blog'},{'@type':'ListItem',position:3,name:p.title,item:u}]},
            {'@context':'https://schema.org','@type':'Article',headline:p.title,description:d,image:p.image?[/^https?:/i.test(p.image)?p.image:base+'/'+p.image.replace(/^\/+/,'')]:undefined,datePublished:p.date,mainEntityOfPage:u}
          ];
          if(faq.length)ld.push({'@context':'https://schema.org','@type':'FAQPage',mainEntity:faq.map(f=>({'@type':'Question',name:f.q,acceptedAnswer:{'@type':'Answer',text:f.a}}))});
          m={path:'/blog/'+enc(p.slug),title:p.mtitle||(p.title+' | KidsGift'),desc:d,image:p.image,type:'article',h1:p.title,ld};
        }
      }else if(m2=path.match(/^\/product\/([^\/]+)$/)){
        const slug=decodeURIComponent(m2[1]),ent=buildSlugs(D)[slug];
        if(ent){
          const it=ent.it,isP=ent.kind==='prod',name=isP?it.title:it.name;
          const dsc=(it.desc||(isP?it.deal:'')||('Check the latest price and details of '+name+'.')).replace(/\s+/g,' ').slice(0,160);
          const abs=u=>/^https?:/i.test(u)?u:base+'/'+String(u).replace(/^\/+/,'');
          const shots=[it.image].concat(it.images||[]).filter(Boolean).map(abs);
          const cat=isP?(D.categories||[]).find(k=>k.id===it.category):null,u=base+'/product/'+enc(slug);
          const crumbs=[{'@type':'ListItem',position:1,name:'Home',item:base+'/'}];
          if(cat)crumbs.push({'@type':'ListItem',position:2,name:cat.name,item:base+catPath(cat.id)});
          crumbs.push({'@type':'ListItem',position:crumbs.length+1,name,item:u});
          m={path:'/product/'+enc(slug),title:name+' | KidsGift',desc:dsc,image:it.image,noindex:!!it.dummy,h1:name,ld:[
            {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:crumbs},
            {'@context':'https://schema.org','@type':'Product',name,image:shots,description:dsc}]};
        }
      }else if(path==='/category'){
        m={path:'/category',title:'All Kids Gift Categories | KidsGift',desc:'Browse all kids gift categories: birthday gifts, toys, learning, baby gifts and more.',h1:'All Categories'};
      }else if(m2=path.match(/^\/category\/([^\/]+)(?:\/([^\/]+))?$/)){
        const id=decodeURIComponent(m2[1]),c=(D.categories||[]).find(k=>k.id===id);
        let sub='',ok=!!c;
        if(c&&m2[2]){sub=(c.subs||[]).find(x=>slugf(x)===decodeURIComponent(m2[2]))||'';ok=!!sub}
        if(ok){
          const f=act.filter(p=>p.category===id&&(!sub||p.sub===sub)),real=f.filter(p=>!p.dummy).length,nm=sub||c.name;
          const intro=(!sub&&c.desc)||('Hand-picked '+nm.toLowerCase()+' ideas and the latest offers. Tap Buy to check today\'s price.');
          m={path:catPath(id,sub),title:nm+' - Gift Ideas & Deals | KidsGift',desc:intro.slice(0,160),noindex:!real,h1:nm};
        }
      }
      if(m){
        const r=await getAsset(env,origin,'/');
        const html=inject(await r.text(),m,base);
        return new Response(html,{status:200,headers:{'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=0, must-revalidate'}});
      }
      /* only real 404s for our own routes; everything else (home, files, ?q= search) goes to the static assets */
      if(path==='/'||!/^\/(blog|category|deals|product)(\/|$)/.test(path))return env.ASSETS.fetch(request);
      const r404=await getAsset(env,origin,'/404');
      return new Response(await r404.text(),{status:404,headers:{'content-type':'text/html; charset=utf-8'}});
    }catch(e){
      return env.ASSETS.fetch(request);
    }
  }
};
