module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: 'TMDB_READ_TOKEN is not configured' });
  const type = ['movie', 'tv'].includes(req.query.type) ? req.query.type : 'movie';
  const sort = req.query.sort === 'releases' ? 'releases' : 'popular';
  const genre = req.query.genre ? String(req.query.genre) : '';
  if (genre && !/^\d{1,5}$/.test(genre)) return res.status(400).json({ error: 'Invalid genre id' });
  const headers = { Authorization: 'Bearer ' + token, accept: 'application/json' };
  const today = new Date();
  const date = value => value.toISOString().slice(0, 10);
  const from = new Date(today); from.setDate(from.getDate() - 150);
  const until = new Date(today); until.setDate(until.getDate() + 60);
  const params = new URLSearchParams({
    language: 'ru-RU',
    include_adult: 'false',
    include_video: 'false',
    page: '1',
    sort_by: 'popularity.desc',
    'vote_count.gte': '8'
  });
  if (genre) params.set('with_genres', genre);
  if (sort === 'releases') {
    const dateField = type === 'tv' ? 'first_air_date' : 'primary_release_date';
    params.set(dateField + '.gte', date(from));
    params.set(dateField + '.lte', date(until));
  }
  try {
    const response = await fetch('https://api.themoviedb.org/3/discover/' + type + '?' + params.toString(), { headers });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    const genreResponse = await fetch('https://api.themoviedb.org/3/genre/' + type + '/list?language=ru-RU', { headers });
    const genreData = await genreResponse.json();
    const genreMap = Object.fromEntries((genreData.genres || []).map(item => [item.id, item.name]));
    data.results = (data.results || []).map(item => ({
      ...item,
      media_type: type,
      poster_url: item.poster_path ? '/api/poster?path=' + encodeURIComponent(item.poster_path) : null,
      genres: (item.genre_ids || []).map(id => genreMap[id]).filter(Boolean),
      rating: item.vote_average || 0
    }));
    return res.status(200).json(data);
  } catch (error) {
    return res.status(500).json({ error: 'TMDB discovery request failed' });
  }
};
