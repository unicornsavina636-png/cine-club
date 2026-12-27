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
    return res.status(response.status).json(data);
  } catch (e) {
    return res.status(500).json({ error: "TMDB request failed" });
  }
};
