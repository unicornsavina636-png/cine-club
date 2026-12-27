rl) {
        const img = document.createElement('img');
        img.src = m.poster_url;
        img.alt = title;
        img.style.cssText = 'width:100%;max-width:150px;border-radius:10px;display:block;margin-bottom:12px;object-fit:cover;';
        card.append(img);
      }

      const h = document.createElement('h3');
      h.textContent = title;

      const p = document.createElement('p');
      p.textContent =
        (m.media_type === 'tv' ? 'Сериал' : 'Фильм') +
        (year ? ' · ' + year : '');

      const genre = document.createElement('p');
      genre.className = 'muted';
      genre.textContent = m.genres?.join(' · ') || 'Жанры не указаны';

      const rating = document.createElement('p');
      rating.textContent = '⭐ TMDB: ' +
        (m.rating ? Number(m.rating).toFixed(1) : 'Нет оценки');

      const add = document.createElement('button');
      add.className = 'action';
      add.textContent = 'Добавить';

      add.onclick = () => {
        if (!items.some(x => x.tmdb_id === m.id && x.kind === (m.media_type === 'tv' ? 'tv' : 'movie'))) {
          items.push({
            id: Date.now() + Math.random(),
            tmdb_id: m.id,
            title,
            year,
            kind: m.media_type === 'tv' ? 'tv' : 'movie',
            status: 'want',
            poster_url: m.poster_url || '',
            genres: m.genres || [],
            rating: m.rating || 0,
            my_rating: null
          });
          save();
          add.textContent = 'Добавлено ✓';
        } else {
          add.textContent = 'Уже в кинотеке ✓';
        }
      };

      card.append(h, p, genre, rating, add);
      box.append(card);
    });

    if (!box.children.length) box.textContent = 'Ничего не найдено.';
  } catch (e) {
    box.innerHTML = '<p class="muted">Не удалось выполнить поиск. Проверь подключение TMDB.</p>';
  }
}

document.getElementById('searchBtn').onclick = search;

document.getElementById('search').addEventListener('keydown', e => {
  if (e.key === 'Enter') search();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () =>
    navigator.serviceWorker.register('/public/sw.js').catch(() => {})
  );
}

render();_u
