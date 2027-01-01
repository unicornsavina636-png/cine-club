module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: 'TMDB_READ_TOKEN is not configured' });
  const type = ['movie', 'tv'].includes(req.query.type) ? req.query.type : 'movie';
  const sortOptions = { short_films: 'popularity.desc', popular: 'popularity.desc', rating: 'vote_average.desc', newest: (type === 'tv' ? 'first_air_date' : 'primary_release_date') + '.desc', alpha: (type === 'tv' ? 'name' : 'original_title') + '.asc', releases: (type === 'tv' ? 'first_air_date' : 'primary_release_date') + '.desc', ru_new: (type === 'tv' ? 'first_air_date' : 'primary_release_date') + '.desc' };
  const sort = Object.prototype.hasOwnProperty.call(sortOptions, req.query.sort) ? req.query.sort : 'popular';
  const page = Math.min(500, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const genre = req.query.genre ? String(req.query.genre) : '';
  const year = req.query.year ? String(req.query.year) : '';
  const country = req.query.country ? String(req.query.country).toUpperCase() : '';
  const minRating = req.query.min_rating ? String(req.query.min_rating) : '';
  if (year && !/^\d{4}$/.test(year)) return res.status(400).json({ error: 'Invalid year' });
  if (country && !/^[A-Z]{2}$/.test(country)) return res.status(400).json({ error: 'Invalid country' });
  if (minRating && !/^(?:[0-9](?:\.\d)?|10)$/.test(minRating)) return res.status(400).json({ error: 'Invalid rating' });
  const themeTerms = {
    christmas: 'christmas',
    'new-year': 'new year',
    winter: 'winter',
    halloween: 'halloween',
    witches: 'witch',
    ghosts: 'ghost',
    mystery: 'mystery',
    spring: 'spring',
    summer: 'summer',
    beach: 'beach',
    autumn: 'autumn',
    family: 'family',
    romance: 'romance',
    adventure: 'adventure',
    superhero: 'superhero',
    'serial-killer': 'serial killer', slasher: 'slasher', sharks: 'shark',
    zombies: 'zombie', ghosts: 'ghost', demons: 'demon', monsters: 'monster',
    'psychological-horror': 'psychological horror', witches: 'witch',
    'martial-arts': 'martial arts', espionage: 'espionage', heists: 'heist',
    revenge: 'revenge', 'survival-action': 'survival', 'military-action': 'war',
    mafia: 'mafia', detective: 'detective', police: 'police',
    space: 'space', aliens: 'alien', 'time-travel': 'time travel',
    'post-apocalyptic': 'post apocalyptic', dystopia: 'dystopia',
    'artificial-intelligence': 'artificial intelligence', magic: 'magic',
    dragons: 'dragon', mythology: 'mythology', 'dark-fantasy': 'dark fantasy',
    'teen-romance': 'teen romance', 'romantic-comedy': 'romantic comedy',
    'forbidden-love': 'forbidden love', 'tragic-romance': 'tragic love',
    'psychological-thriller': 'psychological thriller', conspiracy: 'conspiracy',
    kidnapping: 'kidnapping', 'adventure-travel': 'adventure', jungle: 'jungle',
    'treasure-hunt': 'treasure',
    'dark-comedy':'dark comedy','parody':'parody','sitcom':'sitcom','teen-comedy':'teen comedy','family-comedy':'family comedy',
    'family-drama':'family drama','coming-of-age':'coming of age','crime-drama':'crime drama','historical-drama':'historical drama',
    'war-drama':'war drama','psychological-drama':'psychological drama','anime':'anime','animated-adventure':'animated adventure',
    'family-animation':'family animation','animated-comedy':'animated comedy','animated-fantasy':'animated fantasy','adult-animation':'adult animation',
    'fairy-tales':'fairy tale','animals':'animals','family-adventure':'family adventure','school':'school',
    'murder-mystery':'murder mystery','private-detective':'private detective','legal-drama':'legal drama',
    'nature-documentary':'nature documentary','true-crime':'true crime','history-documentary':'history documentary',
    'music-documentary':'music documentary','science-documentary':'science documentary','ancient-history':'ancient history',
    'medieval':'medieval','biography':'biography','historical-figures':'historical figures','world-war-two':'world war ii',
    'modern-war':'modern war','resistance':'resistance','music-biography':'music biography','concert-film':'concert',
    'musical':'musical','dance':'dance','first-love':'first love','classic-western':'classic western',
    'revisionist-western':'revisionist western','spaghetti-western':'spaghetti western',
    'world-news':'world news','politics':'politics','culture-documentary':'culture documentary',
    'travel-show':'travel show','cooking-show':'cooking show','competition-show':'competition show',
    'dating-show':'dating show','love-triangle':'love triangle','interview-show':'interview show',
    'talk-comedy':'talk show comedy',
    'popular-stories':'popular', 'modern-stories':'modern', 'genre-classics':'classic', 'unusual-stories':'unusual',
    'found-footage': 'found footage',
    'car-chase': 'car chase',
    'crime-action': 'crime action',
    'sea-adventure': 'sea adventure',
    'archaeology': 'archaeology',
    'wilderness': 'wilderness survival',
    'situational-comedy': 'situation comedy',
    'satire': 'satire',
    'buddy-comedy': 'buddy comedy',
    'gangs': 'gangs',
    'prison': 'prison',
    'crime-boss': 'crime boss',
    'film-noir': 'film noir',
    'cartels': 'drug cartel',
    'travel-documentary': 'travel documentary',
    'social-documentary': 'social documentary',
    'relationship-drama': 'relationship drama',
    'social-drama': 'social drama',
    'sports-drama': 'sports drama',
    'royalty': 'royalty',
    'twentieth-century': '20th century',
    'historical-mystery': 'historical mystery',
    'classic-detective': 'classic detective',
    'missing-person': 'missing person',
    'whodunit': 'whodunit',
    'marriage-stories': 'marriage',
    'long-distance-love': 'long distance relationship',
    'cyberpunk': 'cyberpunk',
    'parallel-universe': 'parallel universe',
    'science-experiment': 'science experiment',
    'stalking': 'stalking',
    'supernatural-thriller': 'supernatural thriller',
    'domestic-thriller': 'domestic thriller',
    'political-thriller': 'political thriller',
    'military-aviation': 'military aviation',
    'naval-war': 'naval warfare',
    'outlaws': 'outlaws',
    'frontier': 'frontier',
    'heroic-fantasy': 'heroic fantasy',
    'urban-fantasy': 'urban fantasy',
    'rock-music': 'rock music',
    'pop-music': 'pop music',
    'backstage-music': 'backstage music',
    'business-news': 'business news',
    'makeover-show': 'makeover show',
    'docu-reality': 'docu reality',
    'wealthy-family': 'wealthy family',
    'celebrity-talk': 'celebrity interview',
    'current-affairs': 'current affairs',
    christmas:'christmas','new-year':'new year',winter:'winter',spring:'spring',summer:'summer',beach:'beach',autumn:'autumn',halloween:'halloween',romance:'romance',family:'family',mystery:'mystery'
  };
  const theme = req.query.theme ? String(req.query.theme) : '';
  if (genre && !/^\d{1,5}$/.test(genre)) return res.status(400).json({ error: 'Invalid genre id' });
  if (theme && !Object.prototype.hasOwnProperty.call(themeTerms, theme)) return res.status(400).json({ error: 'Invalid theme' });
  const headers = { Authorization: 'Bearer ' + token, accept: 'application/json' };
  const today = new Date();
  const date = value => value.toISOString().slice(0, 10);
  const from = new Date(today); from.setDate(from.getDate() - 150);
  const until = new Date(today); until.setDate(until.getDate() + 60);
  const params = new URLSearchParams({
    language: 'ru-RU', include_adult: 'false', include_video: 'false',
    page: String(page), sort_by: sortOptions[sort], 'vote_count.gte': ['releases','ru_new'].includes(sort) ? '0' : '8'
  });
  if (genre) params.set('with_genres', genre);
  if (year) params.set(type === 'tv' ? 'first_air_date_year' : 'primary_release_year', year);
  if (country) params.set('with_origin_country', country);
  if (minRating) params.set('vote_average.gte', minRating);
  if (sort === 'ru_new') {
    params.set('with_origin_country', 'RU');
    const dateField = type === 'tv' ? 'first_air_date' : 'primary_release_date';
    const recentFrom = new Date(today); recentFrom.setFullYear(recentFrom.getFullYear() - 2);
    params.set(dateField + '.gte', date(recentFrom));
    params.set(dateField + '.lte', date(today));
  }
  if (sort === 'releases') {
    const dateField = type === 'tv' ? 'first_air_date' : 'primary_release_date';
    params.set(dateField + '.gte', date(from));
    params.set(dateField + '.lte', date(until));
  }
  try {
    if (sort === 'short_films' && type === 'movie') {
      const year = new Date().getUTCFullYear();
      const shortPages = await Promise.all([1, 2, 3].map(async shortPage => {
        const shortParams = new URLSearchParams({
          language: 'ru-RU', sort_by: 'popularity.desc', include_adult: 'false',
          with_original_language: 'ru', with_origin_country: 'RU',
          'with_runtime.gte': '3', 'with_runtime.lte': '40',
          'primary_release_date.gte': String(year - 5) + '-01-01',
          'primary_release_date.lte': String(year) + '-12-31',
          'vote_count.gte': '1', page: String(shortPage)
        });
        const shortResponse = await fetch('https://api.themoviedb.org/3/discover/movie?' + shortParams.toString(), { headers });
        if (!shortResponse.ok) throw new Error('TMDB short film discovery failed');
        return shortResponse.json();
      }));
      const uniqueShorts = new Map();
      shortPages.flatMap(result => result.results || []).forEach(item => {
        if (item.id && !uniqueShorts.has(item.id)) uniqueShorts.set(item.id, {
          ...item, media_type: 'movie', rating: item.vote_average || 0,
          poster_url: item.poster_path ? '/api/poster?path=' + encodeURIComponent(item.poster_path) : null
        });
      });
      const results = [...uniqueShorts.values()].sort((a, b) => Number(b.popularity || 0) - Number(a.popularity || 0));
      return res.status(200).json({ results, total_results: results.length, category: 'Russian short films', runtime_max: 40 });
    }
    if (theme) {
      const keywordResponse = await fetch('https://api.themoviedb.org/3/search/keyword?query=' + encodeURIComponent(themeTerms[theme]) + '&page=1', { headers });
      const keywordData = await keywordResponse.json();
      if (!keywordResponse.ok) return res.status(keywordResponse.status).json(keywordData);
      const keywordIds = (keywordData.results || []).slice(0, 3).map(item => item.id);
      if (!keywordIds.length) return res.status(200).json({ results: [] });
      params.set('with_keywords', keywordIds.join('|'));
    }
    const response = await fetch('https://api.themoviedb.org/3/discover/' + type + '?' + params.toString(), { headers });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    const genreResponse = await fetch('https://api.themoviedb.org/3/genre/' + type + '/list?language=ru-RU', { headers });
    const genreData = await genreResponse.json();
    const genreMap = Object.fromEntries((genreData.genres || []).map(item => [item.id, item.name]));
    const rawResults = data.results || [];
    // TMDB occasionally falls back to the original-language title even when a Russian translation exists.
    // Fetch Russian translations only for those entries; keep the catalogue responsive if one lookup fails.
    const localizedResults = await Promise.all(rawResults.map(async item => {
      const original = type === 'tv' ? item.original_name : item.original_title;
      const displayed = type === 'tv' ? item.name : item.title;
      if (!item.id || item.original_language === 'ru' || !original || displayed !== original) return item;
      try {
        const translationResponse = await fetch('https://api.themoviedb.org/3/' + type + '/' + item.id + '/translations', { headers });
        if (!translationResponse.ok) return item;
        const translationData = await translationResponse.json();
        const russian = (translationData.translations || []).find(entry => entry.iso_639_1 === 'ru' && entry.data);
        const translatedTitle = type === 'tv' ? russian?.data?.name : russian?.data?.title;
        return translatedTitle ? { ...item, localized_title: translatedTitle } : item;
      } catch (_) { return item; }
    }));
    data.results = localizedResults.map(item => ({
      ...item, media_type: type,
      poster_url: item.poster_path ? '/api/poster?path=' + encodeURIComponent(item.poster_path) : null,
      genres: (item.genre_ids || []).map(id => genreMap[id]).filter(Boolean),
      rating: item.vote_average || 0
    }));
    return res.status(200).json(data);
  } catch (error) {
    return res.status(500).json({ error: 'TMDB discovery request failed' });
  }
};
