module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: 'TMDB_READ_TOKEN is not configured' });
  const id = Number(req.query.id);
  const type = req.query.type === 'tv' ? 'tv' : 'movie';
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'A valid TMDB id is required' });
  try {
    const response = await fetch('https://api.themoviedb.org/3/' + type + '/' + id + '?language=ru-RU&append_to_response=credits,videos,recommendations,similar,external_ids,translations', {
      headers: { Authorization: 'Bearer ' + token, accept: 'application/json' }
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    const localized = (data.translations?.translations || []).find(entry => entry.iso_639_1 === 'ru' && entry.data);
    const localizedTitle = type === 'tv' ? localized?.data?.name : localized?.data?.title;
    return res.status(200).json({ ...data, ...(localized ? { localized_overview: localized.data.overview || '' } : {}), ...(localizedTitle ? { localized_title: localizedTitle } : {}), media_type: type });
  } catch (error) {
    return res.status(500).json({ error: 'TMDB details request failed' });
  }
};
