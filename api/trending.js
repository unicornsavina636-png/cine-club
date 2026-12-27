module.exports = async (_req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: "TMDB_READ_TOKEN is not configured" });

  try {
    const response = await fetch("https://api.themoviedb.org/3/trending/all/week?language=ru-RU", {
      headers: {
        Authorization: "Bearer " + token,
        accept: "application/json"
      }
    });

    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);

    data.results = (data.results || []).map(item => ({
      ...item,
      poster_url: item.poster_path
        ? "/api/poster?path=" + encodeURIComponent(item.poster_path)
        : null
    }));

    return res.status(200).json(data);
  } catch (e) {
    return res.status(500).json({ error: "TMDB request failed" });
  }
};
