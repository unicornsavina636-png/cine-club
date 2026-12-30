module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: 'TMDB_READ_TOKEN is not configured' });
  const key = String(req.query.universe || '');
  const lists = {
    dc: ['Man of Steel','Batman v Superman: Dawn of Justice','Suicide Squad','Wonder Woman','Justice League','Aquaman','Shazam!','Birds of Prey','The Suicide Squad','Black Adam','The Flash','Blue Beetle','Aquaman and the Lost Kingdom','Joker','The Batman'],
    'harry-potter': ['Harry Potter and the Philosopher\'s Stone','Harry Potter and the Chamber of Secrets','Harry Potter and the Prisoner of Azkaban','Harry Potter and the Goblet of Fire','Harry Potter and the Order of the Phoenix','Harry Potter and the Half-Blood Prince','Harry Potter and the Deathly Hallows: Part 1','Harry Potter and the Deathly Hallows: Part 2','Fantastic Beasts and Where to Find Them','Fantastic Beasts: The Crimes of Grindelwald','Fantastic Beasts: The Secrets of Dumbledore'],
    'star-wars': ['Star Wars','The Empire Strikes Back','Return of the Jedi','The Phantom Menace','Attack of the Clones','Revenge of the Sith','The Force Awakens','The Last Jedi','The Rise of Skywalker','Rogue One: A Star Wars Story','Solo: A Star Wars Story'],
    'middle-earth': ['The Lord of the Rings: The Fellowship of the Ring','The Lord of the Rings: The Two Towers','The Lord of the Rings: The Return of the King','The Hobbit: An Unexpected Journey','The Hobbit: The Desolation of Smaug','The Hobbit: The Battle of the Five Armies'],
    'fast-furious': ['The Fast and the Furious','2 Fast 2 Furious','The Fast and the Furious: Tokyo Drift','Fast & Furious','Fast Five','Fast & Furious 6','Furious 7','The Fate of the Furious','Fast & Furious Presents: Hobbs & Shaw','F9','Fast X'],
    "mission-impossible": ["Mission: Impossible","Mission: Impossible 2","Mission: Impossible III","Mission: Impossible - Ghost Protocol","Mission: Impossible - Rogue Nation","Mission: Impossible - Fallout","Mission: Impossible - Dead Reckoning Part One","Mission: Impossible - The Final Reckoning"],
    "pirates": ["Pirates of the Caribbean: The Curse of the Black Pearl","Pirates of the Caribbean: Dead Man's Chest","Pirates of the Caribbean: At World's End","Pirates of the Caribbean: On Stranger Tides","Pirates of the Caribbean: Dead Men Tell No Tales"],
    "jurassic": ["Jurassic Park","The Lost World: Jurassic Park","Jurassic Park III","Jurassic World","Jurassic World: Fallen Kingdom","Jurassic World Dominion","Jurassic World Rebirth"],
    "avatar": ["Avatar","Avatar: The Way of Water","Avatar: Fire and Ash"],
    "matrix": ["The Matrix","The Matrix Reloaded","The Matrix Revolutions","The Matrix Resurrections"],
    "dune": ["Dune","Dune: Part Two"],
    "hunger-games": ["The Hunger Games","The Hunger Games: Catching Fire","The Hunger Games: Mockingjay - Part 1","The Hunger Games: Mockingjay - Part 2","The Hunger Games: The Ballad of Songbirds & Snakes"],
    "twilight": ["Twilight","The Twilight Saga: New Moon","The Twilight Saga: Eclipse","The Twilight Saga: Breaking Dawn - Part 1","The Twilight Saga: Breaking Dawn - Part 2"],
    "transformers": ["Transformers","Transformers: Revenge of the Fallen","Transformers: Dark of the Moon","Transformers: Age of Extinction","Transformers: The Last Knight","Bumblebee","Transformers: Rise of the Beasts","Transformers One"],
    "planet-apes": ["Planet of the Apes","Beneath the Planet of the Apes","Escape from the Planet of the Apes","Conquest of the Planet of the Apes","Battle for the Planet of the Apes","Rise of the Planet of the Apes","Dawn of the Planet of the Apes","War for the Planet of the Apes","Kingdom of the Planet of the Apes"],
    "terminator": ["The Terminator","Terminator 2: Judgment Day","Terminator 3: Rise of the Machines","Terminator Salvation","Terminator Genisys","Terminator: Dark Fate"],
    "toy-story": ["Toy Story","Toy Story 2","Toy Story 3","Toy Story 4","Lightyear"],
    "rocky": ["Rocky","Rocky II","Rocky III","Rocky IV","Rocky V","Rocky Balboa","Creed","Creed II","Creed III"],
    "conjuring": ["The Conjuring","Annabelle","The Conjuring 2","Annabelle: Creation","The Nun","The Curse of La Llorona","Annabelle Comes Home","The Conjuring: The Devil Made Me Do It","The Nun II","The Conjuring: Last Rites"],
    "john-wick": ["John Wick","John Wick: Chapter 2","John Wick: Chapter 3 - Parabellum","John Wick: Chapter 4","Ballerina"]
  };
  if (!lists[key]) return res.status(400).json({ error: 'Unknown universe' });
  try {
    const headers = { Authorization: 'Bearer ' + token, accept: 'application/json' };
    const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const titles = lists[key];
    const found = [];
    for (let start = 0; start < titles.length; start += 4) {
      const batch = titles.slice(start, start + 4);
      const results = await Promise.all(batch.map(async title => {
        const response = await fetch('https://api.themoviedb.org/3/search/movie?query=' + encodeURIComponent(title) + '&include_adult=false&language=ru-RU&page=1', { headers });
        if (!response.ok) throw new Error('TMDB universe lookup failed');
        const data = await response.json();
        return (data.results || []).find(item => normalize(item.original_title) === normalize(title))
          || (data.results || []).find(item => normalize(item.title) === normalize(title)) || null;
      }));
      results.forEach((item, index) => { if (item) found.push({ ...item, media_type: 'movie', story_order: start + index + 1 }); });
    }
    return res.status(200).json({ universe: key, results: found, total_results: found.length, missing: titles.filter((title, index) => !found.some(item => item.story_order === index + 1)) });
  } catch (error) {
    return res.status(502).json({ error: 'Не удалось загрузить киновселенную' });
  }
};
