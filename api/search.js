module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: "TMDB_READ_TOKEN is not configured" });
  const q = req.query.q;
  if (!q) return res.status(400).json({ error: "Missing search query" });
  try {
    const response = await fetch("https://api.themoviedb.org/3/search/multi?query=" + encodeURIComponent(q) + "&include_adult=false&language=ru-RU&page=1", {
      headers: { Authorization: "Bearer " + token, accept: "application/json" }
    });
    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (e) {
    return res.status(500).json({ error: "TMDB request failed" });
  }
};
