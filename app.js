'use strict';

const KEY = 'cine-club-library-v1';
let items = [];
let filter = 'all';
let libraryType = 'movie';
const HISTORY_KEY = 'cine-club-watch-history-v1';
let watchHistory = [];
try { const storedHistory = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); watchHistory = Array.isArray(storedHistory) ? storedHistory : []; } catch (_) { watchHistory = []; }

try {
  const saved = localStorage.getItem(KEY);
  const parsed = saved ? JSON.parse(saved) : [];
  items = Array.isArray(parsed) ? parsed : [];
} catch (error) {
  console.error('Не удалось прочитать кинотеку:', error);
}

const results = document.getElementById('results');
const empty = document.getElementById('empty');
const count = document.getElementById('count');
const searchInput = document.getElementById('search');
const searchButton = document.getElementById('searchBtn');
const trending = document.getElementById('trending');

const APP_URL = 'https://cine-club-six.vercel.app';
const SUPABASE_URL = 'https://lslifalvklofsbzawxro.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VsU8b1Kt6IULSEIwUmLqkA_VxS0zkF7';
const supabaseClient = window.supabase && window.supabase.createClient
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
  : null;
let currentUser = null;
let authMode = 'login';
let lastLoadedUser = null;
let userCollections = [];
let watchRooms = [];
let calendarCursor = new Date();
let activeUserCollectionId = null;

const authModal = document.getElementById('authModal');
const accountButton = document.getElementById('accountBtn');
const accountLabel = document.getElementById('accountLabel');
const authForm = document.getElementById('authForm');
const authMessage = document.getElementById('authMessage');

function showAuthMessage(message, isError) {
  if (!authMessage) return;
  authMessage.textContent = message || '';
  authMessage.classList.toggle('error', Boolean(isError));
}
function openAuth() {
  if (!authModal) return;
  authModal.classList.add('open');
  authModal.setAttribute('aria-hidden', 'false');
  showAuthMessage('');
}
function closeAuth() {
  if (!authModal) return;
  authModal.classList.remove('open');
  authModal.setAttribute('aria-hidden', 'true');
}
function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === 'signup';
  document.getElementById('authTitle').textContent = signup ? 'Создать аккаунт' : 'Добро пожаловать';
  document.getElementById('authHint').textContent = signup
    ? 'Создай аккаунт CINÉ CLUB. Сейчас регистрация готова к тестированию; для открытия её всем пользователям подключим бесплатную отправку писем.'
    : 'Войди, чтобы открыть свою личную кинотеку.';
  document.getElementById('authName').style.display = signup ? 'block' : 'none';
  document.getElementById('authName').parentElement.style.display = signup ? 'grid' : 'none';
  document.getElementById('authSubmit').textContent = signup ? 'Создать аккаунт' : 'Войти';
  document.getElementById('authMode').textContent = signup ? 'У меня уже есть аккаунт' : 'Создать аккаунт';
  document.getElementById('forgotPassword').style.display = signup ? 'none' : 'block';
  document.getElementById('authPassword').autocomplete = signup ? 'new-password' : 'current-password';
  showAuthMessage('');
}
function updateAccountUI() {
  if (!accountButton) return;
  if (currentUser) {
    accountLabel.textContent = currentUser.email || 'Мой аккаунт';
    accountButton.textContent = 'Выйти';
  } else {
    accountLabel.textContent = 'Гость';
    accountButton.textContent = 'Войти';
  }
}
function dbItem(item) {
  return {
    user_id: currentUser.id,
    tmdb_id: Number(item.tmdb_id),
    media_type: item.kind === 'tv' ? 'tv' : 'movie',
    title: item.title || 'Без названия',
    poster_path: item.poster_url || null,
    overview: item.overview || '',
    release_date: item.year || null,
    genres: Array.isArray(item.genres) ? item.genres : [],
    status: item.status || 'want',
    rating: item.my_rating ? Number(item.my_rating) : null,
    notes: item.notes || '',
    series_progress: item.kind === 'tv' ? (item.series_progress || {}) : {}
  };
}
const SYNC_PENDING_KEY = 'cine-club-sync-pending-v1';
async function syncLibrary() {
  if (!supabaseClient || !currentUser) return;
  if (!navigator.onLine) {
    localStorage.setItem(SYNC_PENDING_KEY, '1');
    return;
  }
  const payload = items.filter(item => item.tmdb_id).map(dbItem);
  if (!payload.length) {
    localStorage.removeItem(SYNC_PENDING_KEY);
    return;
  }
  try {
    const { error } = await supabaseClient.from('library_items').upsert(payload, {
      onConflict: 'user_id,tmdb_id,media_type'
    });
    if (error) throw error;
    localStorage.removeItem(SYNC_PENDING_KEY);
    updateOfflineStatus();
  } catch (error) {
    localStorage.setItem(SYNC_PENDING_KEY, '1');
    console.error('Ошибка синхронизации кинотеки:', error);
    if (navigator.onLine) showAuthMessage('Изменения сохранены на устройстве и синхронизируются при восстановлении соединения.', true);
  }
}
async function loadAccountLibrary(user) {
  if (!supabaseClient || !user || lastLoadedUser === user.id) return;
  lastLoadedUser = user.id;
  const { data, error } = await supabaseClient.from('library_items').select('*').order('created_at', { ascending: false });
  if (error) {
    console.error('Ошибка загрузки кинотеки:', error);
    const localCopy = localStorage.getItem(KEY + ':' + user.id);
    if (localCopy) {
      try {
        const cachedItems = JSON.parse(localCopy);
        if (Array.isArray(cachedItems)) {
          items = cachedItems;
          localStorage.setItem(KEY, JSON.stringify(items));
          render();
          showAuthMessage('Офлайн-копия твоей кинотеки загружена. Изменения синхронизируются при подключении.', false);
          return;
        }
      } catch (_) {}
    }
    showAuthMessage('Не удалось загрузить кинотеку. Подключись к интернету или открой сохранённую кинотеку на этом устройстве.', true);
    return;
  }
  const migrationKey = 'cine-club-import-v1';
  const importedUser = localStorage.getItem(migrationKey);
  if ((!data || data.length === 0) && items.length > 0 && !importedUser) {
    const shouldImport = confirm('Нашли кинотеку, сохранённую на этом устройстве. Перенести её в аккаунт?');
    if (shouldImport) await syncLibrary();
    else {
      items = [];
      localStorage.setItem(KEY, '[]');
      render();
    }
    localStorage.setItem(migrationKey, user.id);
    return;
  }
  items = (data || []).map(row => ({
    id: row.id,
    tmdb_id: row.tmdb_id,
    title: row.title,
    year: row.release_date || '',
    kind: row.media_type,
    status: row.status,
    poster_url: row.poster_path || '',
    overview: row.overview || '',
    genres: Array.isArray(row.genres) ? row.genres : [],
    rating: 0,
    my_rating: row.rating ? Number(row.rating) : null,
    notes: row.notes || '',
    series_progress: row.series_progress || {}
  }));
  localStorage.setItem(KEY, JSON.stringify(items));
  localStorage.setItem(KEY + ':' + user.id, JSON.stringify(items));
  localStorage.setItem(migrationKey, user.id);
  render();
}
async function startSocialLogin(provider) {
  if (!supabaseClient) return showAuthMessage('Сервис аккаунтов пока не загрузился. Обнови страницу.', true);
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider,
    options: { redirectTo: APP_URL }
  });
  if (error) showAuthMessage(error.message, true);
}


function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
    if (currentUser) {
      localStorage.setItem(KEY + ':' + currentUser.id, JSON.stringify(items));
      localStorage.setItem(SYNC_PENDING_KEY, '1');
      syncLibrary();
    }
    render();
  } catch (error) {
    console.error('Не удалось сохранить кинотеку:', error);
    alert('Не удалось сохранить изменения. Возможно, память браузера заполнена.');
  }
}

function poster(node, url, title) {
  if (!url) return;
  let source = url;
  // Старые записи хранят прямые ссылки TMDB — переводим их на прокси нашего сайта.
  if (typeof source === 'string' && source.includes('image.tmdb.org/t/p/')) {
    const marker = source.indexOf('/t/p/');
    const path = source.slice(marker).replace(/^\/t\/p\/(?:w\d+|original)/, '');
    source = '/api/poster?path=' + encodeURIComponent(path);
  } else if (typeof source === 'string' && /^\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)$/i.test(source)) {
    source = '/api/poster?path=' + encodeURIComponent(source);
  }
  const img = el('img');
  img.src = source;
  img.alt = title || 'Постер';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.onerror = () => {
    img.alt = 'Постер недоступен';
    img.style.display = 'none';
  };
  img.style.cssText = 'width:100%;max-width:100%;aspect-ratio:2/3;object-fit:cover;border-radius:10px;display:block;margin:0 auto 12px;background:#29252d;';
  node.append(img);
}



// Lightweight taste-based recommendations from the currently loaded popular titles.
// Recommendations only become personalized when the library contains genre information.
let latestTrending = [];
let recommendationGenresPromise=null;
async function renderPersonalRecommendations(candidates) {
  const box=document.getElementById('personalRecommendations');
  if(!box)return;
  const pool=(candidates||latestTrending||[]).filter(media=>media&&media.id&&!isAlreadySaved(media.id,media.media_type==='tv'?'tv':'movie'));
  if(!pool.length){showMessage(box,'Подборка скоро появится — попробуй обновить страницу.');return;}

  // TMDB trending/search items carry genre_ids; convert them to the same
  // localized genre names stored with titles in the user's library.
  if(!movieGenreList.length&&!tvGenreList.length){
    if(!recommendationGenresPromise){
      recommendationGenresPromise=fetch('/api/genres',{cache:'force-cache'})
        .then(response=>response.ok?response.json():null)
        .then(data=>{if(data){movieGenreList=data.movie||[];tvGenreList=data.tv||[];}})
        .catch(error=>console.warn('Recommendation genres unavailable:',error));
    }
    await recommendationGenresPromise;
  }
  const genreNameById=new Map();
  [...movieGenreList,...tvGenreList].forEach(genre=>{
    if(genre&&genre.id!=null&&genre.name)genreNameById.set(Number(genre.id),String(genre.name).trim().toLowerCase());
  });

  const taste=new Map();
  const kindCounts={movie:0,tv:0};
  items.forEach(item=>{
    const kind=item.kind==='tv'?'tv':'movie';
    kindCounts[kind]++;
    const weight=item.status==='watched'||item.status==='favorite'?3:item.status==='watching'?2:1;
    (Array.isArray(item.genres)?item.genres:[]).forEach(genre=>{
      const key=String(genre).trim().toLowerCase();
      if(key)taste.set(key,(taste.get(key)||0)+weight);
    });
  });
  const feedback=getRecommendationFeedback();
  // Feedback teaches the genre profile too: likes strengthen genres,
  // dislikes gently lower their weight for future suggestions.
  Object.values(feedback).forEach(entry=>{
    if(!entry||typeof entry==='string'||!Array.isArray(entry.genres))return;
    const value=entry.value==='like'?2:entry.value==='dislike'?-2:0;
    if(!value)return;
    entry.genres.forEach(genre=>{
      const name=typeof genre==='string'
        ?genre.trim().toLowerCase()
        :genreNameById.get(Number(genre));
      if(name)taste.set(name,(taste.get(name)||0)+value);
    });
  });
  const hasTaste=taste.size>0;
  const preferredKind=kindCounts.tv>kindCounts.movie?'tv':'movie';
  const feedbackPool=pool.filter(media=>getRecommendationFeedbackValue(feedback[(media.media_type==='tv'?'tv':'movie')+':'+media.id])!=='dislike');
  const ranked=feedbackPool.map((media,index)=>{
    const kind=media.media_type==='tv'?'tv':'movie';
    const names=[
      ...(Array.isArray(media.genres)?media.genres:[]).map(value=>String(value).trim().toLowerCase()),
      ...(Array.isArray(media.genre_ids)?media.genre_ids.map(id=>genreNameById.get(Number(id))).filter(Boolean):[])
    ];
    const uniqueGenres=[...new Set(names)];
    const genreScore=uniqueGenres.reduce((sum,genre)=>sum+(taste.get(genre)||0),0);
    const kindBonus=hasTaste&&kind===preferredKind?0.35:0;
    const popularity=Number(media.popularity)||0;
    const rating=Number(media.vote_average||media.rating)||0;
    const feedbackBoost=feedback[kind+':'+media.id]==='like'?100:0;
    return {media,score:genreScore+kindBonus+feedbackBoost,popularity,rating,index};
  }).sort((a,b)=>{
    if(b.score!==a.score)return b.score-a.score;
    return (b.popularity-a.popularity)||(b.rating-a.rating)||(a.index-b.index);
  });

  // Keep the shelf full: show the closest genre matches first, then fill
  // remaining slots with well-rated popular titles the user hasn't saved.
  const selected=ranked.slice(0,6);
  box.innerHTML='';
  const caption=document.querySelector('#recommendSection .recommend-caption');
  if(caption)caption.textContent=hasTaste
    ?'Подборка учится на твоих просмотрах и оценках · каждый выбор влияет на следующие рекомендации'
    :'Популярные истории для знакомства · со временем подборка станет персональной';
  selected.forEach(entry=>{
    const media=entry.media;
    const names=[
      ...(Array.isArray(media.genres)?media.genres:[]).map(value=>String(value).trim().toLowerCase()),
      ...(Array.isArray(media.genre_ids)?media.genre_ids.map(id=>genreNameById.get(Number(id))).filter(Boolean):[])
    ];
    const matched=[...new Set(names)].filter(name=>(taste.get(name)||0)>0).sort((a,b)=>(taste.get(b)||0)-(taste.get(a)||0));
    let reason;
    if(matched.length){
      const genre=matched[0];
      const count=taste.get(genre)||0;
      reason=count>=5?'Ты часто выбираешь '+genre:'Потому что тебе нравится '+genre;
    }else if(hasTaste){
      reason='Новая история за пределами привычных жанров';
    }else{
      reason=Number(media.vote_average||media.rating)>=7.5?'Высокая оценка зрителей':'Популярная история для знакомства';
    }
    createMediaCard(media,box,reason);
  });
}

function viewingEventToRow(entry,userId) {
  return {user_id:userId,source_id:String(entry.id),tmdb_id:Number(entry.tmdb_id),kind:entry.kind==='tv'?'tv':'movie',title:entry.title||'Без названия',poster_url:entry.poster_url||'',year:String(entry.year||''),action:entry.action||'Обновлён статус',watched_at:new Date(Number(entry.at)).toISOString()};
}
let viewingHistorySyncUser=null;
async function syncViewingHistory(userId) {
  if(!supabaseClient||!userId||viewingHistorySyncUser===userId)return;
  viewingHistorySyncUser=userId;
  try {
    const localRows=watchHistory.filter(entry=>entry?.id&&entry?.tmdb_id&&Number.isFinite(Number(entry.at))).map(entry=>viewingEventToRow(entry,userId));
    if(localRows.length){
      const {error:saveError}=await supabaseClient.from('viewing_events').upsert(localRows,{onConflict:'user_id,source_id'});
      if(saveError)throw saveError;
    }
    const {data,error}=await supabaseClient.from('viewing_events').select('source_id,tmdb_id,kind,title,poster_url,year,action,watched_at').eq('user_id',userId).order('watched_at',{ascending:false}).limit(200);
    if(error)throw error;
    const merged=new Map(watchHistory.map(entry=>[String(entry.id),entry]));
    (data||[]).forEach(row=>merged.set(String(row.source_id),{id:String(row.source_id),tmdb_id:Number(row.tmdb_id),kind:row.kind,title:row.title,poster_url:row.poster_url||'',year:row.year||'',action:row.action,at:new Date(row.watched_at).getTime()}));
    watchHistory=[...merged.values()].sort((x,y)=>Number(y.at)-Number(x.at)).slice(0,200);
    localStorage.setItem(HISTORY_KEY,JSON.stringify(watchHistory));
    renderStatistics();
  } catch(error) {
    console.warn('Не удалось синхронизировать календарь просмотров:',error);
  } finally {
    viewingHistorySyncUser=null;
  }
}
function recordWatchActivity(item, action) {
  if (!item || !item.tmdb_id) return;
  const entry={id:String(item.tmdb_id)+':'+Date.now(),tmdb_id:Number(item.tmdb_id),kind:item.kind==='tv'?'tv':'movie',title:item.title||'Без названия',poster_url:item.poster_url||'',year:item.year||'',action:action||'Обновлён статус',at:Date.now()};
  watchHistory.unshift(entry);
  watchHistory=watchHistory.slice(0,200);
  try { localStorage.setItem(HISTORY_KEY,JSON.stringify(watchHistory)); } catch(error) { console.warn('Не удалось сохранить историю:',error); }
  if(currentUser)syncViewingHistory(currentUser.id);
}
function renderStatistics() {
  const overview=document.getElementById('statsOverview');
  if(!overview)return;
  const watched=items.filter(item=>item.status==='watched').length;
  const series=items.filter(item=>item.kind==='tv').length;
  const films=items.filter(item=>item.kind!=='tv').length;
  const rated=items.filter(item=>Number(item.my_rating)>0);
  const avg=rated.length?(rated.reduce((sum,item)=>sum+Number(item.my_rating),0)/rated.length).toFixed(1):'—';
  const cards=[['В кинотеке',items.length,'фильмов и сериалов'],['Просмотрено',watched,'завершённых историй'],['Фильмы / сериалы',films+' / '+series,'в твоей коллекции'],['Средняя оценка',avg,'из 10 · '+rated.length+' оценок']];
  overview.innerHTML='';
  cards.forEach(([label,value,note])=>{const card=el('article',undefined,'stats-metric');card.append(el('span',label),el('strong',String(value)),el('small',note));overview.append(card);});
  const now=new Date();
  const monthNames=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
  const season=now.getMonth()>=2&&now.getMonth()<=4?'Весна':now.getMonth()>=5&&now.getMonth()<=7?'Лето':now.getMonth()>=8&&now.getMonth()<=10?'Осень':'Зима';
  const note=document.getElementById('statsSeasonNote');if(note)note.textContent=season+' '+now.getFullYear()+' · '+monthNames[now.getMonth()]+' — время новых историй.';
  const genreScores=new Map();
  items.forEach(item=>(Array.isArray(item.genres)?item.genres:[]).forEach(genre=>{const key=String(genre).trim();if(key)genreScores.set(key,(genreScores.get(key)||0)+(item.status==='watched'||item.status==='favorite'?3:1));}));
  const genreBox=document.getElementById('statsGenres');genreBox.innerHTML='';
  const topGenres=[...genreScores.entries()].sort((x,y)=>y[1]-x[1]).slice(0,6);const maxGenre=topGenres[0]?.[1]||1;
  topGenres.forEach(([name,value])=>{const row=el('div',undefined,'stats-bar-row');const head=el('div',undefined,'stats-bar-head');head.append(el('strong',name),el('span',String(value)));const track=el('div',undefined,'stats-bar-track');const fill=el('span');fill.style.width=(value/maxGenre*100)+'%';track.append(fill);row.append(head,track);genreBox.append(row);});
  const genreEmpty=document.getElementById('statsGenresEmpty');if(genreEmpty)genreEmpty.hidden=topGenres.length>0;
  const ratingBox=document.getElementById('statsRatings');ratingBox.innerHTML='';
  const ratingCounts=Array.from({length:10},(_,i)=>rated.filter(item=>Number(item.my_rating)===10-i).length);
  ratingCounts.forEach((value,i)=>{const row=el('div',undefined,'stats-rating-row');row.append(el('span',String(10-i)),el('div',undefined,'stats-rating-track'));const track=row.children[1],fill=el('span');fill.style.width=(rated.length?value/rated.length*100:0)+'%';track.append(fill);row.append(el('small',String(value)));ratingBox.append(row);});
  const calendar=document.getElementById('statsCalendar');calendar.innerHTML='';
  const year=calendarCursor.getFullYear(),month=calendarCursor.getMonth(),first=new Date(year,month,1),offset=(first.getDay()+6)%7,days=new Date(year,month+1,0).getDate();
  const eventsForDay=date=>watchHistory.filter(entry=>new Date(entry.at).toDateString()===date.toDateString());
  const activityDays=new Set(watchHistory.map(entry=>new Date(entry.at).toDateString()));
  for(let i=0;i<offset;i++){const blank=el('span',undefined,'stats-day blank');calendar.append(blank);}
  for(let day=1;day<=days;day++){const date=new Date(year,month,day);const entries=eventsForDay(date);const cell=el('button',String(day),'stats-day'+(activityDays.has(date.toDateString())?' active':''));cell.type='button';cell.title=entries.length?entries.map(entry=>entry.title).join(', '):date.toLocaleDateString('ru-RU');cell.setAttribute('aria-label',date.toLocaleDateString('ru-RU')+(entries.length?': '+entries.map(entry=>entry.title).join(', '):''));cell.addEventListener('click',()=>showCalendarDay(date));calendar.append(cell);}
  const calendarLabel=document.getElementById('statsCalendarLabel');if(calendarLabel)calendarLabel.textContent=monthNames[month]+' '+year;
  const prev=document.getElementById('statsPrevMonth'),next=document.getElementById('statsNextMonth');
  if(prev)prev.onclick=()=>{calendarCursor=new Date(year,month-1,1);renderStatistics();};
  if(next)next.onclick=()=>{calendarCursor=new Date(year,month+1,1);renderStatistics();};
  showCalendarDay(new Date(year,month,Math.min(new Date().getDate(),days)));
  const monthBox=document.getElementById('statsMonths');monthBox.innerHTML='';
  const monthStats=[];
  for(let i=5;i>=0;i--){const d=new Date(year,month-i,1);const count=watchHistory.filter(entry=>{const x=new Date(entry.at);return x.getFullYear()===d.getFullYear()&&x.getMonth()===d.getMonth();}).length;monthStats.push({label:d.toLocaleDateString('ru-RU',{month:'short'}),count});}
  const maxMonth=Math.max(1,...monthStats.map(x=>x.count));
  monthStats.forEach(stat=>{const col=el('div',undefined,'stats-month-col');const value=el('strong',String(stat.count));const track=el('div',undefined,'stats-month-track');const fill=el('span');fill.style.height=(stat.count/maxMonth*100)+'%';track.append(fill);col.append(value,track,el('small',stat.label));monthBox.append(col);});
  renderWrapped(wrappedYear);
}


