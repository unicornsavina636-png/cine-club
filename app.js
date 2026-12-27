'use strict';

const KEY = 'cine-club-library-v1';
let items = [];
let filter = 'all';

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

const SUPABASE_URL = 'https://lslifalvklofsbzawxro.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VsU8b1Kt6IULSEIwUmLqkA_VxS0zkF7';
const supabaseClient = window.supabase && window.supabase.createClient
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
  : null;
let currentUser = null;
let authMode = 'login';
let lastLoadedUser = null;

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
    notes: item.notes || ''
  };
}
async function syncLibrary() {
  if (!supabaseClient || !currentUser) return;
  const payload = items.filter(item => item.tmdb_id).map(dbItem);
  if (!payload.length) return;
  const { error } = await supabaseClient.from('library_items').upsert(payload, {
    onConflict: 'user_id,tmdb_id,media_type'
  });
  if (error) {
    console.error('Ошибка синхронизации кинотеки:', error);
    showAuthMessage('Не удалось синхронизировать кинотеку. Проверь подключение к интернету.', true);
  }
}
async function loadAccountLibrary(user) {
  if (!supabaseClient || !user || lastLoadedUser === user.id) return;
  lastLoadedUser = user.id;
  const { data, error } = await supabaseClient.from('library_items').select('*').order('created_at', { ascending: false });
  if (error) {
    console.error('Ошибка загрузки кинотеки:', error);
    showAuthMessage('Не удалось загрузить твою кинотеку.', true);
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
    notes: row.notes || ''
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
    options: { redirectTo: window.location.origin }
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

function render() {
  if (!results || !empty) return;
  const shown = items.filter(item => filter === 'all' || item.status === filter);
  results.innerHTML = '';

  shown.forEach(item => {
    const card = el('article', undefined, 'card');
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
      ['watched', 'Просмотрено'],
      ['favorite', 'Любимое']
    ].forEach(([value, label]) => {
      const option = el('option', label);
      option.value = value;
      option.selected = (item.status || 'want') === value;
      status.append(option);
    });
    status.addEventListener('change', () => {
      item.status = status.value;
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
}

function showMessage(container, message) {
  container.innerHTML = '';
  container.append(el('p', message, 'muted'));
}

function isAlreadySaved(id, kind) {
  return items.some(item => String(item.tmdb_id) === String(id) && item.kind === kind);
}

function createMediaCard(media, container) {
  const title = media.title || media.name || 'Без названия';
  const date = media.release_date || media.first_air_date || '';
  const year = date.slice(0, 4);
  const kind = media.media_type === 'tv' ? 'tv' : 'movie';
  const card = el('article', undefined, 'card');
  const posterUrl = media.poster_url || (media.poster_path ? '/api/poster?path=' + encodeURIComponent(media.poster_path) : '');

  poster(card, posterUrl, title);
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
    if (!found.length) {
      showMessage(trending, 'Ничего не найдено. Попробуй другое название.');
      return;
    }
    found.forEach(media => createMediaCard(media, trending));
  } catch (error) {
    console.error('Ошибка поиска:', error);
    showMessage(trending, 'Не удалось выполнить поиск: ' + error.message);
  } finally {
    searchButton.disabled = false;
    searchButton.textContent = 'Найти';
  }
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
    found.forEach(media => createMediaCard(media, trending));
  } catch (error) {
    console.error('Не удалось загрузить популярное:', error);
    showMessage(trending, 'Популярное пока недоступно. Поиск при этом можно использовать.');
  }
}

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
        options: { data: { display_name: displayName }, emailRedirectTo: window.location.origin }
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
      if (event === 'SIGNED_IN') closeAuth();
    } else if (previousUser) {
      lastLoadedUser = null;
      items = [];
      localStorage.setItem(KEY, '[]');
      render();
    }
  });
  supabaseClient.auth.getSession().then(({ data }) => {
    currentUser = data.session?.user || null;
    updateAccountUI();
    if (currentUser) loadAccountLibrary(currentUser);
  });
} else {
  updateAccountUI();
}
setAuthMode('login');

render();
loadTrending();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(error => {
      console.warn('Service worker registration failed:', error);
    });
  });
}
