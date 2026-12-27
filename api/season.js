module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: 'TMDB_READ_TOKEN is not configured' });
  const id = Number(req.query.id);
  const season = Number(req.query.season);
  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(season) || season < 0) {
    return res.status(400).json({ error: 'A valid TV id and season number are required' });
  }
  try {
    const response = await fetch('https://api.themoviedb.org/3/tv/' + id + '/season/' + season + '?language=ru-RU', {
      headers: { Authorization: 'Bearer ' + token, accept: 'application/json' }
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    return res.status(200).json(data);
  } catch (error) {
    return res.status(500).json({ error: 'TMDB season request failed' });
  }
};