function showCalendarDay(date) {
  const box=document.getElementById('statsDayDetails');if(!box)return;
  const entries=watchHistory.filter(entry=>new Date(entry.at).toDateString()===date.toDateString());
  box.innerHTML='';
  const heading=el('h3',date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}));
  box.append(heading);
  if(!entries.length){box.append(el('p','В этот день пока нет отмеченных просмотров.','muted'));return;}
  entries.forEach(entry=>{
    const row=el('article',undefined,'stats-day-entry');
    if(entry.poster_url){const image=el('img');image.src=entry.poster_url;image.alt='';image.loading='lazy';row.append(image);}
    const copy=el('div',undefined,'stats-day-entry-copy');
    copy.append(el('strong',entry.title||'Без названия'),el('small',(entry.kind==='tv'?'Сериал':'Фильм')+' · '+(entry.action||'Просмотр')));
    row.append(copy);box.append(row);
  });
}

let wrappedYear = new Date().getFullYear();
let wrappedRenderToken = 0;
const wrappedCreditsCache = new Map();
async function getWrappedCredits(item) {
  const key=(item.kind==='tv'?'tv':'movie')+':'+item.tmdb_id;
  if(wrappedCreditsCache.has(key))return wrappedCreditsCache.get(key);
  const promise=fetch('/api/details?id='+encodeURIComponent(item.tmdb_id)+'&type='+(item.kind==='tv'?'tv':'movie'),{cache:'force-cache'})
    .then(async response=>{if(!response.ok)throw new Error('credits unavailable');return response.json();})
    .then(data=>({cast:(data.credits?.cast||[]).slice(0,8).map(person=>person.name).filter(Boolean),directors:(data.credits?.crew||[]).filter(person=>person.job==='Director'||person.job==='Creator').slice(0,3).map(person=>person.name).filter(Boolean)}))
    .catch(()=>({cast:[],directors:[]}));
  wrappedCreditsCache.set(key,promise);
  return promise;
}
function renderWrapped(year) {
  const root=document.getElementById('wrappedSection');
  if(!root)return;
  const token=++wrappedRenderToken;
  const y=Number(year)||new Date().getFullYear();
  const yearSelect=document.getElementById('wrappedYear');
  if(yearSelect&&yearSelect.value!==String(y))yearSelect.value=String(y);
  const yearLabel=document.getElementById('wrappedCoverYear');
  if(yearLabel)yearLabel.textContent=String(y);
  const events=watchHistory.filter(entry=>{const d=new Date(Number(entry.at)||0);return d.getFullYear()===y;});
  const viewEvents=events.filter(entry=>/Просмотрено|Завершён|серия|эпизод/i.test(String(entry.action||'')));
  const byId=new Map();
  viewEvents.forEach(entry=>{const key=String(entry.kind)+':'+String(entry.tmdb_id);const old=byId.get(key)||{...entry,eventCount:0};old.eventCount++;byId.set(key,old);});
  const yearItems=[...byId.values()].map(entry=>items.find(item=>String(item.tmdb_id)===String(entry.tmdb_id)&&item.kind===entry.kind)||entry);
  const empty=document.getElementById('wrappedEmpty'),content=document.getElementById('wrappedContent');
  if(empty)empty.hidden=yearItems.length>0;
  if(content)content.hidden=yearItems.length===0;
  const coverNote=document.getElementById('wrappedCoverNote');
  if(coverNote)coverNote.textContent=yearItems.length?('Ты оставила след в '+yearItems.length+' '+(yearItems.length===1?'истории':'историях')+'. Вот каким был твой '+y+' год в кино.'):'Твой год. Твои истории. Твой главный жанр.';
  if(!yearItems.length)return;
  const activeDays=new Set(viewEvents.map(entry=>new Date(Number(entry.at)||0).toDateString())).size;
  const filmCount=yearItems.filter(item=>item.kind!=='tv').length;
  const seriesCount=yearItems.length-filmCount;
  const metrics=[['Историй просмотрено',yearItems.length,'уникальных фильмов и сериалов'],['Фильмы',filmCount,'полнометражные истории'],['Сериалы',seriesCount,'сериальные миры'],['Кино-дни',activeDays,'дней с отметками о просмотре']];
  const metricBox=document.getElementById('wrappedMetrics');
  metricBox.innerHTML='';
  metrics.forEach(([label,value,note])=>{const card=el('article',undefined,'wrapped-metric');card.append(el('span',label),el('strong',String(value)),el('small',note));metricBox.append(card);});
  const genreCounts=new Map();
  yearItems.forEach(item=>(Array.isArray(item.genres)?item.genres:[]).forEach(genre=>{const name=String(genre).trim();if(name)genreCounts.set(name,(genreCounts.get(name)||0)+1);}));
  const genres=[...genreCounts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5);
  const genreBox=document.getElementById('wrappedGenres');genreBox.innerHTML='';
  const maxGenre=genres[0]?.[1]||1;
  genres.forEach(([name,count])=>{const row=el('div',undefined,'wrapped-genre-row');const head=el('div',undefined,'wrapped-genre-head');head.append(el('strong',name),el('span',count+' '+(count===1?'история':'историй')));const track=el('div',undefined,'wrapped-genre-track');const fill=el('span');fill.style.width=(count/maxGenre*100)+'%';track.append(fill);row.append(head,track);genreBox.append(row);});
  const topGenre=genres[0]?.[0]||'Пока без жанра';
  const topGenreBox=document.getElementById('wrappedTopGenre');
  if(topGenreBox){topGenreBox.querySelector('strong').textContent=topGenre;topGenreBox.querySelector('small').textContent=genres.length?'Твой самый частый жанр по просмотренным историям':'Добавляй жанры в кинотеку';}
  const mostSeen=[...byId.values()].sort((a,b)=>b.eventCount-a.eventCount)[0];
  const topFilmBox=document.getElementById('wrappedTopFilm');
  if(topFilmBox){topFilmBox.querySelector('strong').textContent=mostSeen?.title||'—';topFilmBox.querySelector('small').textContent=mostSeen?.eventCount>1?'Чаще всего возвращалась к этой истории':'Одна из главных историй твоего года';}

  const ratedYearItems=yearItems.filter(item=>Number(item.my_rating)>0||Number(item.rating)>0);
  const bestRated=[...ratedYearItems].sort((a,b)=>(Number(b.my_rating)||Number(b.rating)||0)-(Number(a.my_rating)||Number(a.rating)||0))[0];
  const discovery=document.getElementById('wrappedDiscovery');
  if(discovery){discovery.querySelector('strong').textContent=bestRated?.title||'Пока без оценки';discovery.querySelector('small').textContent=bestRated?(Number(bestRated.my_rating)>0?'Твоя оценка · '+Number(bestRated.my_rating)+'/10':'Рейтинг TMDB · '+Number(bestRated.rating).toFixed(1)+'/10'):'Оцени фильмы в своей кинотеке';}
  const bestSeries=[...yearItems].filter(item=>item.kind==='tv').sort((a,b)=>(Number(b.my_rating)||Number(b.rating)||0)-(Number(a.my_rating)||Number(a.rating)||0))[0];
  const seriesBox=document.getElementById('wrappedBestSeries');
  if(seriesBox){seriesBox.querySelector('strong').textContent=bestSeries?.title||'Год без сериалов';seriesBox.querySelector('small').textContent=bestSeries?(Number(bestSeries.my_rating)>0?'Твоя оценка · '+Number(bestSeries.my_rating)+'/10':'Самый высокооценённый сериал в подборке'):'Добавь просмотренный сериал';}
  const persona=document.getElementById('wrappedPersona');
  if(persona){
    const personaMap={'Ужасы':'Повелительница тёмных историй','Триллер':'Охотница за напряжением','Драма':'Ценительница сильных эмоций','Комедия':'Коллекционер хорошего настроения','Фантастика':'Исследовательница других миров','Фэнтези':'Путешественница по волшебным мирам','Мелодрама':'Романтик больших историй','Детектив':'Расследовательница сюжетов','Боевик':'Любительница адреналина','Приключения':'Искательница приключений','Музыка':'Поклонница историй в ритме музыки','Анимация':'Ценительница анимационных миров'};
    persona.textContent=personaMap[topGenre]|| (genres.length?'Киноманка с характером · '+topGenre:'Твой стиль ещё формируется');
  }
  const achievementBox=document.getElementById('wrappedAchievements');
  if(achievementBox){
    achievementBox.innerHTML='';
    const awards=[];
    if(yearItems.length>=10)awards.push(['✦','Десятка историй','10 и более просмотренных историй']);
    if(yearItems.length>=25)awards.push(['✧','Киномарафон','25 и более историй за год']);
    if(genres.length>=5)awards.push(['◇','Без жанровых границ','5 и более разных жанров']);
    if(seriesCount>=3)awards.push(['▤','Сериальный запой','3 и более завершённых сериала']);
    if(activeDays>=12)awards.push(['☾','Кино — это привычка','12 и более дней с просмотрами']);
    if(!awards.length)awards.push(['✧','Первый кадр','Твоя коллекция достижений только начинается']);
    awards.forEach(([symbol,title,note])=>{const row=el('div',undefined,'wrapped-award');row.append(el('span',symbol,'wrapped-award-symbol'));const copy=el('div');copy.append(el('strong',title),el('small',note));row.append(copy);achievementBox.append(row);});
  }

  const monthCounts=new Map();
  viewEvents.forEach(entry=>{const month=new Date(Number(entry.at)||0).getMonth();monthCounts.set(month,(monthCounts.get(month)||0)+1);});
  const peak=[...monthCounts.entries()].sort((a,b)=>b[1]-a[1])[0];
  const peakNames=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
  const peakBox=document.getElementById('wrappedPeakMonth');
  if(peakBox)peakBox.textContent=peak?peakNames[peak[0]]+' · '+peak[1]+' отметок о просмотре':'Пока нет данных';
  const actorBox=document.getElementById('wrappedActor'),directorBox=document.getElementById('wrappedDirector');
  if(actorBox)actorBox.textContent='Собираем фильмографию…';
  if(directorBox)directorBox.textContent='Собираем фильмографию…';
  const candidates=yearItems.filter(item=>item.tmdb_id).slice(0,10);
  Promise.all(candidates.map(async item=>({item,credits:await getWrappedCredits(item)}))).then(results=>{
    if(token!==wrappedRenderToken)return;
    const actors=new Map(),directors=new Map();
    results.forEach(({credits})=>{credits.cast.forEach(name=>actors.set(name,(actors.get(name)||0)+1));credits.directors.forEach(name=>directors.set(name,(directors.get(name)||0)+1));});
    const actor=[...actors.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||'Недостаточно данных';
    const director=[...directors.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||'Недостаточно данных';
    if(actorBox)actorBox.textContent=actor;
    if(directorBox)directorBox.textContent=director;
  });
}


document.getElementById('wrappedYear')?.addEventListener('change',event=>{wrappedYear=Number(event.target.value)||new Date().getFullYear();renderWrapped(wrappedYear);});
function renderLibraryExtras() {
  const continueBox=document.getElementById('libraryContinue');
  const continueEmpty=document.getElementById('libraryContinueEmpty');
  const historyBox=document.getElementById('libraryHistory');
  const historyEmpty=document.getElementById('libraryHistoryEmpty');
  if(!continueBox||!historyBox)return;
  continueBox.innerHTML='';
  const active=items.filter(item=>item.status==='watching');
  active.forEach(item=>{
    const card=el('article',undefined,'library-continue-card');
    card.tabIndex=0;card.setAttribute('role','button');
    const open=()=>openMediaDetails({id:item.tmdb_id,media_type:item.kind==='tv'?'tv':'movie',title:item.title});
    card.addEventListener('click',open);
    card.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}});
    poster(card,item.poster_url,item.title);
    const copy=el('div',undefined,'library-continue-copy');
    copy.append(el('strong',item.title||'Без названия'),el('small',item.kind==='tv'?'Сериал':'Фильм'));
    if(item.kind==='tv'){
      const seasons=item.series_progress?.seasons||{};
      const watched=Object.values(seasons).reduce((n,list)=>n+(Array.isArray(list)?list.length:0),0);
      copy.append(el('small',watched+' серий отмечено'));
    } else copy.append(el('small','Открой карточку, чтобы продолжить'));
    copy.append(el('span','Продолжить →','library-continue-link'));
    card.append(copy);continueBox.append(card);
  });
  if(continueEmpty)continueEmpty.hidden=active.length>0;
  historyBox.innerHTML='';
  watchHistory.slice(0,8).forEach(entry=>{
    const row=el('button',undefined,'library-history-item');row.type='button';
    const thumb=el('img');if(entry.poster_url)thumb.src=entry.poster_url;thumb.alt='';thumb.loading='lazy';
    const info=el('span',undefined,'library-history-copy');
    info.append(el('strong',entry.title),el('small',entry.action+' · '+(entry.kind==='tv'?'Сериал':'Фильм')));
    const date=el('time',new Date(entry.at).toLocaleDateString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}));
    row.append(thumb,info,date);
    row.addEventListener('click',()=>openMediaDetails({id:entry.tmdb_id,media_type:entry.kind,title:entry.title}));
    historyBox.append(row);
  });
  if(historyEmpty)historyEmpty.hidden=watchHistory.length>0;
}
document.getElementById('clearLibraryHistory')?.addEventListener('click',()=>{
  if(!watchHistory.length||!confirm('Очистить историю просмотров на этом устройстве?'))return;
  watchHistory=[];localStorage.removeItem(HISTORY_KEY);renderLibraryExtras();
});
function render() {
  if (!results || !empty) return;
  const shown = items.filter(item => (item.kind === libraryType) && (filter === 'all' || item.status === filter));
  results.innerHTML = '';
  if (count) count.textContent = shown.length + (libraryType === 'tv' ? ' сериалов' : ' фильмов');
  empty.innerHTML = libraryType === 'tv' ? 'Сериалы пока не добавлены.<br>Найди сериал и добавь его сюда.' : 'Фильмы пока не добавлены.<br>Найди фильм и добавь его сюда.';
  empty.style.display = shown.length ? 'none' : 'block';

  renderLibraryExtras();
  renderStatistics();
  shown.forEach(item => {
    const card = el('article', undefined, 'card media-card');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', 'Открыть: ' + (item.title || 'фильм'));
    card.addEventListener('click', event => {
      if (event.target.closest('button,select,textarea,input,label')) return;
      openMediaDetails({ id: item.tmdb_id, media_type: item.kind === 'tv' ? 'tv' : 'movie', title: item.title });
    });
    card.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('button,select,textarea,input,label')) {
        event.preventDefault();
        openMediaDetails({ id: item.tmdb_id, media_type: item.kind === 'tv' ? 'tv' : 'movie', title: item.title });
      }
    });
    poster(card, item.poster_url, item.title);
    card.append(
      el('h3', item.title || 'Без названия'),
      el('p', (item.kind === 'tv' ? 'Сериал' : 'Фильм') + (item.year ? ' · ' + item.year : '')),
      el('p', Array.isArray(item.genres) && item.genres.length ? item.genres.join(' · ') : '', 'muted'),
      el('p', Number(item.rating) > 0 ? '⭐ TMDB: ' + Number(item.rating).toFixed(1) : '⭐ Нет оценки')
    );

    const ratingLine = el('label', 'Моя оценка: ');
    const ratingSelect = el('select');
    const noRating = el('option', 'Не оценено');
    noRating.value = '';
    ratingSelect.append(noRating);
    for (let n = 1; n <= 10; n++) {
      const option = el('option', n + '/10');
      option.value = String(n);
      ratingSelect.append(option);
    }
    ratingSelect.value = item.my_rating ? String(item.my_rating) : '';
    ratingSelect.addEventListener('change', () => {
      item.my_rating = ratingSelect.value ? Number(ratingSelect.value) : null;
      save();
    });
    ratingLine.append(ratingSelect);

    const status = el('select');
    [
      ['want', 'Хочу посмотреть'],
      ['watching', 'Смотрю'],
      ...(item.kind === 'tv' ? [['waiting', 'Жду новый сезон']] : []),
      ['watched', item.kind === 'tv' ? 'Завершён' : 'Просмотрено'],
      ['dropped', 'Брошено'],
      ['favorite', 'Любимое']
    ].forEach(([value, label]) => {
      const option = el('option', label);
      option.value = value;
      option.selected = (item.status || 'want') === value;
      status.append(option);
    });
    status.addEventListener('change', () => {
      item.status = status.value;
      recordWatchActivity(item,'Статус: '+status.options[status.selectedIndex].text);
      save();
    });

    const del = el('button', 'Удалить', 'tab');
    del.type = 'button';
    del.addEventListener('click', () => {
      items = items.filter(entry => entry.id !== item.id);
      if (currentUser && supabaseClient) supabaseClient.from('library_items').delete().eq('user_id', currentUser.id).eq('tmdb_id', item.tmdb_id).eq('media_type', item.kind === 'tv' ? 'tv' : 'movie');
      save();
    });

    card.append(ratingLine, el('p'), status, document.createTextNode(' '), del);
    results.append(card);
  });

  empty.style.display = shown.length ? 'none' : 'block';
  if (count) count.textContent = items.length + ' записей';
  renderPersonalRecommendations(latestTrending);
}

