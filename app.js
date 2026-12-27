const KEY='cine-club-library-v1';
let items=JSON.parse(localStorage.getItem(KEY)||'[]');
let filter='all';
const results=document.getElementById('results'),empty=document.getElementById('empty');
function save(){localStorage.setItem(KEY,JSON.stringify(items));render()}
function render(){
 const shown=items.filter(x=>filter==='all'||x.status===filter);
 results.innerHTML='';
 shown.forEach(item=>{
  const card=document.createElement('article');card.className='card';
  const title=document.createElement('h3');title.textContent=item.title;
  const meta=document.createElement('p');meta.textContent=(item.kind==='tv'?'Сериал':'Фильм')+(item.year?' · '+item.year:'');
  const select=document.createElement('select');
  [['want','Хочу посмотреть'],['watching','Смотрю'],['watched','Просмотрено'],['favorite','Любимое']].forEach(([v,l])=>{let o=document.createElement('option');o.value=v;o.textContent=l;o.selected=item.status===v;select.append(o)});
  select.onchange=()=>{item.status=select.value;save()};
  const del=document.createElement('button');del.className='tab';del.textContent='Удалить';del.onclick=()=>{items=items.filter(x=>x.id!==item.id);save()};
  card.append(title,meta,select,document.createTextNode(' '),del);results.append(card);
 });
 empty.style.display=shown.length?'none':'block';
 document.getElementById('count').textContent=items.length+' записей';
}
document.querySelectorAll('.tab[data-status]').forEach(b=>b.onclick=()=>{filter=b.dataset.status;document.querySelectorAll('.tab[data-status]').forEach(x=>x.classList.toggle('active',x===b));render()});
async function search(){
 const q=document.getElementById('search').value.trim();if(!q)return;
 const box=document.getElementById('trending');box.innerHTML='<p class="muted">Ищем…</p>';
 try{
  const r=await fetch('/api/search?q='+encodeURIComponent(q));const data=await r.json();
  if(!r.ok)throw new Error(data.error||'Search unavailable');
  box.innerHTML='';
  (data.results||[]).slice(0,8).forEach(m=>{
   const title=m.title||m.name||'Без названия';
   const card=document.createElement('article');card.className='card';
   const h=document.createElement('h3');h.textContent=title;
   const p=document.createElement('p');p.textContent=(m.media_type==='tv'?'Сериал':'Фильм')+' · '+((m.release_date||m.first_air_date||'').slice(0,4));
   const add=document.createElement('button');add.className='action';add.textContent='Добавить';
   add.onclick=()=>{if(!items.some(x=>x.tmdb_id===m.id)){items.push({id:Date.now()+Math.random(),tmdb_id:m.id,title,year:(m.release_date||m.first_air_date||'').slice(0,4),kind:m.media_type==='tv'?'tv':'movie',status:'want'});save()}};
   card.append(h,p,add);box.append(card);
  });
  if(!box.children.length)box.textContent='Ничего не найдено.';
 }catch(e){box.innerHTML='<p class="muted">Поиск пока не подключён. Добавь TMDB_READ_TOKEN в настройки Vercel.</p>'}
}
document.getElementById('searchBtn').onclick=search;
document.getElementById('search').addEventListener('keydown',e=>{if(e.key==='Enter')search()});
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('/public/sw.js').catch(()=>{}));
render();
