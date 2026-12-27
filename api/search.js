module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;

  if (!token) {
    return res.status(503).json({
      error: "TMDB_READ_TOKEN is not configured"
    });
  }

  const q = req.query.q;

  if (!q) {
    return res.status(400).json({
      error: "Missing search query"
    });
  }

  const headers = {
    Authorization: "Bearer " + token,
    accept: "application/json"
  };

  try {
    const [searchResponse, movieGenresResponse, tvGenresResponse] =
      await Promise.all([
        fetch(
          "https://api.themoviedb.org/3/search/multi?query=" +
          encodeURIComponent(q) +
          "&include_adult=false&language=ru-RU&page=1",
          { headers }
        ),
        fetch(
          "https://api.themoviedb.org/3/genre/movie/list?language=ru-RU",
          { headers }
        ),
        fetch(
          "https://api.themoviedb.org/3/genre/tv/list?language=ru-RU",
          { headers }
        )
      ]);

    const data = await searchResponse.json();
    const movieGenres = await movieGenresResponse.json();
    const tvGenres = await tvGenresResponse.json();

    if (!searchResponse.ok) {
      return res.status(searchResponse.status).json(data);
    }

    const movieMap = Object.fromEntries(
      (movieGenres.genres || []).map(g => [g.id, g.name])
    );

    const tvMap = Object.fromEntries(
      (tvGenres.genres || []).map(g => [g.id, g.name])
    );

    data.results = (data.results || []).map(item => {
      const genreMap =
        item.media_type === "tv" ? tvMap : movieMap;

      return {
        ...item,
        poster_url: item.poster_path
          ? "https://image.tmdb.org/t/p/w500" + item.poster_path
          : null,
        genres: (item.genre_ids || [])
          .map(id => genreMap[id])
          .filter(Boolean),
        rating: item.vote_average || 0
      };
    });

    return res.status(200).json(data);

  } catch (e) {
    return res.status(500).json({
      error: "TMDB request failed"
    });
  }
};