function showMessage(container, message) {
  container.innerHTML = '';
  container.append(el('p', message, 'muted'));
}

function isAlreadySaved(id, kind) {
  return items.some(item => String(item.tmdb_id) === String(id) && item.kind === kind);
}

let activeMediaRequest = 0;
function addMediaToLibrary(media, button) {
  const title = media.localized_title || media.title || media.name || 'Без названия';
  const date = media.release_date || media.first_air_date || '';
  const kind = media.media_type === 'tv' ? 'tv' : 'movie';
  const posterUrl = media.poster_url || (media.poster_path ? '/api/poster?path=' + encodeURIComponent(media.poster_path) : '');
  if (isAlreadySaved(media.id, kind)) return;
  items.push({id:Date.now()+Math.random(),tmdb_id:media.id,title,year:date.slice(0,4),kind,status:'want',poster_url:posterUrl,genres:Array.isArray(media.genres)?media.genres.map(g=>typeof g==='string'?g:g.name):[],rating:Number(media.vote_average||media.rating||0),overview:media.overview||'',my_rating:null});
  save();
  if(button){button.textContent='Добавлено ✓';button.disabled=true;}
}
function mediaImage(path, size='w500') { return path ? '/api/poster?path=' + encodeURIComponent(path) + '&size=' + encodeURIComponent(size) : ''; }
function openMediaDetails(media) {
  const modal=document.getElementById('mediaModal'), box=document.getElementById('mediaDetails');
  if(!modal||!box)return;
  const requestId=++activeMediaRequest;
  modal.classList.add('open');modal.setAttribute('aria-hidden','false');document.body.classList.add('media-open');
  box.innerHTML='<p class="muted media-loading">Открываем кинематографическую историю…</p>';
  const type=media.media_type==='tv'?'tv':'movie';
  fetch('/api/details?id='+encodeURIComponent(media.id)+'&type='+type,{cache:'no-store'})
    .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Не удалось загрузить фильм');return data;})
    .then(data=>{if(requestId!==activeMediaRequest)return;renderMediaDetails(data);})
    .catch(error=>{if(requestId!==activeMediaRequest)return;box.innerHTML='';box.append(el('p','Не удалось загрузить подробности: '+error.message,'muted'));});
}

async function renderFranchiseCollection(data, box) {
  const collection=data.belongs_to_collection;
  if(!collection?.id)return;
  const section=el('section',undefined,'detail-section franchise-section');
  section.append(el('p','CINÉ CLUB UNIVERSE','eyebrow'),el('h3','Вселенная фильма'));
  const intro=el('div',undefined,'franchise-intro');
  if(collection.backdrop_path){const art=el('img');art.src=mediaImage(collection.backdrop_path,'w780');art.alt='';art.loading='lazy';intro.append(art);}
  const universeOpen=el('button','Открыть киновселенную ↗','action franchise-universe-open');
  universeOpen.type='button';
  universeOpen.addEventListener('click',()=>openUniverse(collection,data));
  section.append(universeOpen);
  const copy=el('div',undefined,'franchise-intro-copy');
  copy.append(el('span','КИНОКОЛЛЕКЦИЯ','franchise-label'),el('strong',collection.name||'Коллекция фильмов'),el('small','Все части этой истории — в одном месте'));
  intro.append(copy);section.append(intro);
  const isMarvel=(data.production_companies||[]).some(company=>Number(company.id)===420)||/marvel|мстител|железн.*человек|человек-паук/i.test((collection.name||'')+' '+(data.title||data.original_title||''));
  const controls=el('div',undefined,'franchise-controls');
  controls.append(el('span',isMarvel?'Киновселенная Marvel · общий список':'Порядок выхода частей','franchise-order-label'));
  const progress=el('span','Загружаем список…','franchise-progress');controls.append(progress);
  const list=el('div',undefined,'franchise-list');
  section.append(controls,list);box.append(section);
  try{
    const endpoint=isMarvel?'/api/marvel?order=story':'/api/collection?id='+encodeURIComponent(collection.id)+'&language=ru-RU';
    const response=await fetch(endpoint,{cache:'force-cache'});
    const result=await response.json();if(!response.ok)throw new Error(result.error||'Не удалось загрузить коллекцию');
    const parts=(result.parts||result.results||[]).filter(part=>part.release_date||part.title||part.name);
    const orderedParts=[...parts].sort((a,b)=>String(a.release_date||'9999').localeCompare(String(b.release_date||'9999')));
    // TMDB supplies release dates; story chronology is not inferred unless verified separately.
    const renderList=()=>{
      list.innerHTML='';
      const ordered=orderedParts;
      const seen=new Set();
      ordered.forEach((part,index)=>{
        const id=String(part.id);
        if(seen.has(id))return;seen.add(id);
        const row=el('article',undefined,'franchise-item');
        const posterUrl=part.poster_path?mediaImage(part.poster_path,'w185'):'';
        if(posterUrl){const image=el('img');image.src=posterUrl;image.alt='';image.loading='lazy';row.append(image);}else row.append(el('div','✦','franchise-placeholder'));
        const details=el('div',undefined,'franchise-item-copy');
        const title=part.localized_title||part.title||part.name||'Без названия';
        const date=(part.release_date||'').slice(0,4);
        details.append(el('span','ЧАСТЬ '+(index+1),'franchise-label'),el('strong',title),el('small',[date,part.runtime?part.runtime+' мин':null].filter(Boolean).join(' · ')||'Дата выхода неизвестна'));
        row.append(details);
        if(String(part.id)===String(data.id))row.classList.add('is-current');
        else{
          const open=el('button','Открыть','franchise-open');open.type='button';
          open.addEventListener('click',()=>openMediaDetails({id:part.id,media_type:'movie',title}));
          row.append(open);
        }
        list.append(row);
      });
      const watched=orderedParts.filter(part=>items.some(item=>String(item.tmdb_id)===String(part.id)&&item.kind==='movie'&&item.status==='watched')).length;
      progress.textContent=watched+' из '+orderedParts.length+' просмотрено в твоей кинотеке';
    };
    renderList();
    const note=el('p',isMarvel?'Собран общий каталог фильмов Marvel Studios. Сейчас список отсортирован по дате премьеры; сюжетную хронологию добавим отдельным проверенным режимом.':'Это порядок выхода частей по датам премьер. Он не подменяет сюжетную хронологию.','franchise-note');
    section.append(note);
  }catch(error){list.append(el('p','Не удалось загрузить коллекцию: '+error.message,'muted'));}
}

