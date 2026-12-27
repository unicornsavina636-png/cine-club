module.exports = async (_req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: 'TMDB_READ_TOKEN is not configured' });
  const headers = { Authorization: 'Bearer ' + token, accept: 'application/json' };
  try {
    const [movieResponse, tvResponse] = await Promise.all([
      fetch('https://api.themoviedb.org/3/genre/movie/list?language=ru-RU', { headers }),
      fetch('https://api.themoviedb.org/3/genre/tv/list?language=ru-RU', { headers })
    ]);
    const [movie, tv] = await Promise.all([movieResponse.json(), tvResponse.json()]);
    if (!movieResponse.ok) return res.status(movieResponse.status).json(movie);
    if (!tvResponse.ok) return res.status(tvResponse.status).json(tv);
    return res.status(200).json({ movie: movie.genres || [], tv: tv.genres || [] });
  } catch (error) {
    return res.status(500).json({ error: 'TMDB genres request failed' });
  }
};
