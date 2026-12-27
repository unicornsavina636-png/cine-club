'use strict';

const KEY = 'cine-club-library-v1';

let items = [];
let filter = 'all';

try {
  const saved = localStorage.getItem(KEY);
  const parsed = saved ? JSON.parse(saved) : [];
  items = Array.isArray(parsed) ? parsed : [];
} catch (error) {
  console.error('Ошибка чтения библиотеки:', error);
}

const results = document.getElementById('results');
const empty = document.getElementById('empty');
const count = document.getElementById('count');
const searchInput = document.getElementById('search');
const searchButton = document.getElementById('searchBtn');
const trending = document.getElementById('trending');

function save() {
  localStorage.setItem(KEY, JSON.stringify(items));
  render();
}

function make(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function render() {
  const shown = items.filter(item =>
    filter === 'all' || item.status === filter
  );

  results.innerHTML = '';

  shown.forEach(item => {
    const card = make('article', undefined, 'card');

    if (item.poster_url) {
      const img = make('img');
      img.src = item.poster_url;
      img.alt = item.title;
      img.loading = 'lazy';
      img.style.cssText =
        'width:100%;max-width:150px;border-radius:10px;display:block;margin-bottom:12px;object-fit:cover;';
      card.append(img);
    }

    card.append(
      make('h3', item.title),
      make('p',
        (item.kind === 'tv' ? 'Сериал' : 'Фильм') +
        (item.year ? ' · ' + item.year : '')
      ),
      make('p',
        Array.isArray(item.genres) && item.genres.length
          ? item.genres.join(' · ')
          : 'Жанры не указаны',
        'muted'
      ),
      make('p',
        '⭐ TMDB: ' +
        (Number(item.rating) > 0
          ? Number(item.rating).toFixed(1)
          : 'Нет оценки')
      )
    );

    const personalLabel = make('label', 'Моя оценка: ');
    const personal = make('select');

    const none = make('option', 'Не оценено');
    none.value = '';
    personal.append(none);

    for (let n = 1; n <= 10; n++) {
      const option = make('option', n + '/10');
      option.value = String(n);
      personal.append(option);
    }

    personal.value = item.my_rating ? String(item.my_rating) : '';

    personal.onchange = () => {
      item.my_rating = personal.value
        ? Number(personal.value)
        : null;
      save();
    };

    personalLabel.append(personal);
    card.append(personalLabel);

    const status = make('select');

    [
      ['want', 'Хочу посмотреть'],
      ['watching', 'Смотрю'],
      ['watched', 'Просмотрено'],
      ['favorite', 'Любимое']
    ].forEach(([value, label]) => {
      const option = make('option', label);
      option.value = value;
      option.selected = (item.status || 'want') === value;
      status.append(option);
    });

    status.onchange = () => {
      item.status = status.value;
      save();
    };

    const del = make('button', 'Удалить', 'tab');
    del.type = 'button';
    del.onclick = () => {
      items = items.filter(x => x.id !== item.id);
      save();
    };

    card.append(
      make('p'),
      status,
      document.createTextNode(' '),
      del
    );

    results.append(card);
  });

  empty.style.display = shown.length ? 'none' : 'block';

  if (count) {
    count.textContent = items.length + ' записей';
  }
}

function showError(message) {
  trending.innerHTML = '';
  trending.append(make('p', message, 'muted'));
}

async function search() {
  const q = searchInput.value.trim();
  if (!q) {
    showError('Введи название фильма или сериала.');
    return;
  }

  searchButton.disabled = true;
  searchButton.textContent = 'Ищем…';
  showError('Ищем фильмы и сериалы…');

  try {
    const response = await fetch(
      '/api/search?q=' + encodeURIComponent(q),
      { cache: 'no-store' }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Ошибка поиска: ' + response.status);
    }

    trendingHTML = '';

    const found = (data.results || []).filter(m =>
      m.media_type === 'movie' || m.media_type === 'tv'
    ).slice(0, 12);

    if (!found.length) {
      showError('Ничего не найдено. Попробуй другое название.');
      return;
    }

    found.forEach(m => {
      const title = m.title || m.name || 'Без названия';
      const year = (
        m.release_date || m.first_air_date || ''
      ).slice(0, 4);

      const kind = m.media_type === 'tv' ? 'tv' : 'movie';

      const card = make('article', undefined, 'card');

      if (m.poster_url || m.poster_path) {
        const img = make('img');
        img.src = m.poster_url ||
          'https://image.tmdb.org/t/p/w500' + m.poster_path;
        img.alt = title;
        img.loading = 'lazy';
        img.style.cssText =
          'width:100%;max-width:150px;border-radius:10px;display:block;margin-bottom:12px;object-fit:cover;';
        card.append(img);
      }

      card.append(
        make('h3', title),
        make('p',
          (kind === 'tv' ? 'Сериал' : 'Фильм') +
          (year ? ' · ' + year : '')
        ),
        make('p',
          Array.isArray(m.genres) && m.genres.length
            ? m.genres.join(' · ')
            : 'Жанры не указаны',
          'muted'
        ),
        make('p',
          '⭐ TMDB: ' +
          (Number(m.rating || m.vote_average) > 0
            ? Number(m.rating || m.vote_average).toFixed(1)
            : 'Нет оценки')
        )
      );

      const add = make('button', 'Добавить', 'action');
      add.type = 'button';

      add.onclick = () => {
        const exists = items.some(x =>
          String(x.tmdb_id) === String(m.id) && x.kind === kind
        );

        if (exists) {
          add.textContent = 'Уже в кинотеке ✓';
          return;
        }

        items.push({
          id: Date.now() + Math.random(),
          tmdb_id: m.id,
          title,
          year,
          kind,
          status: 'want',
          poster_url: m.poster_url ||
            (m.poster_path
              ? 'https://image.tmdb.org/t/p/w500' + m.poster_path
              : ''),
          genres: m.genres || [],
          rating: Number(m.rating || m.vote_average || 0),
          my_rating: null
        });

        save();
        add.textContent = 'Добавлено ✓';
      };

      card.append(add);
      trending.append(card);
    });

  } catch (error) {
    console.error('Ошибка поиска:', error);
    showError('Ошибка поиска: ' + error.message);
  } finally {
    searchButton.disabled = false;
    searchButton.textContent = 'Найти';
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

render();.inner