let activeUniverseCollection=null;
let activeUniverseParts=[];
let activeUniverseCurrentMedia=null;
let activeUniverseIsMarvel=false;
let activeUniverseKey='';
function openUniverse(collection,currentMedia){
  activeUniverseKey='';document.getElementById('universeCatalog')?.setAttribute('hidden','');document.getElementById('universeDetail')?.removeAttribute('hidden');
  activeUniverseCollection={...collection};
  activeUniverseCurrentMedia=currentMedia||null;
  document.body.classList.remove('page-library','page-community','page-genres','page-collections','page-stats');
  document.body.classList.add('page-universe');
  window.scrollTo({top:0,behavior:'smooth'});
  const title=document.getElementById('universeTitle');
  const description=document.getElementById('universeDescription');
  const count=document.getElementById('universeCount');
  const progress=document.getElementById('universeProgress');
  const list=document.getElementById('universeFilmList');
  const hero=document.getElementById('universeHero');
  if(title)title.textContent=collection.name||'Киновселенная';
  if(description)description.textContent='Все фильмы этой истории в одном месте. Выбирай порядок, отмечай просмотренное и продолжай своё путешествие.';
  if(count)count.textContent='Загружаем части вселенной…';
  if(progress)progress.textContent='';
  if(hero&&collection.backdrop_path)hero.style.backgroundImage='linear-gradient(90deg,rgba(13,9,15,.9),rgba(13,9,15,.56)),url("'+mediaImage(collection.backdrop_path,'w1280')+'")';
  if(list)list.innerHTML='<div class="universe-empty">Собираем карту вселенной…</div>';
  const isMarvel=(currentMedia?.production_companies||[]).some(company=>Number(company.id)===420)||/marvel|мстител|железн.*человек|человек-паук/i.test((collection.name||'')+' '+(currentMedia?.title||currentMedia?.original_title||''));
  activeUniverseIsMarvel=isMarvel;
  document.querySelectorAll('[data-universe-order="story"]').forEach(button=>{button.disabled=!isMarvel;button.textContent=isMarvel?'По сюжету':'Хронология · только Marvel';});
  document.querySelectorAll('[data-universe-order]').forEach(tab=>tab.classList.toggle('active',tab.dataset.universeOrder==='release'));
  const collectionEndpoint=isMarvel?'/api/marvel?order=story':'/api/collection?id='+encodeURIComponent(collection.id)+'&language=ru-RU';
  fetch(collectionEndpoint,{cache:'force-cache'})
    .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Не удалось загрузить вселенную');return data;})
    .then(data=>{
      activeUniverseParts=(data.parts||data.results||[]).filter(part=>part.id&& (part.title||part.name));
      renderUniverseParts(currentMedia?.id);
    })
    .catch(error=>{if(list)list.innerHTML='';list?.append(el('p','Не удалось загрузить вселенную: '+error.message,'muted'));});
}
function renderUniverseParts(currentId){
  const list=document.getElementById('universeFilmList');
  if(!list)return;
  const storyMode=document.querySelector('[data-universe-order="story"]')?.classList.contains('active')&&activeUniverseIsMarvel;
  const ordered=[...activeUniverseParts].sort((a,b)=>storyMode?(Number(a.story_order||9999)-Number(b.story_order||9999)):String(a.release_date||'9999').localeCompare(String(b.release_date||'9999')));
  const watched=ordered.filter(part=>items.some(item=>String(item.tmdb_id)===String(part.id)&&item.kind==='movie'&&['watched','favorite'].includes(item.status)));
  const count=document.getElementById('universeCount');
  const progress=document.getElementById('universeProgress');
  if(count)count.textContent=ordered.length+' '+(ordered.length===1?'фильм':'фильмов')+' во вселенной';
  if(progress)progress.textContent=watched.length+' из '+ordered.length+' просмотрено';
  const note=document.getElementById('universeOrderNote');
  if(note)note.textContent=storyMode?'Сюжетная последовательность событий MCU. Сцены после титров могут относиться к более поздним событиям.':(activeUniverseIsMarvel?'Порядок премьер — по датам выхода. Переключись на «По сюжету», чтобы увидеть хронологию MCU.':'Подборка фильмов этой вселенной. Порядок — по дате выхода.');
  list.innerHTML='';
  if(!ordered.length){list.append(el('p','В этой коллекции пока нет фильмов.','muted'));return;}
  ordered.forEach((part,index)=>{
    const title=part.title||part.name||'Без названия';
    const item=items.find(entry=>String(entry.tmdb_id)===String(part.id)&&entry.kind==='movie');
    const card=el('article',undefined,'universe-film-card');
    const number=el('span',String(index+1).padStart(2,'0'),'universe-film-number');
    const posterWrap=el('div',undefined,'universe-film-poster');
    if(part.poster_path){const image=el('img');image.src=mediaImage(part.poster_path,'w342');image.alt=title;image.loading='lazy';posterWrap.append(image);}
    else posterWrap.append(el('span','✦','universe-poster-placeholder'));
    const copy=el('div',undefined,'universe-film-copy');
    copy.append(el('span',item?'В ТВОЕЙ КИНОТЕКЕ':'ЧАСТЬ '+(index+1),'universe-film-kicker'),el('h3',title),el('p',[(part.release_date||'').slice(0,4),part.vote_average?'★ '+Number(part.vote_average).toFixed(1):null].filter(Boolean).join(' · ')||'Дата выхода неизвестна'));
    const status=el('span',item?(item.status==='watched'||item.status==='favorite'?'Просмотрено':'Добавлено в кинотеку'):'Ещё не добавлено','universe-film-status');
    copy.append(status);
    const actions=el('div',undefined,'universe-film-actions');
    const open=el('button','Подробнее','tab');open.type='button';open.addEventListener('click',()=>openMediaDetails({id:part.id,media_type:'movie',title}));
    actions.append(open);
    if(!item){const add=el('button','+ В кинотеку','action');add.type='button';add.addEventListener('click',()=>{addMediaToLibrary({id:part.id,media_type:'movie',title,poster_path:part.poster_path,release_date:part.release_date,vote_average:part.vote_average,genre_ids:part.genre_ids||[]},add);});actions.append(add);}
    else if(item.status!=='watched'&&item.status!=='favorite'){const done=el('button','Отметить просмотренным','tab');done.type='button';done.addEventListener('click',()=>{item.status='watched';recordWatchActivity(item,'Отмечено просмотренным');save();renderUniverseParts(currentId);});actions.append(done);}
    card.append(number,posterWrap,copy,actions);
    if(String(part.id)===String(currentId))card.classList.add('is-current');
    if(item&&(item.status==='watched'||item.status==='favorite'))card.classList.add('is-watched');
    list.append(card);
  });
}
document.querySelectorAll('[data-universe-order]').forEach(button=>button.addEventListener('click',async()=>{
  if(button.disabled||(button.dataset.universeOrder==='story'&&!activeUniverseIsMarvel))return;
  document.querySelectorAll('[data-universe-order]').forEach(tab=>tab.classList.toggle('active',tab===button));
  renderUniverseParts();
}));
async function openCuratedUniverse(key){
  const names={marvel:'Marvel',dc:'DC','harry-potter':'Гарри Поттер','star-wars':'Звёздные войны','middle-earth':'Средиземье','fast-furious':'Форсаж'};
  activeUniverseKey=key;activeUniverseCurrentMedia=null;activeUniverseIsMarvel=key==='marvel';activeUniverseCollection={name:names[key]||'Киновселенная'};
  document.getElementById('universeCatalog')?.setAttribute('hidden','');document.getElementById('universeDetail')?.removeAttribute('hidden');
  document.body.classList.remove('page-library','page-community','page-genres','page-collections','page-stats');document.body.classList.add('page-universe');window.scrollTo({top:0,behavior:'smooth'});
  const title=document.getElementById('universeTitle'),description=document.getElementById('universeDescription'),count=document.getElementById('universeCount'),progress=document.getElementById('universeProgress'),list=document.getElementById('universeFilmList'),hero=document.getElementById('universeHero');
  if(title)title.textContent=names[key]||'Киновселенная';if(description)description.textContent='Фильмы этой вселенной в одном месте. Выбирай порядок просмотра, отмечай просмотренное и продолжай путешествие.';
  if(count)count.textContent='Собираем фильмы вселенной…';if(progress)progress.textContent='';
  if(hero){hero.style.backgroundImage='';hero.className='universe-hero universe-hero-'+key;}
  if(list)list.innerHTML='<div class="universe-empty">Собираем карту вселенной…</div>';
  document.querySelectorAll('[data-universe-order]').forEach(button=>{button.disabled=button.dataset.universeOrder==='story'&&!activeUniverseIsMarvel;button.classList.toggle('active',button.dataset.universeOrder==='release');});
  try{const response=await fetch(key==='marvel'?'/api/marvel?order=story':'/api/universes?universe='+encodeURIComponent(key),{cache:'force-cache'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Не удалось загрузить вселенную');activeUniverseParts=(data.results||[]).filter(part=>part.id&&(part.title||part.name));const firstArt=activeUniverseParts.find(part=>part.backdrop_path);if(hero&&firstArt)hero.style.backgroundImage='linear-gradient(90deg,rgba(13,9,15,.88),rgba(13,9,15,.34)),url("'+mediaImage(firstArt.backdrop_path,'w1280')+'")';renderUniverseParts();}
  catch(error){if(list){list.innerHTML='';list.append(el('p','Не удалось загрузить вселенную: '+error.message,'muted'));}}
}
async function loadUniverseCovers(){
 const cards=[...document.querySelectorAll('[data-universe-key]')];
 try{
  const response=await fetch('/api/universe-covers',{cache:'force-cache'});
  if(!response.ok)return;
  const data=await response.json();
  cards.forEach(card=>{
   const path=data.covers?.[card.dataset.universeKey];
   if(path)card.style.backgroundImage='linear-gradient(0deg,rgba(8,7,12,.96),rgba(8,7,12,.12) 76%),url("https://image.tmdb.org/t/p/w780'+path+'")';
  });
 }catch(error){console.warn('Universe covers unavailable',error);}
}
loadUniverseCovers();
document.querySelectorAll('[data-universe-key]').forEach(button=>button.addEventListener('click',()=>openCuratedUniverse(button.dataset.universeKey)));
document.getElementById('universeBackHome')?.addEventListener('click',()=>{
  const modal=document.getElementById('mediaModal');modal?.classList.remove('open');modal?.setAttribute('aria-hidden','true');document.body.classList.remove('media-open');
  if(activeUniverseCurrentMedia){openMediaDetails(activeUniverseCurrentMedia);return;}
  document.getElementById('universeDetail')?.setAttribute('hidden','');document.getElementById('universeCatalog')?.removeAttribute('hidden');
});

function renderMediaDetails(data) {
  const box=document.getElementById('mediaDetails');if(!box)return;box.innerHTML='';
  const type=data.media_type==='tv'?'tv':'movie', title=data.localized_title||data.title||data.name||'Без названия';
  const date=data.release_date||data.first_air_date||'';
  const hero=el('section',undefined,'detail-hero');
  if(data.backdrop_path)hero.style.backgroundImage='linear-gradient(90deg,rgba(18,13,20,.96),rgba(18,13,20,.65) 58%,rgba(18,13,20,.45)),url("'+mediaImage(data.backdrop_path,'w1280')+'")';
  const layout=el('div',undefined,'media-detail-layout');
  const posterUrl=data.poster_path?mediaImage(data.poster_path,'w500'):'';
  if(posterUrl)poster(layout,posterUrl,title);
  const copy=el('div',undefined,'media-detail-copy');
  copy.append(el('p','CINÉ CLUB · '+(type==='tv'?'СЕРИАЛ':'ФИЛЬМ'),'eyebrow'));
  const heading=el('h2',title);heading.id='mediaTitle';copy.append(heading);
  const episodeRuntime = Array.isArray(data.episode_run_time) && data.episode_run_time.length ? Math.round(data.episode_run_time.reduce((a,b)=>a+b,0)/data.episode_run_time.length) : null;
  const facts=[type==='tv'?'Сериал':'Фильм',date.slice(0,4),data.runtime?(data.runtime+' мин'):episodeRuntime?(episodeRuntime+' мин/серия'):null,data.number_of_seasons?(data.number_of_seasons+' сез.'):null,data.number_of_episodes?(data.number_of_episodes+' сер.'):null,data.vote_average?'TMDB ★ '+Number(data.vote_average).toFixed(1):null].filter(Boolean);
  copy.append(el('p',facts.join(' · ')));
  if(data.genres?.length)copy.append(el('p',data.genres.map(g=>g.name||g).join(' · '),'media-genres'));
  const countryNames=(data.production_countries||[]).map(country=>country.name).filter(Boolean);
  if(countryNames.length)copy.append(el('p','Страна: '+countryNames.join(', '),'muted'));
  if(data.original_title&&data.original_title!==title)copy.append(el('p','Оригинальное название: '+data.original_title,'muted'));
  copy.append(el('p',data.localized_overview||data.overview||'Описание пока не добавлено.','media-overview'));
  layout.append(copy);hero.append(layout);box.append(hero);

  const savedItem=items.find(item=>String(item.tmdb_id)===String(data.id)&&item.kind===type);
  const personal=el('section',undefined,'detail-section personal-film-panel');
  personal.append(el('h3','ТВОЯ ИСТОРИЯ С ЭТИМ ФИЛЬМОМ'));
  if(!savedItem){
    const add=el('button','Добавить в мою кинотеку','action');add.type='button';
    add.addEventListener('click',()=>{addMediaToLibrary(data);renderMediaDetails(data);});
    personal.append(el('p','Сохрани историю, чтобы отмечать просмотр, ставить личную оценку и оставлять заметки.','muted'),add);
  }else{
    const controls=el('div',undefined,'personal-film-controls');
    const statusLabel=el('label','Статус просмотра');
    const statusSelect=el('select');
    [['want','Хочу посмотреть'],['watching','Смотрю'],...(type==='tv'?[['waiting','Жду новый сезон']]:[]),['watched',type==='tv'?'Завершён':'Просмотрено'],['dropped','Брошено'],['favorite','Любимое']].forEach(([value,label])=>{const option=el('option',label);option.value=value;option.selected=(savedItem.status||'want')===value;statusSelect.append(option);});
    statusLabel.append(statusSelect);
    const ratingLabel=el('label','Твоя оценка');
    const ratingSelect=el('select');
    [['','Не оценено'],...Array.from({length:10},(_,i)=>[String(i+1),(i+1)+'/10'])].forEach(([value,label])=>{const option=el('option',label);option.value=value;option.selected=String(savedItem.my_rating||'')===value;ratingSelect.append(option);});
    ratingLabel.append(ratingSelect);
    const notesLabel=el('label','Личная заметка');
    const notes=el('textarea');notes.rows=4;notes.maxLength=3000;notes.placeholder='Впечатления, любимые сцены, мысли после просмотра…';notes.value=savedItem.notes||'';
    notesLabel.append(notes);
    const savePersonal=el('button','Сохранить изменения','action');savePersonal.type='button';
    savePersonal.addEventListener('click',()=>{savedItem.status=statusSelect.value;savedItem.my_rating=ratingSelect.value?Number(ratingSelect.value):null;savedItem.notes=notes.value.trim();save();savePersonal.textContent='Сохранено ✓';setTimeout(()=>{if(savePersonal.isConnected)savePersonal.textContent='Сохранить изменения';},1600);});
    controls.append(statusLabel,ratingLabel,notesLabel,savePersonal);personal.append(controls);
  }
  box.append(personal);
  renderCollectionPicker(data, box);
  if(type==='movie' && data.belongs_to_collection?.id) renderFranchiseCollection(data, box);
  if(type==='tv' && savedItem) renderSeriesProgress(data, savedItem, box);
  const credits=data.credits||{};
  const directors=(credits.crew||[]).filter(p=>p.job==='Director'||p.job==='Creator').slice(0,4);
  if(directors.length){const crewSection=el('section',undefined,'detail-section');crewSection.append(el('h3',type==='tv'?'Создатели':'Режиссёр'));const crewRow=el('div',undefined,'cast-row');directors.forEach(person=>{const card=el('button',person.name,'cast-card');card.type='button';card.addEventListener('click',()=>openPersonDetails(person.id));crewRow.append(card);});crewSection.append(crewRow);box.append(crewSection);}
  const cast=(credits.cast||[]).slice(0,12);
  if(cast.length){const section=el('section',undefined,'detail-section');section.append(el('h3','В ролях'));const row=el('div',undefined,'cast-row');cast.forEach(person=>{const card=el('button',undefined,'cast-card');card.type='button';const img=el('img');img.src=person.profile_path?mediaImage(person.profile_path,'w185'):'/public/icon.svg';img.alt=person.name;img.loading='lazy';card.append(img,el('strong',person.name),el('small',person.character||''));card.addEventListener('click',()=>openPersonDetails(person.id));row.append(card);});section.append(row);box.append(section);}
  const trailer=(data.videos?.results||[]).find(v=>v.site==='YouTube'&&v.type==='Trailer'&&v.key);
  if(trailer){const section=el('section',undefined,'detail-section');section.append(el('h3','Трейлер'));const frame=el('iframe');frame.src='https://www.youtube-nocookie.com/embed/'+encodeURIComponent(trailer.key);frame.title='Трейлер: '+title;frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;section.append(frame);box.append(section);}
  // Soundtrack discovery links: use title + year to avoid generic search results.
  const soundtrackSection=el('section',undefined,'detail-section soundtrack-section');
  soundtrackSection.append(el('p','CINÉ CLUB · МУЗЫКА','eyebrow'),el('h3','Музыка из этой истории'));
  soundtrackSection.append(el('p','Саундтрек, главные темы и плейлисты — открой музыку фильма или сериала в любимом сервисе.','muted'));
  const soundtrackQuery=encodeURIComponent((title+' '+date.slice(0,4)+' soundtrack').trim());
  const musicLinks=el('div',undefined,'soundtrack-links');
  [
    ['YouTube · саундтреки','https://www.youtube.com/results?search_query='+soundtrackQuery],
    ['Spotify','https://open.spotify.com/search/'+soundtrackQuery],
    ['Apple Music','https://music.apple.com/search?term='+soundtrackQuery]
  ].forEach(([label,url])=>{
    const link=el('a',label+' ↗','soundtrack-link');
    link.href=url;link.target='_blank';link.rel='noopener noreferrer';
    musicLinks.append(link);
  });
  soundtrackSection.append(musicLinks);
  box.append(soundtrackSection);

  const ratingSection=el('section',undefined,'detail-section external-ratings-section');
  ratingSection.append(el('p','CINÉ CLUB · ОЦЕНКИ','eyebrow'),el('h3','Рейтинги'));
  const ratingGrid=el('div',undefined,'external-rating-grid');
  const tmdbRating=el('div',undefined,'external-rating-card');
  tmdbRating.append(el('span','TMDB','rating-source'),el('strong',data.vote_average?Number(data.vote_average).toFixed(1)+'/10':'—','rating-value'),el('small',data.vote_count?Number(data.vote_count).toLocaleString('ru-RU')+' оценок':'Оценка сообщества','rating-note'));
  ratingGrid.append(tmdbRating);
  const imdbId=data.imdb_id||data.external_ids?.imdb_id;
  if(imdbId){
    const imdb=el('a',undefined,'external-rating-card');
    imdb.href='https://www.imdb.com/title/'+encodeURIComponent(imdbId)+'/';
    imdb.target='_blank';imdb.rel='noopener noreferrer';
    imdb.append(el('span','IMDb','rating-source'),el('strong','Открыть ↗','rating-value'),el('small','Карточка и рейтинг','rating-note'));
    ratingGrid.append(imdb);
  }
  const kp=el('a',undefined,'external-rating-card');
  kp.href='https://www.kinopoisk.ru/index.php?kp_query='+encodeURIComponent(title+' '+date.slice(0,4));
  kp.target='_blank';kp.rel='noopener noreferrer';
  kp.append(el('span','КИНОПОИСК','rating-source'),el('strong','Найти фильм ↗','rating-value'),el('small','Открыть рейтинг и отзывы','rating-note'));
  ratingGrid.append(kp);
  ratingSection.append(ratingGrid);
  box.append(ratingSection);

  const similar=(data.recommendations?.results||data.similar?.results||[]).filter(x=>x.poster_path).slice(0,8);
  if(similar.length){const section=el('section',undefined,'detail-section');section.append(el('h3','Похожие истории'));const grid=el('div',undefined,'detail-similar');similar.forEach(item=>{item.media_type=type;createMediaCard(item,grid);});section.append(grid);box.append(section);}
}

async function renderSeriesProgress(data, savedItem, box) {
  const section=el('section',undefined,'detail-section series-progress-panel');
  section.append(el('p','ТВОЙ ПРОГРЕСС','eyebrow'),el('h3','Сезоны и серии'));
  const progress=savedItem.series_progress || {};
  const seasons=(data.seasons||[]).filter(season=>season.season_number>=0 && season.episode_count>0);
  const totalEpisodes=Number(data.number_of_episodes||seasons.reduce((sum,s)=>sum+Number(s.episode_count||0),0));
  const watchedCount=Object.values(progress.seasons||{}).reduce((sum,list)=>sum+(Array.isArray(list)?list.length:0),0);
  const progressLine=el('div',undefined,'series-progress-track');
  const fill=el('span');fill.style.width=(totalEpisodes?Math.min(100,watchedCount/totalEpisodes*100):0)+'%';progressLine.append(fill);
  const summary=el('p',watchedCount+' из '+(totalEpisodes||'—')+' серий просмотрено','muted');
  section.append(progressLine,summary);
  if(!seasons.length){section.append(el('p','Информация о сезонах пока недоступна.','muted'));box.append(section);return;}
  const selectLabel=el('label','Выбери сезон','series-season-label');
  const select=el('select');
  seasons.forEach(season=>{const option=el('option',season.name+' · '+season.episode_count+' сер.');option.value=String(season.season_number);select.append(option);});
  const preferred=progress.last_season!==undefined?String(progress.last_season):String((seasons.find(s=>s.season_number>0)||seasons[0]).season_number);
  select.value=seasons.some(s=>String(s.season_number)===preferred)?preferred:String(seasons[0].season_number);
  selectLabel.append(select);
  const episodeBox=el('div',undefined,'series-episode-list');
  const next=el('p','Загружаем список серий…','muted');
  const nextButton=el('button','Перейти к следующей серии','action');nextButton.type='button';nextButton.hidden=true;
  nextButton.addEventListener('click',()=>{const target=episodeBox.querySelector('input:not(:checked)');if(target){target.closest('.series-episode').scrollIntoView({behavior:'smooth',block:'center'});target.focus();}});
  const renderSeason=async()=>{
    episodeBox.innerHTML='';next.textContent='Загружаем список серий…';
    const seasonNumber=Number(select.value);
    try{
      const response=await fetch('/api/season?id='+encodeURIComponent(data.id)+'&season='+encodeURIComponent(seasonNumber),{cache:'no-store'});
      const seasonData=await response.json();if(!response.ok)throw new Error(seasonData.error||'Не удалось загрузить сезон');
      const episodes=seasonData.episodes||[];
      const watched=Array.isArray((savedItem.series_progress||{}).seasons?.[seasonNumber])?(savedItem.series_progress.seasons[seasonNumber]):[];
      episodeBox.innerHTML='';
      episodes.forEach(episode=>{
        const row=el('label',undefined,'series-episode');
        const check=el('input');check.type='checkbox';check.checked=watched.includes(Number(episode.episode_number));
        const copy=el('span',undefined,'series-episode-copy');
        copy.append(el('strong',String(episode.episode_number).padStart(2,'0')+'. '+(episode.name||'Без названия')));
        const meta=[episode.air_date?episode.air_date.slice(0,10):'',episode.runtime?episode.runtime+' мин':''].filter(Boolean).join(' · ');
        if(meta)copy.append(el('small',meta));
        row.append(check,copy);
        check.addEventListener('change',()=>{
          const current=savedItem.series_progress||{seasons:{}};
          if(!current.seasons)current.seasons={};
          const list=new Set(Array.isArray(current.seasons[seasonNumber])?current.seasons[seasonNumber]:[]);
          if(check.checked)list.add(Number(episode.episode_number));else list.delete(Number(episode.episode_number));
          current.seasons[seasonNumber]=[...list].sort((a,b)=>a-b);
          current.last_season=seasonNumber;
          current.last_episode=Number(episode.episode_number)+(check.checked?1:0);
          savedItem.series_progress=current;
          if(check.checked)recordWatchActivity(savedItem,'Отмечена серия '+episode.episode_number+' · сезон '+seasonNumber);
          const allWatched=Object.values(current.seasons).reduce((sum,arr)=>sum+(Array.isArray(arr)?arr.length:0),0);
          if(totalEpisodes && allWatched>=totalEpisodes)savedItem.status='watched';
          else if(allWatched>0 && savedItem.status==='want')savedItem.status='watching';
          save();
          const newCount=allWatched;
          summary.textContent=newCount+' из '+(totalEpisodes||'—')+' серий просмотрено';
          fill.style.width=(totalEpisodes?Math.min(100,newCount/totalEpisodes*100):0)+'%';
          const nextEpisode=episodes.find(ep=>!list.has(Number(ep.episode_number)));
          next.textContent=nextEpisode?'Продолжить: '+(seasonData.name||'Сезон '+(seasonNumber||'0'))+' · серия '+nextEpisode.episode_number+' — '+(nextEpisode.name||''):'Этот сезон просмотрен полностью ✓';
          nextButton.hidden=!nextEpisode;
        });
        episodeBox.append(row);
      });
      const firstUnwatched=episodes.find(ep=>!watched.includes(Number(ep.episode_number)));
      next.textContent=firstUnwatched?'Продолжить: '+(seasonData.name||'Сезон '+(seasonNumber||'0'))+' · серия '+firstUnwatched.episode_number+' — '+(firstUnwatched.name||''):'Этот сезон просмотрен полностью ✓';
      nextButton.hidden=!firstUnwatched;
      if(!episodes.length){next.textContent='В этом сезоне пока нет опубликованных серий.';nextButton.hidden=true;}
    }catch(error){next.textContent='Не удалось загрузить серии: '+error.message;}
  };
  select.addEventListener('change',renderSeason);
  section.append(selectLabel,next,nextButton,episodeBox);
  box.append(section);
  renderSeason();
}

async function openPersonDetails(personId) {
  const box=document.getElementById('mediaDetails');if(!box)return;const requestId=++activeMediaRequest;box.innerHTML='<p class="muted">Загружаем фильмографию…</p>';
  try{const response=await fetch('/api/person?id='+encodeURIComponent(personId),{cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Не удалось загрузить актёра');if(requestId!==activeMediaRequest)return;box.innerHTML='';const head=el('div',undefined,'person-hero');if(data.profile_path){const img=el('img');img.src=mediaImage(data.profile_path,'w500');img.alt=data.name;head.append(img);}const copy=el('div');copy.append(el('p','CINÉ CLUB · ФИЛЬМОГРАФИЯ','eyebrow'),el('h2',data.name),el('p',data.biography||'Биография пока не добавлена.','media-overview'));head.append(copy);box.append(head);const credits=(data.combined_credits?.cast||[]).filter(x=>x.poster_path).sort((a,b)=>Number(b.popularity||0)-Number(a.popularity||0));const section=el('section',undefined,'detail-section');section.append(el('h3','Фильмография'));const grid=el('div',undefined,'detail-similar');credits.slice(0,30).forEach(item=>{item.media_type=item.media_type||'movie';createMediaCard(item,grid);});section.append(grid);box.append(section);}catch(error){box.innerHTML='';box.append(el('p','Не удалось загрузить фильмографию: '+error.message,'muted'));}
}
function closeMediaDetails(){const modal=document.getElementById('mediaModal');if(!modal)return;activeMediaRequest++;modal.classList.remove('open');modal.setAttribute('aria-hidden','true');document.body.classList.remove('media-open');}
document.getElementById('mediaClose')?.addEventListener('click',closeMediaDetails);
document.querySelectorAll('[data-close-media]').forEach(node=>node.addEventListener('click',closeMediaDetails));
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeMediaDetails();});

const RECOMMENDATION_FEEDBACK_KEY='cine-club-recommendation-feedback-v1';
function getRecommendationFeedback(){
  try{return JSON.parse(localStorage.getItem(RECOMMENDATION_FEEDBACK_KEY)||'{}')||{};}
  catch(error){return {};}
}
function getRecommendationFeedbackValue(entry){
  return typeof entry==='string'?entry:(entry&&entry.value)||'';
}
function setRecommendationFeedback(media,kind,value){
  const feedback=getRecommendationFeedback();
  const key=kind+':'+media.id;
  if(!value)delete feedback[key];
  else feedback[key]={
    value,
    title:media.title||media.name||'',
    genres:Array.isArray(media.genres)?media.genres:(Array.isArray(media.genre_ids)?media.genre_ids:[]),
    kind
  };
  try{localStorage.setItem(RECOMMENDATION_FEEDBACK_KEY,JSON.stringify(feedback));}
  catch(error){console.warn('Could not save recommendation feedback:',error);}
}
function createMediaCard(media, container, recommendationReason) {
  const title = media.title || media.name || 'Без названия';
  const date = media.release_date || media.first_air_date || '';
  const year = date.slice(0, 4);
  const kind = media.media_type === 'tv' ? 'tv' : 'movie';
  const card = el('article', undefined, 'card');
  const posterUrl = media.poster_url || (media.poster_path ? '/api/poster?path=' + encodeURIComponent(media.poster_path) : '');

  poster(card, posterUrl, title);
  card.classList.add('media-card');
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', 'Открыть: ' + title);
  card.addEventListener('click', event => { if (event.target.closest('button')) return; openMediaDetails(media); });
  card.addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('button')) { event.preventDefault(); openMediaDetails(media); } });
  card.append(
    el('h3', title),
    el('p', (kind === 'tv' ? 'Сериал' : 'Фильм') + (year ? ' · ' + year : '')),
    el('p', Array.isArray(media.genres) ? media.genres.join(' · ') : '', 'muted'),
    el('p', Number(media.rating || media.vote_average) > 0 ? '⭐ TMDB: ' + Number(media.rating || media.vote_average).toFixed(1) : '⭐ Нет оценки')
  );

  const add = el('button', isAlreadySaved(media.id, kind) ? 'Уже в кинотеке ✓' : 'Добавить', 'action');
  add.type = 'button';
  add.disabled = isAlreadySaved(media.id, kind);
  add.addEventListener('click', () => {
    if (isAlreadySaved(media.id, kind)) return;
    items.push({
      id: Date.now() + Math.random(),
      tmdb_id: media.id,
      title,
      year,
      kind,
      status: 'want',
      poster_url: posterUrl,
      genres: Array.isArray(media.genres) ? media.genres : [],
      rating: Number(media.rating || media.vote_average || 0),
      overview: media.overview || '',
      my_rating: null
    });
    save();
    add.textContent = 'Добавлено ✓';
    add.disabled = true;
  });
  if(recommendationReason){
    const reason=el('p', '✦ '+recommendationReason, 'recommendation-reason');
    reason.setAttribute('aria-label','Почему рекомендовано: '+recommendationReason);
    card.append(reason);
    const feedback=getRecommendationFeedback();
    const feedbackValue=getRecommendationFeedbackValue(feedback[kind+':'+media.id]);
    const feedbackRow=el('div',undefined,'recommendation-feedback');
    const like=el('button',feedbackValue==='like'?'♥ Нравится':'♡ Нравится','recommendation-feedback-btn');
    like.type='button';
    like.setAttribute('aria-pressed',String(feedbackValue==='like'));
    if(feedbackValue==='like')like.classList.add('is-selected');
    like.addEventListener('click',event=>{
      event.stopPropagation();
      setRecommendationFeedback(media,kind,feedbackValue==='like'?'':'like');
      renderPersonalRecommendations(latestTrending);
    });
    const dislike=el('button',feedbackValue==='dislike'?'✓ Не моё':'Не моё','recommendation-feedback-btn');
    dislike.type='button';
    dislike.setAttribute('aria-pressed',String(feedbackValue==='dislike'));
    if(feedbackValue==='dislike')dislike.classList.add('is-selected');
    dislike.addEventListener('click',event=>{
      event.stopPropagation();
      setRecommendationFeedback(media,kind,feedbackValue==='dislike'?'':'dislike');
      renderPersonalRecommendations(latestTrending);
    });
    feedbackRow.append(like,dislike);
    card.append(feedbackRow);
  }
  card.append(add);
  container.append(card);
}

async function search() {
  const query = searchInput.value.trim();
  if (!query) {
    showMessage(trending, 'Введи название фильма или сериала.');
    return;
  }

  searchButton.disabled = true;
  searchButton.textContent = 'Ищем…';
  showMessage(trending, 'Ищем фильмы и сериалы…');

  try {
    const response = await fetch('/api/search?q=' + encodeURIComponent(query), { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Ошибка сервера: ' + response.status);

    const found = (data.results || []).filter(media =>
      media.media_type === 'movie' || media.media_type === 'tv'
    ).slice(0, 12);

    trending.innerHTML = '';
    homeSpotlightItems=found.filter(media=>media.backdrop_path).slice(0,8);homeSpotlightIndex=0;renderHomeSpotlight();
    if (!found.length) {
      showMessage(trending, 'Ничего не найдено. Попробуй другое название.');
      return;
    }
    latestTrending = found;
    latestTrending=found;
    const featuredMedia=found.find(media=>media.media_type==='movie'&&media.backdrop_path)||found.find(media=>media.backdrop_path);
    if(featuredMedia){
      const featuredArt=document.querySelector('.featured-art');
      const featuredTitle=document.getElementById('featuredTitle');
      const featuredMeta=document.getElementById('featuredMeta');
      const featuredLink=document.getElementById('featuredLink');
      const featuredName=featuredMedia.title||featuredMedia.name||'История дня';
      if(featuredArt)featuredArt.style.backgroundImage='linear-gradient(180deg,rgba(16,10,17,.08) 8%,rgba(19,10,18,.96) 100%),url("'+mediaImage(featuredMedia.backdrop_path,'w1280')+'")';
      if(featuredTitle)featuredTitle.textContent=featuredName;
      if(featuredMeta)featuredMeta.textContent=(featuredMedia.release_date||featuredMedia.first_air_date||'').slice(0,4)+' · '+(featuredMedia.overview||'История, которую стоит открыть сегодня.').slice(0,105);
      if(featuredLink)featuredLink.onclick=event=>{event.preventDefault();openMediaDetails(featuredMedia);};
    }
    found.forEach(media => createMediaCard(media, trending));
    renderPersonalRecommendations(found);
  } catch (error) {
    console.error('Ошибка поиска:', error);
    showMessage(trending, 'Не удалось выполнить поиск: ' + error.message);
  } finally {
    searchButton.disabled = false;
    searchButton.textContent = 'Найти';
  }
}


let discoveryType='movie';
let selectedGenre=null;
let selectedTheme=null;
let selectedYear='';
let selectedCountry='';
let selectedRating='';
let selectedSort='popular';
let movieGenreList=[];
let tvGenreList=[];
let discoveryGenresLoaded=false;
const detailedThemes = {
  'Ужасы': [['Маньяки и серийные убийцы','serial-killer'],['Слэшеры','slasher'],['Зомби','zombies'],['Призраки','ghosts'],['Демоны и одержимость','demons'],['Монстры и мутанты','monsters'],['Акулы и морские чудовища','sharks'],['Психологические ужасы','psychological-horror'],['Ведьмы и проклятия','witches'],['Найденная плёнка','found-footage']],
  'Боевик': [['Рукопашные бои','martial-arts'],['Шпионы и спецагенты','espionage'],['Погони','car-chase'],['Ограбления','heists'],['Месть','revenge'],['Военные операции','military-action'],['Криминальный экшен','crime-action'],['Выживание','survival-action']],
  'Приключения': [['Путешествия и экспедиции','adventure-travel'],['Острова и джунгли','jungle'],['Поиск сокровищ','treasure-hunt'],['Морские приключения','sea-adventure'],['Археология и древние тайны','archaeology'],['Выживание в дикой природе','wilderness'],['Путешествия во времени','time-travel'],['Семейные приключения','family-adventure'],['Приключения с супергероями','superhero']],
  'Мультфильм': [['Аниме','anime'],['Семейная анимация','family-animation'],['Приключенческие мультфильмы','animated-adventure'],['Комедийная анимация','animated-comedy'],['Фэнтези и магия','animated-fantasy'],['Анимация для взрослых','adult-animation'],['Животные и говорящие герои','animals'],['Супергерои','superhero']],
  'Комедия': [['Романтическая комедия','romantic-comedy'],['Чёрная комедия','dark-comedy'],['Подростковая комедия','teen-comedy'],['Семейная комедия','family-comedy'],['Пародии и абсурд','parody'],['Комедия положений','situational-comedy'],['Сатира','satire'],['Комедии о дружбе','buddy-comedy'],['Комедии о взрослении','coming-of-age']],
  'Криминал': [['Мафия и криминальные семьи','mafia'],['Банды и уличная жизнь','gangs'],['Ограбления и аферы','heists'],['Серийные убийцы','serial-killer'],['Полицейские операции','police'],['Тюремные истории','prison'],['Криминальные авторитеты','crime-boss'],['Нуар и подполье','film-noir'],['Наркокартели','cartels']],
  'Документальный': [['Настоящие преступления','true-crime'],['Природа и животные','nature-documentary'],['История и цивилизации','history-documentary'],['Музыка и знаменитости','music-documentary'],['Наука и технологии','science-documentary'],['Путешествия','travel-documentary'],['Биографии','biography'],['Общество и расследования','social-documentary']],
  'Драма': [['Семейные драмы','family-drama'],['Подростки и взросление','coming-of-age'],['Психологические драмы','psychological-drama'],['Любовь и отношения','relationship-drama'],['Криминальные драмы','crime-drama'],['Исторические драмы','historical-drama'],['Социальные драмы','social-drama'],['Спортивные драмы','sports-drama'],['Судьбы и биографии','biography']],
  'Семейный': [['Сказки и волшебство','fairy-tales'],['Животные и питомцы','animals'],['Семейные приключения','family-adventure'],['Школьные истории','school'],['Детская комедия','family-comedy'],['Дружба и взросление','coming-of-age'],['Анимация для всей семьи','family-animation']],
  'Фэнтези': [['Магия и волшебные школы','magic'],['Драконы и мифические существа','dragons'],['Мифология и легенды','mythology'],['Тёмное фэнтези','dark-fantasy'],['Ведьмы и колдовство','witches'],['Сказочные королевства','fairy-tales'],['Героическое фэнтези','heroic-fantasy'],['Городское фэнтези','urban-fantasy']],
  'История': [['Древний мир','ancient-history'],['Средневековье','medieval'],['Королевские династии','royalty'],['Исторические личности','historical-figures'],['Биографии','biography'],['Войны и сражения','war-drama'],['XX век','twentieth-century'],['Исторические расследования','historical-mystery']],
  'Детектив': [['Расследование убийства','murder-mystery'],['Классический детектив','classic-detective'],['Частные сыщики','private-detective'],['Полицейские расследования','police'],['Шпионские загадки','espionage'],['Судебные дела','legal-drama'],['Исчезновения и тайны','missing-person'],['Кто убийца?','whodunit']],
  'Мелодрама': [['Подростковая любовь','teen-romance'],['Первая любовь','first-love'],['Запретная любовь','forbidden-love'],['Любовный треугольник','love-triangle'],['Трагическая любовь','tragic-romance'],['Романтические комедии','romantic-comedy'],['Истории о браке','marriage-stories'],['Любовь на расстоянии','long-distance-love']],
  'Фантастика': [['Космос и другие планеты','space'],['Пришельцы','aliens'],['Путешествия во времени','time-travel'],['Постапокалипсис','post-apocalyptic'],['Антиутопии','dystopia'],['Искусственный интеллект','artificial-intelligence'],['Киберпанк','cyberpunk'],['Параллельные миры','parallel-universe'],['Научные эксперименты','science-experiment']],
  'Телевизионный фильм': [['Телевизионная драма','psychological-drama'],['Телевизионная комедия','family-comedy'],['Криминальная история','crime-drama'],['Романтическая история','romantic-comedy'],['Детектив','murder-mystery']],
  'Триллер': [['Психологический триллер','psychological-thriller'],['Шпионаж и заговоры','conspiracy'],['Похищения','kidnapping'],['Преследование','stalking'],['Выживание','survival-action'],['Судебный триллер','legal-drama'],['Мистический триллер','supernatural-thriller'],['Семейные тайны','domestic-thriller'],['Политический триллер','political-thriller']],
  'Военный': [['Вторая мировая война','world-war-two'],['Современные конфликты','modern-war'],['Военная драма','war-drama'],['Спецоперации','military-action'],['Сопротивление и партизаны','resistance'],['Военная авиация','military-aviation'],['Военно-морские истории','naval-war'],['Шпионы военного времени','espionage']],
  'Вестерн': [['Классический вестерн','classic-western'],['Спагетти-вестерн','spaghetti-western'],['Ревизионистский вестерн','revisionist-western'],['Вестерн о мести','revenge'],['Дикий Запад и бандиты','outlaws'],['Пограничные города','frontier']],
  'Музыка': [['Музыкальные биографии','music-biography'],['Концерты','concert-film'],['Мюзиклы','musical'],['Танцы','dance'],['Музыкальные документальные фильмы','music-documentary'],['Рок и музыкальные группы','rock-music'],['Поп-звёзды','pop-music'],['Закулисье сцены','backstage-music']],
  'Боевик и приключения': [['Шпионские миссии','espionage'],['Рукопашные бои','martial-arts'],['Погони и ограбления','heists'],['Выживание','survival-action'],['Военные операции','military-action'],['Экспедиции','adventure-travel']],
  'Анимация': [['Аниме','anime'],['Комедийная анимация','animated-comedy'],['Приключения','animated-adventure'],['Фэнтези','animated-fantasy'],['Анимация для взрослых','adult-animation'],['Семейные мультфильмы','family-animation']],
  'Детский': [['Школьные истории','school'],['Животные и питомцы','animals'],['Сказки','fairy-tales'],['Семейные приключения','family-adventure'],['Детская комедия','family-comedy']],
  'Новости': [['Мировые события','world-news'],['Политика','politics'],['Наука и технологии','science-documentary'],['Культура','culture-documentary'],['Экономика','business-news']],
  'Реалити': [['Путешествия','travel-show'],['Кулинария','cooking-show'],['Соревнования','competition-show'],['Знакомства и отношения','dating-show'],['Преображения','makeover-show'],['Повседневная жизнь','docu-reality']],
  'Фантастика и фэнтези': [['Космос и пришельцы','space'],['Магия и волшебство','magic'],['Драконы и мифология','dragons'],['Антиутопии','dystopia'],['Путешествия во времени','time-travel'],['Параллельные миры','parallel-universe']],
  'Мыльная опера': [['Семейные саги','family-drama'],['Запретная любовь','forbidden-love'],['Любовные треугольники','love-triangle'],['Тайны и интриги','conspiracy'],['Богатые семьи','wealthy-family']],
  'Ток-шоу': [['Интервью','interview-show'],['Юмор','talk-comedy'],['Музыка и артисты','music-documentary'],['Знаменитости','celebrity-talk'],['Обсуждение событий','current-affairs']],
  'Военный и политический': [['Военные конфликты','modern-war'],['Политические интриги','politics'],['Шпионаж','espionage'],['Исторические события','historical-drama'],['Государственные заговоры','conspiracy']]
};

async function loadDiscoveryGenres(){
  const target=document.getElementById('genreChips');
  if(!target||discoveryGenresLoaded)return;
  try{
    const response=await fetch('/api/genres',{cache:'force-cache'});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||'Не удалось загрузить жанры');
    movieGenreList=data.movie||[];tvGenreList=data.tv||[];
    discoveryGenresLoaded=true;
    renderGenreChips();
    loadGenreResults();
  }catch(error){showMessage(target,'Жанры пока недоступны. Попробуй обновить страницу.');console.error(error);}
}
function renderGenreChips(){
  const target=document.getElementById('genreChips');
  if(!target)return;
  const genres=discoveryType==='tv'?tvGenreList:movieGenreList;
  target.innerHTML='';
  const all=el('button','Все жанры','tab'+(selectedGenre===null?' active':''));
  all.type='button';
  all.addEventListener('click',()=>{
    selectedGenre=null;selectedTheme=null;genrePageNumber=1;
    renderGenreChips();loadGenreResults();
  });
  target.append(all);
  genres.forEach(genre=>{
    const button=el('button',genre.name,'tab'+(String(selectedGenre)===String(genre.id)?' active':''));
    button.type='button';
    button.addEventListener('click',()=>{
      selectedGenre=genre.id;selectedTheme=null;genrePageNumber=1;
      renderGenreChips();
      renderDetailedThemes();
      loadGenreResults();
    });
    target.append(button);
  });
  renderDetailedThemes();
}
function renderDetailedThemes(){
  const target=document.getElementById('genreThemes');
  if(!target)return;
  target.replaceChildren();
  target.hidden=false;
  target.removeAttribute('hidden');
  target.style.display='block';
  target.style.visibility='visible';
  if(selectedGenre===null){
    target.classList.remove('has-subgenres');
    return;
  }
  const genres=discoveryType==='tv'?tvGenreList:movieGenreList;
  const genre=genres.find(item=>String(item.id)===String(selectedGenre));
  const genreName=genre?.name||'Выбранный жанр';
  const movieGenreKeys={
    28:'Боевик',12:'Приключения',16:'Мультфильм',35:'Комедия',
    80:'Криминал',99:'Документальный',18:'Драма',10751:'Семейный',
    14:'Фэнтези',36:'История',27:'Ужасы',10402:'Музыка',
    9648:'Детектив',10749:'Мелодрама',878:'Фантастика',
    10770:'Телевизионный фильм',53:'Триллер',10752:'Военный',37:'Вестерн'
  };
  const tvGenreKeys={
    10759:'Боевик и приключения',16:'Анимация',35:'Комедия',
    80:'Криминал',99:'Документальный',18:'Драма',10751:'Детский',
    10762:'Детский',9648:'Детектив',10763:'Новости',10764:'Реалити',
    10765:'Фантастика и фэнтези',10766:'Мыльная опера',10767:'Ток-шоу',
    10768:'Военный и политический',37:'Вестерн'
  };
  const key=(discoveryType==='tv'?tvGenreKeys:movieGenreKeys)[Number(selectedGenre)];
  const themes=key&&detailedThemes[key]?detailedThemes[key]:[];
  target.classList.add('has-subgenres');
  const header=el('div',undefined,'genre-themes-heading');
  const title=el('p','ПОДЖАНРЫ','genre-themes-title');
  const subtitle=el('span',genreName,'genre-themes-current');
  header.append(title,subtitle);
  const chips=el('div',undefined,'genre-theme-chips');
  chips.setAttribute('aria-label','Поджанры: '+genreName);
  const makeChip=(label,slug,active,handler)=>{
    const button=el('button',label,'tab'+(active?' active':''));
    button.type='button';
    button.setAttribute('aria-pressed',active?'true':'false');
    button.addEventListener('click',handler);
    chips.append(button);
  };
  makeChip('Весь жанр',null,selectedTheme===null,()=>{
    selectedTheme=null;genrePageNumber=1;renderDetailedThemes();loadGenreResults();
  });
  themes.forEach(([label,slug])=>makeChip(label,slug,selectedTheme===slug,()=>{
    selectedTheme=slug;genrePageNumber=1;renderDetailedThemes();loadGenreResults();
  }));
  if(!themes.length){
    const note=el('p','Для этого жанра поджанры пока не добавлены.','muted');
    target.append(header,note);
    return;
  }
  target.append(header,chips);
}
let genrePageNumber=1;
let genreTotalPages=1;

async function loadGenreResults(append=false){
  const target=document.getElementById('genreResults');
  const more=document.getElementById('genreLoadMore');
  const title=document.getElementById('genreFeedTitle');
  const count=document.getElementById('genreFeedCount');
  if(!target)return;
  if(!append){genrePageNumber=1;target.innerHTML='<p class="muted">Подбираем истории…</p>';if(more)more.hidden=true;}
  if(more){more.disabled=true;more.textContent='Загружаем…';}
  try{
    const params=new URLSearchParams({type:discoveryType,sort:selectedSort,page:String(genrePageNumber)});
    if(selectedYear)params.set('year',selectedYear);
    if(selectedCountry)params.set('country',selectedCountry);
    if(selectedRating)params.set('min_rating',selectedRating);
    if(selectedGenre!==null)params.set('genre',String(selectedGenre));
    if(selectedTheme)params.set('theme',selectedTheme);
    const response=await fetch('/api/discover?'+params.toString(),{cache:'no-store'});
    const data=await response.json();if(!response.ok)throw new Error(data.error||'Не удалось загрузить подборку');
    const results=data.results||[];
    if(!append)target.innerHTML='';
    if(!results.length&&!append){showMessage(target,'В этой теме пока нет подходящих историй. Попробуй соседнюю подкатегорию.');}
    results.forEach(media=>createMediaCard(media,target));
    genreTotalPages=Math.max(1,Number(data.total_pages)||1);
    genrePageNumber+=1;
    const genres=discoveryType==='tv'?tvGenreList:movieGenreList;
    const genre=genres.find(item=>String(item.id)===String(selectedGenre));
    const selectedLabel=selectedTheme?(document.querySelector('.genre-theme-chips .tab.active')?.textContent||'Подборка'):(genre?.name||'Популярное');
    if(title)title.textContent=selectedLabel;
    if(count)count.textContent=results.length?'Листай каталог и открывай карточки':'Подборка пока пуста';
    if(more){more.hidden=genrePageNumber>genreTotalPages;more.disabled=false;more.textContent='Показать ещё фильмы';}
  }catch(error){
    console.error('Genre discovery error:',error);
    if(!append)showMessage(target,'Не удалось загрузить подборку. Попробуй ещё раз.');
    if(more){more.hidden=false;more.disabled=false;more.textContent='Повторить загрузку';}
  }
}
document.getElementById('genreLoadMore')?.addEventListener('click',()=>loadGenreResults(true));
function setupArrowCarousel(selector){
  document.querySelectorAll(selector).forEach(track=>{
    if(track.dataset.arrowCarousel==='ready')return;
    track.dataset.arrowCarousel='ready';
    const controls=el('div',undefined,'shelf-controls');
    const previous=el('button','‹','shelf-arrow shelf-arrow-prev');
    const next=el('button','›','shelf-arrow shelf-arrow-next');
    previous.type=next.type='button';
    previous.setAttribute('aria-label','Листать назад');
    next.setAttribute('aria-label','Листать вперёд');
    const update=()=>{
      const max=track.scrollWidth-track.clientWidth;
      previous.disabled=track.scrollLeft<=3;
      next.disabled=track.scrollLeft>=max-3;
      controls.classList.toggle('is-scrollable',max>8);
    };
    previous.addEventListener('click',()=>track.scrollBy({left:-Math.max(track.clientWidth*.82,260),behavior:'smooth'}));
    next.addEventListener('click',()=>track.scrollBy({left:Math.max(track.clientWidth*.82,260),behavior:'smooth'}));
    track.addEventListener('scroll',update,{passive:true});
    new MutationObserver(update).observe(track,{childList:true});
    controls.append(previous,next);
    track.parentElement.insertBefore(controls,track);
    requestAnimationFrame(update);
    window.addEventListener('resize',update);
  });
}
function setupDiscoveryCarousels(){
  setupArrowCarousel('.movie-shelf');
  setupArrowCarousel('#trending');
  setupArrowCarousel('#personalRecommendations');
}
document.querySelectorAll('[data-discovery-type]').forEach(button=>button.addEventListener('click',()=>{
  discoveryType=button.dataset.discoveryType;selectedGenre=null;selectedTheme=null;genrePageNumber=1;
  document.querySelectorAll('[data-discovery-type]').forEach(tab=>tab.classList.toggle('active',tab===button));
  renderGenreChips();loadGenreResults();
}));
['catalogSort','catalogYear','catalogCountry','catalogRating'].forEach(id=>{
  const control=document.getElementById(id);
  control?.addEventListener('change',()=>{
    if(id==='catalogSort')selectedSort=control.value;
    if(id==='catalogYear')selectedYear=control.value;
    if(id==='catalogCountry')selectedCountry=control.value;
    if(id==='catalogRating')selectedRating=control.value;
    genrePageNumber=1;
    loadGenreResults();
  });
});

document.querySelectorAll('[data-collection-theme]').forEach(button=>button.addEventListener('click',async()=>{
  const theme=button.dataset.collectionTheme;
  const labels={ 'serial-killer':'Архив кошмаров','sharks':'Глубина страха','magic':'Миры магии','space':'За пределами Земли','zombies':'После конца света','ghosts':'По ту сторону','detective':'Следствие ведут','heists':'Большое ограбление','revenge':'Жажда мести','romance':'Любовь и страсть' };
  const wrap=document.getElementById('collectionResultsWrap');
  const title=document.getElementById('collectionResultsTitle');
  const target=document.getElementById('collectionResults');
  if(!wrap||!target)return;
  title.textContent=labels[theme]||'Коллекция';
  wrap.hidden=false;
  showMessage(target,'Собираем фильмы для коллекции…');
  wrap.scrollIntoView({behavior:'smooth',block:'start'});
  try{
    const response=await fetch('/api/discover?'+new URLSearchParams({type:'movie',theme,sort:'popular'}),{cache:'no-store'});
    const data=await response.json();if(!response.ok)throw new Error(data.error||'Не удалось загрузить коллекцию');
    target.innerHTML='';
    const results=(data.results||[]).slice(0,18);
    if(!results.length){showMessage(target,'Пока не удалось найти фильмы для этой коллекции.');return;}
    results.forEach(media=>createMediaCard(media,target));
    setupArrowCarousel('#collectionResults');
  }catch(error){console.error('Collection load error:',error);showMessage(target,'Не удалось загрузить коллекцию. Попробуй ещё раз.');}
}));
document.getElementById('collectionBack')?.addEventListener('click',()=>{
  const wrap=document.getElementById('collectionResultsWrap');if(wrap)wrap.hidden=true;
  document.querySelector('.collection-grid')?.scrollIntoView({behavior:'smooth',block:'start'});
});



// Personal collections — stored per account in Supabase and protected by RLS.
function userCollectionMessage(message, isError=false) {
  const node=document.getElementById('userCollectionMessage');
  if(node){node.textContent=message||'';node.classList.toggle('error',Boolean(isError));}
}
function openUserCollectionModal() {
  if(!currentUser){openAuth();return;}
  const modal=document.getElementById('userCollectionModal');
  document.getElementById('userCollectionForm')?.reset();
  userCollectionMessage('');
  modal?.classList.add('open');
  modal?.setAttribute('aria-hidden','false');
  document.getElementById('userCollectionTitle')?.focus();
}
function closeUserCollectionModal() {
  const modal=document.getElementById('userCollectionModal');
  modal?.classList.remove('open');
  modal?.setAttribute('aria-hidden','true');
}
let userMusicPlaylists=[];
function musicMessage(message,isError=false){
 const target=document.getElementById('musicPlaylistMessage');
 if(target){target.textContent=message||'';target.classList.toggle('error',Boolean(isError));}
}
async function loadUserMusicPlaylists(){
 const grid=document.getElementById('musicPlaylistGrid');
 if(!grid)return;
 if(!currentUser){renderUserMusicPlaylists();return;}
 const {data,error}=await supabaseClient.from('user_music_playlists').select('*').order('updated_at',{ascending:false});
 if(error){console.error('Music playlists load:',error);musicMessage('Не удалось загрузить плейлисты. Попробуй позже.',true);return;}
 userMusicPlaylists=data||[];renderUserMusicPlaylists();
}
function musicProviderName(provider){return provider==='yandex_music'?'Яндекс Музыка':provider==='vk_music'?'VK Музыка':'Другой сервис';}
function validMusicPlaylistUrl(raw,provider){
 try{
  const url=new URL(raw);
  if(url.protocol!=='https:')return false;
  const host=url.hostname.toLowerCase().replace(/^www\./,'');
  const allowed=provider==='yandex_music'?['music.yandex.ru','music.yandex.com','yandex.ru']:provider==='vk_music'?['vk.com','music.vk.com']:['music.yandex.ru','music.yandex.com','yandex.ru','vk.com','music.vk.com','open.spotify.com','music.apple.com','soundcloud.com'];
  return allowed.includes(host);
 }catch(_){return false;}
}
function renderUserMusicPlaylists(){
 const grid=document.getElementById('musicPlaylistGrid'),count=document.getElementById('musicPlaylistCount');
 if(!grid)return;grid.innerHTML='';
 if(count)count.textContent=userMusicPlaylists.length+' '+(userMusicPlaylists.length===1?'плейлист':userMusicPlaylists.length>=2&&userMusicPlaylists.length<=4?'плейлиста':'плейлистов');
 if(!currentUser){grid.append(el('p','Войди в аккаунт, чтобы сохранять плейлисты.','muted'));return;}
 if(!userMusicPlaylists.length){grid.append(el('div','Здесь пока тихо. Добавь первую музыкальную подборку — например, саундтрек для ночных поездок или уютного киновечера.','music-empty'));return;}
 userMusicPlaylists.forEach(playlist=>{
  const card=el('article',undefined,'music-playlist-card');
  const art=el('div',undefined,'music-playlist-art');art.textContent='♫';
  const copy=el('div',undefined,'music-playlist-copy');
  copy.append(el('span',musicProviderName(playlist.provider),'music-provider-label'),el('h3',playlist.title),el('small',playlist.mood||'Любое настроение'));
  if(playlist.description)copy.append(el('p',playlist.description));
  const actions=el('div',undefined,'music-playlist-actions');
  const open=el('a','Слушать ↗','action');open.href=playlist.playlist_url;open.target='_blank';open.rel='noopener noreferrer';
  const remove=el('button','Удалить','tab subtle-danger');remove.type='button';remove.addEventListener('click',()=>deleteUserMusicPlaylist(playlist.id));
  actions.append(open,remove);copy.append(actions);card.append(art,copy);grid.append(card);
 });
}
async function saveUserMusicPlaylist(event){
 event.preventDefault();
 if(!currentUser){openAuth();return;}
 const title=document.getElementById('musicPlaylistTitle').value.trim();
 const provider=document.getElementById('musicPlaylistProvider').value;
 const url=document.getElementById('musicPlaylistUrl').value.trim();
 const mood=document.getElementById('musicPlaylistMood').value;
 const description=document.getElementById('musicPlaylistDescription').value.trim();
 if(!title)return musicMessage('Добавь название плейлиста.',true);
 if(!validMusicPlaylistUrl(url,provider))return musicMessage('Проверь ссылку: выбери соответствующий сервис и вставь ссылку https:// на его плейлист.',true);
 const submit=document.querySelector('#musicPlaylistForm button[type="submit"]');if(submit)submit.disabled=true;
 const {data,error}=await supabaseClient.from('user_music_playlists').insert({user_id:currentUser.id,title,provider,playlist_url:url,mood,description}).select().single();
 if(submit)submit.disabled=false;
 if(error){musicMessage('Не удалось сохранить плейлист: '+error.message,true);return;}
 userMusicPlaylists.unshift(data);renderUserMusicPlaylists();document.getElementById('musicPlaylistForm').reset();musicMessage('Плейлист сохранён в твоей коллекции.');
}
async function deleteUserMusicPlaylist(id){
 const playlist=userMusicPlaylists.find(item=>item.id===id);if(!playlist||!confirm('Удалить плейлист «'+playlist.title+'»?'))return;
 const {error}=await supabaseClient.from('user_music_playlists').delete().eq('id',id);
 if(error){musicMessage('Не удалось удалить плейлист: '+error.message,true);return;}
 userMusicPlaylists=userMusicPlaylists.filter(item=>item.id!==id);renderUserMusicPlaylists();
}
document.getElementById('musicPlaylistForm')?.addEventListener('submit',saveUserMusicPlaylist);

async function loadUserCollections() {
  if(!supabaseClient||!currentUser)return;
  const {data,error}=await supabaseClient.from('user_collections').select('*').order('updated_at',{ascending:false});
  if(error){console.error('User collections load:',error);return;}
  userCollections=(data||[]).map(row=>({...row,items:Array.isArray(row.items)?row.items:[]}));
  renderUserCollections();
}
function renderUserCollections() {
  const grid=document.getElementById('myCollectionGrid');
  if(!grid)return;
  grid.innerHTML='';
  if(!currentUser){grid.append(el('p','Войди в аккаунт, чтобы создавать и хранить свои коллекции.','muted'));return;}
  if(!userCollections.length){grid.append(el('div','Пока здесь пусто. Создай первую подборку и добавляй в неё фильмы из карточек.','my-collections-empty'));return;}
  userCollections.forEach(collection=>{
    const card=el('article',undefined,'my-collection-card');
    const art=el('div',undefined,'my-collection-art');
    const cover=collection.items.find(item=>item.poster_path)?.poster_path;
    if(cover)art.style.backgroundImage='linear-gradient(0deg,rgba(15,10,16,.72),transparent),url("'+mediaImage(cover,'w500')+'")';
    else art.textContent='✦';
    const copy=el('div',undefined,'my-collection-copy');
    copy.append(el('strong',collection.title),el('small',(collection.items.length||0)+' фильмов и сериалов'));
    if(collection.description)copy.append(el('p',collection.description));
    const actions=el('div',undefined,'my-collection-actions');
    const open=el('button','Открыть коллекцию','tab');open.type='button';open.addEventListener('click',()=>openUserCollection(collection.id));
    const remove=el('button','Удалить','tab subtle-danger');remove.type='button';remove.addEventListener('click',()=>deleteUserCollection(collection.id));
    actions.append(open,remove);copy.append(actions);card.append(art,copy);grid.append(card);
  });
}
async function createUserCollection(event) {
  event.preventDefault();
  if(!currentUser){openAuth();return;}
  const title=document.getElementById('userCollectionTitle').value.trim();
  const description=document.getElementById('userCollectionDescription').value.trim();
  if(!title)return userCollectionMessage('Добавь название коллекции.',true);
  const submit=document.querySelector('#userCollectionForm button[type="submit"]');
  if(submit)submit.disabled=true;
  const {data,error}=await supabaseClient.from('user_collections').insert({user_id:currentUser.id,title,description,items:[]}).select().single();
  if(submit)submit.disabled=false;
  if(error){userCollectionMessage('Не удалось сохранить коллекцию: '+error.message,true);return;}
  userCollections.unshift({...data,items:[]});renderUserCollections();closeUserCollectionModal();
}
async function deleteUserCollection(id) {
  const collection=userCollections.find(item=>item.id===id);
  if(!collection||!confirm('Удалить коллекцию «'+collection.title+'»?'))return;
  const {error}=await supabaseClient.from('user_collections').delete().eq('id',id);
  if(error){alert('Не удалось удалить коллекцию: '+error.message);return;}
  userCollections=userCollections.filter(item=>item.id!==id);renderUserCollections();
  if(activeUserCollectionId===id){activeUserCollectionId=null;document.getElementById('collectionResultsWrap').hidden=true;}
}
async function saveUserCollectionItems(collection, items) {
  const {data,error}=await supabaseClient.from('user_collections').update({items,updated_at:new Date().toISOString()}).eq('id',collection.id).select().single();
  if(error){alert('Не удалось сохранить коллекцию: '+error.message);return false;}
  collection.items=Array.isArray(data.items)?data.items:items;collection.updated_at=data.updated_at;
  renderUserCollections();return true;
}
function openUserCollection(id) {
  const collection=userCollections.find(item=>item.id===id);if(!collection)return;
  activeUserCollectionId=id;
  const wrap=document.getElementById('collectionResultsWrap'),title=document.getElementById('collectionResultsTitle'),target=document.getElementById('collectionResults');
  if(!wrap||!target)return;
  title.textContent=collection.title;wrap.hidden=false;target.innerHTML='';
  if(collection.description)target.append(el('p',collection.description,'muted'));
  if(!collection.items.length)target.append(el('p','Коллекция пока пустая. Открой фильм или сериал и нажми «Добавить в мою коллекцию».','muted'));
  else collection.items.forEach(item=>{
    const card=el('div',undefined,'user-collection-item');
    const media={...item,id:item.tmdb_id,media_type:item.media_type,poster_path:item.poster_path,title:item.title,release_date:item.release_date};
    createMediaCard(media,card);
    const remove=el('button','Убрать из коллекции','tab subtle-danger');remove.type='button';
    remove.addEventListener('click',async()=>{const next=collection.items.filter(entry=>!(String(entry.tmdb_id)===String(item.tmdb_id)&&entry.media_type===item.media_type));if(await saveUserCollectionItems(collection,next))openUserCollection(id);});
    card.append(remove);target.append(card);
  });
  wrap.scrollIntoView({behavior:'smooth',block:'start'});
}
function renderCollectionPicker(data, box) {
  const section=el('section',undefined,'detail-section personal-collection-picker');
  section.append(el('p','PERSONAL CINEMA','eyebrow'),el('h3','Добавить в мою коллекцию'));
  if(!currentUser){section.append(el('p','Войди в аккаунт, чтобы создавать личные подборки.','muted'));const login=el('button','Войти в аккаунт','tab');login.type='button';login.addEventListener('click',openAuth);section.append(login);box.append(section);return;}
  if(!userCollections.length){section.append(el('p','Сначала создай свою коллекцию в разделе «Коллекции».','muted'));box.append(section);return;}
  const select=el('select');select.append(el('option','Выбери коллекцию'));select.options[0].value='';
  userCollections.forEach(collection=>{const option=el('option',collection.title);option.value=collection.id;select.append(option);});
  const add=el('button','Добавить','action');add.type='button';
  add.addEventListener('click',async()=>{
    const collection=userCollections.find(item=>item.id===select.value);if(!collection)return;
    const type=data.media_type==='tv'?'tv':'movie';
    if(collection.items.some(item=>String(item.tmdb_id)===String(data.id)&&item.media_type===type)){add.textContent='Уже в коллекции ✓';return;}
    const item={tmdb_id:Number(data.id),media_type:type,title:data.localized_title||data.title||data.name||'Без названия',poster_path:data.poster_path||null,release_date:data.release_date||data.first_air_date||'',overview:data.localized_overview||data.overview||'',genres:(data.genres||[]).map(g=>g.name||g),vote_average:Number(data.vote_average||0)};
    if(await saveUserCollectionItems(collection,[...collection.items,item])){add.textContent='Добавлено ✓';}
  });
  section.append(select,add);box.append(section);
}
document.getElementById('createUserCollectionBtn')?.addEventListener('click',openUserCollectionModal);
document.getElementById('userCollectionClose')?.addEventListener('click',closeUserCollectionModal);
document.querySelectorAll('[data-close-user-collection]').forEach(node=>node.addEventListener('click',closeUserCollectionModal));
document.getElementById('userCollectionForm')?.addEventListener('submit',createUserCollection);
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeUserCollectionModal();});

