const KEY = 'cine-club-library-v1';
let items = [];

try {
  const saved = localStorage.getItem(KEY);
  const parsed = saved ? JSON.parse(saved) : [];
  items = Array.isArray(parsed) ? parsed : [];
} catch (error) {
  console.error('Ошибка чтения кинотеки:', error);
  const backup = localStorage.getItem(KEY);
  if (backup) {
    localStorage.setItem(KEY + '-backup', backup);
  }
}
let filter = 'all';

const results = document.getElementById('results');
const empty = document.getElementById('empty');

function save() {
  localStorage.setItem(KEY, JSON.stringify(items));
  render();
}

function render() {
  const shown = items.filter(x => filter === 'all' || x.status === filter);
  results.innerHTML = '';

  shown.forEach(item => {
    const card = document.createElement('article');
    card.className = 'card';

    if (item.poster_url) {
      const img = document.createElement('img');
      img.src = item.poster_url;
      img.alt = item.title;
      img.style.cssText = 'width:100%;max-width:150px;border-radius:10px;display:block;margin-bottom:12px;object-fit:cover;';
      card.append(img);
    }

    const title = document.createElement('h3');
    title.textContent = item.title;

    const meta = document.createElement('p');
    meta.textContent =
      (item.kind === 'tv' ? 'Сериал' : 'Фильм') +
      (item.year ? ' · ' + item.year : '');

    const genres = document.createElement('p');
    genres.className = 'muted';
    genres.textContent = item.genres?.join(' · ') || 'Жанры не указаны';

    const rating = document.createElement('p');
    rating.textContent = '⭐ TMDB: ' +
      (item.rating ? Number(item.rating).toFixed(1) : 'Нет оценки');

    const personalLabel = document.createElement('label');
    personalLabel.textContent = 'Моя оценка: ';

    const personalRating = document.createElement('select');

    const noRating = document.createElement('option');
    noRating.value = '';
    noRating.textContent = 'Не оценено';
    personalRating.append(noRating);

    for (let n = 1; n <= 10; n++) {
      const option = document.createElement('option');
      option.value = n;
      option.textContent = n + '/10';
      personalRating.append(option);
    }

    personalRating.value = item.my_rating || '';

    personalRating.onchange = () => {
      item.my_rating = personalRating.value
        ? Number(personalRating.value)
        : null;
      save();
    };

    const select = document.createElement('select');

    [
      ['want', 'Хочу посмотреть'],
      ['watching', 'Смотрю'],
      ['watched', 'Просмотрено'],
      ['favorite', 'Любимое']
    ].forEach(([v, l]) => {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = l;
      o.selected = item.status === v;
      select.append(o);
    });

    select.onchange = () => {
      item.status = select.value;
      save();
    };

    const del = document.createElement('button');
    del.className = 'tab';
    del.textContent = 'Удалить';

    del.onclick = () => {
      items = items.filter(x => x.id !== item.id);
      save();
    };

    card.append(
      title,
      meta,
      genres,
      rating,
      personalLabel,
      personalRating,
      document.createElement('br'),
      select,
      document.createTextNode(' '),
      del
    );

    results.append(card);
  });

  empty.style.display = shown.length ? 'none' : 'block';

  document.getElementById('count').textContent =
    items.length + ' записей';
}

document.querySelectorAll('.tab[data-status]').forEach(b => {
  b.onclick = () => {
    filter = b.dataset.status;

    document.querySelectorAll('.tab[data-status]').forEach(x => {
      x.classList.toggle('active', x === b);
    });

    render();
  };
});

async function search() {
  const q = document.getElementById('search').value.trim();
  if (!q) return;

  const box = document.getElementById('trending');
  box.innerHTML = '<p class="muted">Ищем…</p>';

  try {
    const r = await fetch('/api/search?q=' + encodeURIComponent(q));
    const data = await r.json();

    if (!r.ok) {
      throw new Error(data.error || 'Search unavailable');
    }

    box.innerHTML = '';

    (data.results || []).slice(0, 8).forEach(m => {
      const title = m.title || m.name || 'Без названия';
      const year = (m.release_date || m.first_air_date || '').slice(0, 4);

      const card = document
