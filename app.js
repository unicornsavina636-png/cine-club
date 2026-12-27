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

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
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

render();
loadTrending();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/public/sw.js').catch(error => {
      console.warn('Service worker registration failed:', error);
    });
  });
}