async function loadCollectionCovers(){
 const cards=[...document.querySelectorAll('[data-collection-theme]')];
 for(let start=0;start<cards.length;start+=3)await Promise.all(cards.slice(start,start+3).map(async card=>{
  try{const response=await fetch('/api/discover?'+new URLSearchParams({type:'movie',theme:card.dataset.collectionTheme,sort:'popular'}),{cache:'force-cache'});if(!response.ok)return;const data=await response.json();const art=(data.results||[]).find(item=>item.backdrop_path||item.poster_path);if(!art)return;card.style.setProperty('--collection-art','url("'+mediaImage(art.backdrop_path||art.poster_path,'w780')+'")');card.classList.add('has-art');}catch(error){console.warn('Collection artwork unavailable:',error);}
 }));
}
async function loadRussianShortFilms(){
 const target=document.getElementById('russianShortsShelf');if(!target)return;
 try{const response=await fetch('/api/discover?'+new URLSearchParams({type:'movie',sort:'short_films',page:'1'}),{cache:'force-cache'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Не удалось загрузить короткометражки');target.innerHTML='';const films=(data.results||[]).filter(item=>item.poster_path||item.backdrop_path).slice(0,18);if(!films.length){showMessage(target,'Пока не нашли подходящие российские короткометражки.');return;}films.forEach(media=>createMediaCard(media,target));setupArrowCarousel('#russianShortsShelf');}
 catch(error){showMessage(target,'Не удалось загрузить короткометражки. Попробуй позже.');}
}
let homeSpotlightItems=[],homeSpotlightIndex=0;
function renderHomeSpotlight(){
 const media=homeSpotlightItems[homeSpotlightIndex],art=document.getElementById('featuredArt');if(!media||!art)return;
 const title=media.title||media.name||'История дня',date=(media.release_date||media.first_air_date||'').slice(0,4);
 const imageUrl=media.backdrop_path?mediaImage(media.backdrop_path,'w1280'):'';
 if(imageUrl&&art.dataset.spotlightImage!==imageUrl){
   const probe=new Image();
   probe.onload=()=>{if(homeSpotlightItems[homeSpotlightIndex]===media){art.style.backgroundImage='linear-gradient(90deg,rgba(13,9,14,.9),rgba(13,9,14,.48) 55%,rgba(13,9,14,.12)),linear-gradient(0deg,rgba(13,9,14,.9),transparent 70%),url("'+imageUrl+'")';art.dataset.spotlightImage=imageUrl;}};
   probe.src=imageUrl;
 }
 document.getElementById('featuredTitle').textContent=title;
 document.getElementById('featuredMeta').textContent=[date,media.overview||'История, которую стоит открыть сегодня.'].filter(Boolean).join(' · ').slice(0,155);
 document.getElementById('featuredLink').onclick=e=>{e.preventDefault();openMediaDetails(media);};
 const pos=document.getElementById('featuredPosition');if(pos)pos.textContent=String(homeSpotlightIndex+1).padStart(2,'0')+' / '+String(homeSpotlightItems.length).padStart(2,'0');
}
function moveHomeSpotlight(n){if(!homeSpotlightItems.length)return;homeSpotlightIndex=(homeSpotlightIndex+n+homeSpotlightItems.length)%homeSpotlightItems.length;renderHomeSpotlight();}
document.getElementById('featuredPrev')?.addEventListener('click',()=>moveHomeSpotlight(-1));
document.getElementById('featuredNext')?.addEventListener('click',()=>moveHomeSpotlight(1));
let seasonalMode='movie';
let seasonalConfig=null;
let seasonalCategory='main';
function getSeasonalConfig(date=new Date()){
 const month=date.getMonth()+1,day=date.getDate();
 if((month===12&&day>=1)||(month===1&&day<=7))return {key:'holiday',title:'Зимняя магия · Новый год и Рождество',subtitle:'Праздничные фильмы, рождественские истории и кино для долгих вечеров',collections:[{id:'main',label:'Всё праздничное',theme:'christmas',query:'новогодние и рождественские фильмы'},{id:'newyear',label:'Новый год',theme:'new-year',query:'новогодние фильмы'},{id:'christmas',label:'Рождество',theme:'christmas',query:'рождественские фильмы'},{id:'winter',label:'Зимние истории',theme:'winter',query:'зимние фильмы'}]};
 if((month===10&&day>=15)||(month===11&&day<=2))return {key:'halloween',title:'Ночь историй · Halloween',subtitle:'Хэллоуин, мистика, ведьмы и истории с мурашками',collections:[{id:'main',label:'Вся мистика',theme:'halloween',query:'фильмы на хэллоуин'},{id:'witches',label:'Ведьмы и магия',theme:'witches',query:'фильмы про ведьм'},{id:'ghosts',label:'Призраки',theme:'ghosts',query:'фильмы про призраков'},{id:'mystery',label:'Тайны',theme:'mystery',query:'мистические фильмы'}]};
 if(month===1||month===2)return {key:'winter',title:'Зимние вечера',subtitle:'Снежные истории, уютные фильмы и приключения',collections:[{id:'main',label:'Зимняя коллекция',theme:'winter',query:'зимние фильмы'},{id:'family',label:'Для уютного вечера',theme:'family',query:'семейные зимние фильмы'},{id:'adventure',label:'Приключения',theme:'adventure',query:'зимние приключения'}]};
 if(month>=3&&month<=5)return {key:'spring',title:'Весеннее настроение',subtitle:'Романтика, обновление и лёгкие истории',collections:[{id:'main',label:'Весеннее кино',theme:'spring',query:'весенние фильмы'},{id:'romance',label:'Романтика',theme:'romance',query:'романтические фильмы'},{id:'family',label:'Светлые истории',theme:'family',query:'добрые семейные фильмы'}]};
 if(month>=6&&month<=8)return {key:'summer',title:'Лето в кадре',subtitle:'Каникулы, приключения и тёплые вечера',collections:[{id:'main',label:'Летняя коллекция',theme:'summer',query:'летние фильмы'},{id:'beach',label:'Море и пляж',theme:'beach',query:'фильмы про море и пляж'},{id:'adventure',label:'Путешествия',theme:'adventure',query:'фильмы о путешествиях'}]};
 return {key:'autumn',title:'Осень · Время загадок',subtitle:'Атмосферные истории, тайны и уютные вечера',collections:[{id:'main',label:'Осенняя коллекция',theme:'autumn',query:'осенние фильмы'},{id:'mystery',label:'Загадки',theme:'mystery',query:'детективные фильмы'},{id:'thriller',label:'Триллеры',theme:'psychological-thriller',query:'атмосферные триллеры'}]};
}
async function loadSeasonalShelf(){
 const target=document.getElementById('seasonalShelf');if(!target)return;
 seasonalMode='movie';seasonalConfig=getSeasonalConfig();
 const choices=seasonalConfig.collections||[];
 const selected=choices.find(item=>item.id==='main')||choices[0];
 document.body.classList.toggle('seasonal-holiday',seasonalConfig.key==='holiday');
 document.body.classList.toggle('seasonal-halloween',seasonalConfig.key==='halloween');
 document.body.dataset.seasonalMood=seasonalConfig.key;
 const title=document.getElementById('seasonalTitle');if(title)title.textContent=seasonalConfig.title;
 const subtitle=document.getElementById('seasonalSubtitle');if(subtitle)subtitle.textContent=seasonalConfig.subtitle;
 if(!selected){showMessage(target,'Сезонная подборка скоро появится.');return;}
 target.innerHTML='<p class="muted">Собираем сезонную коллекцию…</p>';
 try{
  const response=await fetch('/api/discover?'+new URLSearchParams({type:'movie',sort:'popular',theme:selected.theme}),{cache:'no-store'});
  const data=response.ok?await response.json():{results:[]};
  let found=data.results||[];
  if(found.length<8){
   const searched=await fetch('/api/search?q='+encodeURIComponent(selected.query),{cache:'no-store'}).then(r=>r.ok?r.json():{results:[]}).catch(()=>({results:[]}));
   found=found.concat((searched.results||[]).filter(item=>item.media_type==='movie'));
  }
  if(found.length<8){
   const fallback=await fetch('/api/trending',{cache:'no-store'}).then(r=>r.ok?r.json():{results:[]}).catch(()=>({results:[]}));
   found=found.concat((fallback.results||[]).filter(item=>item.media_type==='movie'));
  }
  const seen=new Set();found=found.filter(item=>{const key='movie:'+item.id;if(seen.has(key)||!(item.poster_path||item.poster_url))return false;seen.add(key);return true;}).slice(0,18);
  target.innerHTML='';
  if(!seen.size){showMessage(target,'Подборка пока обновляется.');return;}
  found.forEach(item=>createMediaCard(item,target));
 }catch(error){console.error('Seasonal shelf error:',error);showMessage(target,'Не удалось загрузить сезонную подборку.');}
}

async function loadTrending() {
  try {
    const response = await fetch('/api/trending', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Ошибка загрузки новинок');
    const found = (data.results || []).filter(media =>
      media.media_type === 'movie' || media.media_type === 'tv'
    ).slice(0, 12);
    trending.innerHTML = '';
    if (!found.length) {
      showMessage(trending, 'Пока нет популярных фильмов и сериалов.');
      return;
    }
    latestTrending=found;
    homeSpotlightItems=found.filter(media=>media.backdrop_path);
    if(homeSpotlightItems.length){
      homeSpotlightIndex=Math.floor(Math.random()*homeSpotlightItems.length);
      renderHomeSpotlight();
    }
    found.forEach(media => createMediaCard(media, trending));
    renderPersonalRecommendations(found);
  } catch (error) {
    console.error('Не удалось загрузить популярное:', error);
    showMessage(trending, 'Популярное пока недоступно. Поиск при этом можно использовать.');
  }
}

document.querySelectorAll('.tab[data-library-type]').forEach(button => {
  button.addEventListener('click', () => {
    libraryType = button.dataset.libraryType;
    document.querySelectorAll('.tab[data-library-type]').forEach(tab => tab.classList.toggle('active', tab === button));
    filter = 'all';
    document.querySelectorAll('.tab[data-status]').forEach(tab => tab.classList.toggle('active', tab.dataset.status === 'all'));
    render();
  });
});

document.querySelectorAll('.tab[data-status]').forEach(button => {
  button.addEventListener('click', () => {
    filter = button.dataset.status;
    document.querySelectorAll('.tab[data-status]').forEach(tab => {
      tab.classList.toggle('active', tab === button);
    });
    render();
  });
});

searchButton.addEventListener('click', search);
searchInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') search();
});


if (accountButton) accountButton.addEventListener('click', async () => {
  if (!currentUser) return openAuth();
  if (!confirm('Выйти из аккаунта CINÉ CLUB?')) return;
  if (supabaseClient) await supabaseClient.auth.signOut();
});
document.getElementById('authClose')?.addEventListener('click', closeAuth);
document.querySelectorAll('[data-close-auth]').forEach(node => node.addEventListener('click', closeAuth));
document.getElementById('authMode')?.addEventListener('click', () => setAuthMode(authMode === 'login' ? 'signup' : 'login'));
document.getElementById('googleAuth')?.addEventListener('click', () => startSocialLogin('google'));
document.getElementById('appleAuth')?.addEventListener('click', () => startSocialLogin('apple'));
document.getElementById('forgotPassword')?.addEventListener('click', async () => {
  if (!supabaseClient) return showAuthMessage('Сервис аккаунтов пока не загрузился.', true);
  const email = document.getElementById('authEmail').value.trim();
  if (!email) return showAuthMessage('Сначала введи email.', true);
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  showAuthMessage(error ? error.message : 'Если аккаунт существует, письмо для сброса пароля отправлено.');
});
authForm?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!supabaseClient) return showAuthMessage('Сервис аккаунтов пока не загрузился. Обнови страницу.', true);
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const displayName = document.getElementById('authName').value.trim();
  const submit = document.getElementById('authSubmit');
  submit.disabled = true;
  showAuthMessage('Подключаемся…');
  try {
    if (authMode === 'signup') {
      const { data, error } = await supabaseClient.auth.signUp({
        email, password,
        options: { data: { display_name: displayName }, emailRedirectTo: APP_URL }
      });
      if (error) throw error;
      if (data.session) {
        showAuthMessage('Аккаунт создан. Добро пожаловать!');
      } else {
        showAuthMessage('Проверь почту и подтверди адрес, чтобы завершить регистрацию.');
      }
    } else {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      closeAuth();
    }
  } catch (error) {
    const message = error.code === 'email_address_not_authorized'
      ? 'Пока Supabase отправляет письма только на адреса команды проекта. Для регистрации всех пользователей нужно подключить бесплатный SMTP.'
      : (error.message || 'Не удалось выполнить вход.');
    showAuthMessage(message, true);
  } finally {
    submit.disabled = false;
  }
});
if (supabaseClient) {
  supabaseClient.auth.onAuthStateChange((event, session) => {
    const previousUser = currentUser && currentUser.id;
    currentUser = session?.user || null;
    if (currentUser && previousUser && previousUser !== currentUser.id) {
      items = [];
      localStorage.setItem(KEY, '[]');
      lastLoadedUser = null;
      render();
    }
    updateAccountUI();
    if (currentUser) {
      loadAccountLibrary(currentUser);
      loadSocialPanel();
      loadUserCollections();
      loadUserMusicPlaylists();
      loadWatchRooms();
      syncViewingHistory(currentUser.id);
      if (event === 'SIGNED_IN') closeAuth();
    } else if (previousUser) {
      userCollections = [];
      userMusicPlaylists = [];
      renderUserCollections();
      renderUserMusicPlaylists();
      lastLoadedUser = null;
      items = [];
      localStorage.setItem(KEY, '[]');
      render();
    }
  });
  supabaseClient.auth.getSession().then(({ data }) => {
    currentUser = data.session?.user || null;
    updateAccountUI();
    if (currentUser) { loadAccountLibrary(currentUser); loadSocialPanel(); loadUserCollections(); loadUserMusicPlaylists(); loadWatchRooms(); syncViewingHistory(currentUser.id); }
  });
} else {
  updateAccountUI();
}
setAuthMode('login');


