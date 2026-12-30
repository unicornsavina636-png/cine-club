module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: 'TMDB_READ_TOKEN is not configured' });
  try {
    const headers = { Authorization: 'Bearer ' + token, accept: 'application/json' };
    const year = new Date().getUTCFullYear();
    const pages = await Promise.all([1, 2, 3].map(async page => {
      const params = new URLSearchParams({
        language: 'ru-RU',
        sort_by: 'popularity.desc',
        include_adult: 'false',
        with_original_language: 'ru',
        with_origin_country: 'RU',
        'with_runtime.gte': '3',
        'with_runtime.lte': '40',
        'primary_release_date.gte': String(year - 5) + '-01-01',
        'primary_release_date.lte': String(year) + '-12-31',
        'vote_count.gte': '1',
        page: String(page)
      });
      const response = await fetch('https://api.themoviedb.org/3/discover/movie?' + params.toString(), { headers });
      if (!response.ok) throw new Error('TMDB short film discovery failed');
      return response.json();
    }));
    const unique = new Map();
    pages.flatMap(page => page.results || []).forEach(item => {
      if (item.id && !unique.has(item.id)) unique.set(item.id, { ...item, media_type: 'movie' });
    });
    const results = [...unique.values()].sort((a, b) => Number(b.popularity || 0) - Number(a.popularity || 0));
    return res.status(200).json({ results, total_results: results.length, category: 'Russian short films', runtime_max: 40 });
  } catch (error) {
    return res.status(502).json({ error: 'Не удалось загрузить российские короткометражки' });
  }
};
