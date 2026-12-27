module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: 'TMDB_READ_TOKEN is not configured' });
  const id = Number(req.query.id);
  const language = typeof req.query.language === 'string' ? req.query.language : 'ru-RU';
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'A valid collection id is required' });
  try {
    const response = await fetch('https://api.themoviedb.org/3/collection/' + id + '?language=' + encodeURIComponent(language), {
      headers: { Authorization: 'Bearer ' + token, accept: 'application/json' }
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    return res.status(200).json(data);
  } catch (error) {
    return res.status(500).json({ error: 'TMDB collection request failed' });
  }
};