const profileModal = document.getElementById('profileModal');
let myProfile = null;
function profileMessage(message, isError) {
  const node = document.getElementById('profileMessage');
  if (node) { node.textContent = message || ''; node.classList.toggle('error', Boolean(isError)); }
}
function openProfileEditor() {
  if (!currentUser) { openAuth(); return; }
  document.getElementById('profileNameInput').value = myProfile?.display_name || currentUser.user_metadata?.display_name || '';
  document.getElementById('profileUsernameInput').value = myProfile?.username || '';
  document.getElementById('profileAvatarInput').value = myProfile?.avatar_url || '';
  document.getElementById('profileBioInput').value = myProfile?.bio || '';
  document.getElementById('profilePublicInput').checked = Boolean(myProfile?.is_public);
  profileModal.classList.add('open');
  profileModal.setAttribute('aria-hidden','false');
  profileMessage('');
}
function closeProfileEditor() {
  profileModal?.classList.remove('open');
  profileModal?.setAttribute('aria-hidden','true');
}
function paintProfile() {
  const name = myProfile?.display_name || 'Твой профиль';
  const username = myProfile?.username ? '@' + myProfile.username : 'Добавь никнейм';
  document.getElementById('profileDisplayName').textContent = name;
  document.getElementById('profileUsername').textContent = username;
  document.getElementById('profileBio').textContent = myProfile?.bio || 'Расскажи о своих кинопредпочтениях.';
  document.getElementById('profilePrivacy').textContent = myProfile?.is_public ? 'Можно найти по нику' : 'Приватный профиль';
  const avatar = document.getElementById('profileAvatar');
  avatar.textContent = (name.trim()[0] || 'C').toUpperCase();
  avatar.style.backgroundImage = myProfile?.avatar_url ? 'url("' + myProfile.avatar_url.replace(/["\\]/g,'') + '")' : '';
  avatar.classList.toggle('has-image', Boolean(myProfile?.avatar_url));
}
function socialRow(title, subtitle, actionText, action) {
  const row = el('div', undefined, 'social-row');
  const copy = el('div', undefined, 'social-row-copy');
  copy.append(el('strong', title), el('small', subtitle || '', 'muted'));
  row.append(copy);
  if (actionText) {
    const button = el('button', actionText, 'tab');
    button.type = 'button';
    button.addEventListener('click', action);
    row.append(button);
  }
  return row;
}

let watchRoomChannel=null;
function roomCode() { const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let code='';for(let i=0;i<6;i++)code+=chars[Math.floor(Math.random()*chars.length)];return code; }
async function loadWatchRooms() {
  const box=document.getElementById('watchRoomsList');if(!box)return;
  if(!currentUser){box.innerHTML='';box.append(el('p','Войди в аккаунт, чтобы создавать комнаты и приглашать друзей.','muted'));return;}
  const {data,error}=await supabaseClient.from('watch_rooms').select('*').eq('status','active').order('created_at',{ascending:false});
  box.innerHTML='';
  if(error){box.append(el('p','Не удалось загрузить комнаты: '+error.message,'muted'));return;}
  watchRooms=data||[];
  if(!watchRooms.length){box.append(el('p','Пока нет активных комнат. Создай первую и отправь код друзьям.','muted'));return;}
  for(const room of watchRooms){
    const card=el('article',undefined,'watch-room-card');
    const info=el('div',undefined,'watch-room-info');
    const {data:roomMembers}=await supabaseClient.from('watch_room_members').select('user_id').eq('room_id',room.id);
    info.append(el('p','WATCH PARTY','eyebrow'),el('h3',room.title),el('small','Код приглашения: '+room.invite_code),el('small','Участников: '+(roomMembers?.length||1)));
    if(room.current_media_title)info.append(el('p','Смотрим: '+room.current_media_title,'muted'));
    const actions=el('div',undefined,'watch-room-actions');
    const copy=el('button','Скопировать код','tab');copy.type='button';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(room.invite_code);copy.textContent='Скопировано ✓';}catch(_){prompt('Код комнаты',room.invite_code);}});
    const leave=el('button',room.host_id===currentUser.id?'Закрыть комнату':'Покинуть','tab subtle-danger');leave.type='button';
    leave.addEventListener('click',async()=>{
      if(!confirm(room.host_id===currentUser.id?'Закрыть комнату для всех?':'Покинуть комнату?'))return;
      let result;
      if(room.host_id===currentUser.id)result=await supabaseClient.from('watch_rooms').update({status:'closed'}).eq('id',room.id);
      else result=await supabaseClient.from('watch_room_members').delete().eq('room_id',room.id).eq('user_id',currentUser.id);
      if(result.error)alert('Не удалось выполнить действие: '+result.error.message);else loadWatchRooms();
    });
    actions.append(copy,leave);card.append(info,actions);box.append(card);
  }
}
async function createWatchRoom(event) {
  event.preventDefault();if(!currentUser){openAuth();return;}
  const title=document.getElementById('watchRoomTitle').value.trim();if(!title)return;
  const submit=event.submitter;if(submit)submit.disabled=true;
  let created=null,error=null;
  for(let attempt=0;attempt<4&&!created;attempt++){
    const result=await supabaseClient.from('watch_rooms').insert({host_id:currentUser.id,title,invite_code:roomCode()}).select().single();
    if(!result.error)created=result.data;else error=result.error;
  }
  if(submit)submit.disabled=false;
  if(!created){alert('Не удалось создать комнату: '+(error?.message||'ошибка'));return;}
  const member=await supabaseClient.from('watch_room_members').insert({room_id:created.id,user_id:currentUser.id});
  if(member.error){alert('Комната создана, но не удалось войти в неё: '+member.error.message);return;}
  document.getElementById('createWatchRoomForm').reset();loadWatchRooms();
}
async function joinWatchRoom(event) {
  event.preventDefault();if(!currentUser){openAuth();return;}
  const code=document.getElementById('watchRoomCode').value.trim().toUpperCase();
  if(!/^[A-HJ-NP-Z2-9]{6}$/.test(code)){alert('Введи корректный код из 6 символов.');return;}
  const submit=event.submitter;if(submit)submit.disabled=true;
  const {error}=await supabaseClient.rpc('join_watch_room',{p_invite_code:code});
  if(submit)submit.disabled=false;
  if(error){alert(error.message);return;}
  document.getElementById('joinWatchRoomForm').reset();loadWatchRooms();
}
document.getElementById('createWatchRoomForm')?.addEventListener('submit',createWatchRoom);
document.getElementById('joinWatchRoomForm')?.addEventListener('submit',joinWatchRoom);
document.getElementById('refreshWatchRooms')?.addEventListener('click',loadWatchRooms);

async function loadSocialPanel() {
  if (!supabaseClient || !currentUser) return;
  const { data: profile, error } = await supabaseClient.from('profiles').select('*').eq('id', currentUser.id).maybeSingle();
  if (error) { console.error('Profile load:', error); return; }
  myProfile = profile || { id: currentUser.id, display_name: currentUser.user_metadata?.display_name || '', is_public: false };
  paintProfile();
  await loadWatchRooms();

  const requestsBox = document.getElementById('friendRequests');
  const friendsBox = document.getElementById('friendsList');
  const { data: requests, error: requestError } = await supabaseClient.from('friend_requests')
    .select('id,sender_id,created_at').eq('recipient_id', currentUser.id).eq('status','pending').order('created_at',{ascending:false});
  requestsBox.innerHTML = '';
  if (requestError) requestsBox.append(el('p','Не удалось загрузить заявки.','muted'));
  else if (!requests?.length) requestsBox.append(el('p','Пока нет новых заявок.','muted'));
  else {
    document.getElementById('requestCount').textContent = String(requests.length);
    const ids = requests.map(row => row.sender_id);
    const { data: people } = await supabaseClient.from('profiles').select('id,username,display_name').in('id',ids);
    requests.forEach(request => {
      const person = people?.find(p => p.id === request.sender_id);
      requestsBox.append(socialRow(person?.display_name || 'Пользователь', person?.username ? '@'+person.username : 'Хочет добавить тебя в друзья', 'Принять', async () => {
        const { error: updateError } = await supabaseClient.from('friend_requests').update({status:'accepted'}).eq('id',request.id);
        if (updateError) alert('Не удалось принять заявку: '+updateError.message);
        else loadSocialPanel();
      }));
    });
  }
  if (!requests?.length) document.getElementById('requestCount').textContent = '0';

  const { data: links, error: friendsError } = await supabaseClient.from('friendships').select('user_one,user_two')
    .or('user_one.eq.'+currentUser.id+',user_two.eq.'+currentUser.id);
  friendsBox.innerHTML = '';
  if (friendsError) friendsBox.append(el('p','Не удалось загрузить друзей.','muted'));
  else if (!links?.length) friendsBox.append(el('p','Пока никого нет. Найди друга по никнейму.','muted'));
  else {
    const ids = links.map(link => link.user_one === currentUser.id ? link.user_two : link.user_one);
    const { data: people } = await supabaseClient.from('profiles').select('id,username,display_name').in('id',ids);
    (people || []).forEach(person => friendsBox.append(socialRow(person.display_name || 'Пользователь', person.username ? '@'+person.username : 'Друг CINÉ CLUB', 'Удалить', async () => {
      if (!confirm('Удалить пользователя из друзей?')) return;
      const one = [currentUser.id,person.id].sort()[0], two = [currentUser.id,person.id].sort()[1];
      const { error: removeError } = await supabaseClient.from('friendships').delete().eq('user_one',one).eq('user_two',two);
      if (removeError) alert('Не удалось удалить друга: '+removeError.message);
      else loadSocialPanel();
    })));
  }
}
async function searchFriends() {
  if (!currentUser) { openAuth(); return; }
  const input = document.getElementById('friendSearchInput');
  const username = input.value.trim().replace(/^@/,'');
  const box = document.getElementById('friendSearchResults');
  box.innerHTML = '';
  if (username.length < 3) { box.append(el('p','Введи никнейм длиной от 3 символов.','muted')); return; }
  const { data, error } = await supabaseClient.from('profiles').select('id,username,display_name')
    .eq('is_public',true).ilike('username',username).neq('id',currentUser.id).limit(5);
  if (error) { box.append(el('p','Ошибка поиска: '+error.message,'muted')); return; }
  if (!data?.length) { box.append(el('p','Публичный профиль с таким никнеймом не найден.','muted')); return; }
  for (const person of data) {
    const { data: existing } = await supabaseClient.from('friend_requests').select('id,status,sender_id')
      .or('and(sender_id.eq.'+currentUser.id+',recipient_id.eq.'+person.id+'),and(sender_id.eq.'+person.id+',recipient_id.eq.'+currentUser.id+')').limit(1).maybeSingle();
    const { data: friendship } = await supabaseClient.from('friendships').select('user_one')
      .eq('user_one',[currentUser.id,person.id].sort()[0]).eq('user_two',[currentUser.id,person.id].sort()[1]).maybeSingle();
    let label = 'Добавить';
    let handler = async () => {
      const { error: sendError } = await supabaseClient.from('friend_requests').insert({sender_id:currentUser.id,recipient_id:person.id});
      if (sendError) alert('Не удалось отправить заявку: '+sendError.message);
      else { box.innerHTML=''; box.append(el('p','Заявка отправлена!','muted')); }
    };
    if (friendship) { label='Уже друзья'; handler=()=>{}; }
    else if (existing?.status === 'pending') { label=existing.sender_id === currentUser.id ? 'Заявка отправлена' : 'Ответь на заявку'; handler=()=>{}; }
    box.append(socialRow(person.display_name || 'Пользователь','@'+person.username,label,handler));
  }
}
document.getElementById('editProfileBtn')?.addEventListener('click',openProfileEditor);
document.getElementById('profileClose')?.addEventListener('click',closeProfileEditor);
document.querySelectorAll('[data-close-profile]').forEach(node=>node.addEventListener('click',closeProfileEditor));
document.getElementById('friendSearchBtn')?.addEventListener('click',searchFriends);
document.getElementById('friendSearchInput')?.addEventListener('keydown',event=>{if(event.key==='Enter')searchFriends();});
document.getElementById('profileForm')?.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!currentUser)return;
  const username=document.getElementById('profileUsernameInput').value.trim();
  if(username && !/^[A-Za-z0-9_]{3,24}$/.test(username))return profileMessage('Никнейм: 3–24 символа, только латиница, цифры и _.',true);
  const avatar=document.getElementById('profileAvatarInput').value.trim();
  if(avatar && !/^https:\/\//i.test(avatar))return profileMessage('Для аватара используй безопасную ссылку https://',true);
  const payload={
    id:currentUser.id,
    username:username || null,
    display_name:document.getElementById('profileNameInput').value.trim(),
    avatar_url:avatar || null,
    bio:document.getElementById('profileBioInput').value.trim(),
    is_public:document.getElementById('profilePublicInput').checked,
    updated_at:new Date().toISOString()
  };
  const {data,error}=await supabaseClient.from('profiles').upsert(payload).select().single();
  if(error)return profileMessage(error.code==='23505'?'Этот никнейм уже занят. Выбери другой.':error.message,true);
  myProfile=data;paintProfile();profileMessage('Профиль сохранён!');setTimeout(closeProfileEditor,700);
});


async function loadNewReleases(){
  const target=document.getElementById('newReleases');
  if(!target)return;
  showMessage(target,'Подбираем свежие премьеры…');
  try{
    const [globalResponse, russianResponse, shortsResponse]=await Promise.all([
      fetch('/api/discover?'+new URLSearchParams({type:'movie',sort:'releases',page:'1'}),{cache:'no-store'}),
      fetch('/api/discover?'+new URLSearchParams({type:'movie',sort:'ru_new',page:'1'}),{cache:'no-store'}),
      fetch('/api/discover?'+new URLSearchParams({type:'movie',sort:'short_films',page:'1'}),{cache:'force-cache'})
    ]);
    const [globalData,russianData,shortsData]=await Promise.all([globalResponse.json(),russianResponse.json(),shortsResponse.ok?shortsResponse.json():Promise.resolve({results:[]})]);
    if(!globalResponse.ok)throw new Error(globalData.error||'Ошибка загрузки премьер');
    const combined=[...(globalData.results||[]),...(russianResponse.ok?(russianData.results||[]):[]),...(shortsData.results||[]).slice(0,6)];
    const seen=new Set();
    const found=combined.filter(item=>{
      const key=(item.media_type||'movie')+':'+item.id;
      if(seen.has(key)||!(item.poster_path||item.poster_url))return false;
      seen.add(key);return true;
    }).slice(0,24);
    target.innerHTML='';
    if(!found.length){showMessage(target,'Свежие премьеры пока не найдены.');return;}
    found.forEach(media=>createMediaCard(media,target));
  }catch(error){
    console.error('Не удалось загрузить премьеры:',error);
    showMessage(target,'Не удалось загрузить премьеры. Попробуй обновить страницу.');
  }
}
async function loadSeriesPicks(){
  const target=document.getElementById('seriesPicks');
  if(!target)return;
  showMessage(target,'Подбираем популярные сериалы…');
  try{
    const response=await fetch('/api/discover?type=tv&sort=popular',{cache:'no-store'});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||'Ошибка загрузки сериалов');
    const found=(data.results||[]).filter(item=>item.poster_path||item.poster_url).slice(0,14);
    target.innerHTML='';
    if(!found.length){showMessage(target,'Популярные сериалы пока не найдены.');return;}
    found.forEach(media=>createMediaCard(media,target));
  }catch(error){
    console.error('Не удалось загрузить сериалы:',error);
    showMessage(target,'Не удалось загрузить сериалы. Попробуй обновить страницу.');
  }
}

render();
setupDiscoveryCarousels();
loadTrending();
loadSeasonalShelf();
loadCollectionCovers();
loadNewReleases();
loadSeriesPicks();

function updateOfflineStatus() {
  const bar = document.getElementById('offlineStatus');
  const label = document.getElementById('offlineStatusText');
  if (!bar) return;
  const offline = !navigator.onLine;
  const pending = localStorage.getItem(SYNC_PENDING_KEY) === '1';
  bar.hidden = !offline && !pending;
  bar.classList.toggle('is-pending', !offline && pending);
  if (label) label.textContent = offline
    ? 'Нет подключения к интернету · офлайн-режим'
    : pending ? 'Изменения сохранены · ожидают синхронизации' : '';
}
window.addEventListener('online', () => {
  updateOfflineStatus();
  if (currentUser) syncLibrary();
});
window.addEventListener('offline', updateOfflineStatus);
window.addEventListener('storage', updateOfflineStatus);
updateOfflineStatus();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(error => {
      console.warn('Service worker registration failed:', error);
    });
  });
}


// CINÉ CLUB appearance preferences
const THEME_KEY = 'cine-club-theme-v1';
const themeNames = { plum: 'фирменная', light: 'светлая', night: 'ночная' };
const themeOrder = ['plum', 'light', 'night'];
function applyTheme(theme) {
  const selected = themeOrder.includes(theme) ? theme : 'plum';
  document.documentElement.dataset.theme = selected === 'plum' ? '' : selected;
  if (selected === 'plum') document.documentElement.removeAttribute('data-theme');
  const button = document.getElementById('themeToggle');
  if (button) {
    button.title = 'Тема: ' + themeNames[selected] + '. Нажми, чтобы переключить.';
    button.setAttribute('aria-label', button.title);
    button.innerHTML = (selected === 'light' ? '☼' : selected === 'night' ? '☾' : '◐') + ' <span>' + (selected === 'light' ? 'Светлая' : selected === 'night' ? 'Ночная' : 'Тема') + '</span>';
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = selected === 'light' ? '#f4eef0' : selected === 'night' ? '#09080b' : '#191219';
  const manifestTheme = selected === 'light' ? '#f4eef0' : selected === 'night' ? '#09080b' : '#191219';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', manifestTheme);
  localStorage.setItem(THEME_KEY, selected);
}
let currentTheme = localStorage.getItem(THEME_KEY) || 'plum';
applyTheme(currentTheme);
document.getElementById('themeToggle')?.addEventListener('click', () => {
  const index = themeOrder.indexOf(currentTheme);
  currentTheme = themeOrder[(index + 1) % themeOrder.length];
  applyTheme(currentTheme);
});


// Quick-access navigation drawer
(function setupDrawer(){
  const root=document.body;
  const toggle=document.getElementById('menuToggle');
  const edge=document.getElementById('drawerEdgeHandle');
  const close=document.getElementById('drawerClose');
  const shade=document.getElementById('drawerShade');
  const drawer=document.getElementById('sideDrawer');
  const accountAction=document.getElementById('drawerAccountBtn');
  const accountName=document.getElementById('drawerAccountName');
  let hoverCloseTimer=null;
  function open(){clearTimeout(hoverCloseTimer);root.classList.add('drawer-open');drawer?.setAttribute('aria-hidden','false');toggle?.setAttribute('aria-expanded','true');edge?.setAttribute('aria-expanded','true');}
  function shut(){clearTimeout(hoverCloseTimer);root.classList.remove('drawer-pinned','drawer-open');drawer?.setAttribute('aria-hidden','true');toggle?.setAttribute('aria-expanded','false');edge?.setAttribute('aria-expanded','false');}
  function scheduleHoverClose(){clearTimeout(hoverCloseTimer);hoverCloseTimer=setTimeout(()=>{if(!root.classList.contains('drawer-pinned'))shut();},180);}
  function cancelHoverClose(){clearTimeout(hoverCloseTimer);}
  toggle?.addEventListener('click',()=>{root.classList.add('drawer-pinned');open();});
  edge?.addEventListener('click',()=>{if(root.classList.contains('drawer-open'))shut();else{root.classList.add('drawer-pinned');open();}});
  edge?.addEventListener('mouseenter',()=>{if(window.matchMedia('(hover: hover) and (pointer: fine)').matches)open();});
  edge?.addEventListener('focus',open);
  drawer?.addEventListener('mouseenter',cancelHoverClose);
  drawer?.addEventListener('mouseleave',()=>{if(window.matchMedia('(hover: hover) and (pointer: fine)').matches)scheduleHoverClose();});
  drawer?.addEventListener('focusin',cancelHoverClose);
  drawer?.addEventListener('focusout',event=>{if(!drawer.contains(event.relatedTarget))scheduleHoverClose();});
  close?.addEventListener('click',shut);
  shade?.addEventListener('click',shut);
  drawer?.querySelectorAll('a').forEach(link=>link.addEventListener('click',event=>{
    const page=link.dataset.page||'home';
    const pageClasses=['page-library','page-community','page-genres','page-collections','page-stats','page-universe','page-music'];
    document.body.classList.remove(...pageClasses);
    if(page==='library'||page==='community'||page==='genres'||page==='collections'||page==='stats'||page==='universe'||page==='music'){
      event.preventDefault();
      document.body.classList.add('page-'+page);
      shut();window.scrollTo({top:0,behavior:'smooth'});
      if(page==='genres')loadDiscoveryGenres();
      if(page==='collections')setupArrowCarousel('#collectionResults');
    } else {
      document.body.classList.add('page-home');
      shut();
      const href=link.getAttribute('href');
      if(href==='#recommendSection'||href==='#trendingSection')document.querySelector(href)?.scrollIntoView({behavior:'smooth',block:'start'});
      else window.scrollTo({top:0,behavior:'smooth'});
    }
  }));
  accountAction?.addEventListener('click',()=>{shut();document.getElementById('accountBtn')?.click();});
  const updateName=()=>{if(accountName)accountName.textContent=currentUser?.email||'Твоё кино-пространство';if(accountAction)accountAction.textContent=currentUser?'Выйти из аккаунта':'Войти в аккаунт';};
  updateName();
  const originalUpdate=updateAccountUI;
  window.updateAccountUI=function(){originalUpdate();updateName();};
  document.addEventListener('keydown',event=>{if(event.key==='Escape')shut();});
})();;
