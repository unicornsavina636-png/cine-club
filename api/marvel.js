module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({error:'TMDB token is not configured'});
  const storyTitles = [
    'Captain America: The First Avenger',
    'Captain Marvel',
    'Iron Man',
    'Iron Man 2',
    'The Incredible Hulk',
    'Thor',
    'The Avengers',
    'Thor: The Dark World',
    'Iron Man 3',
    'Captain America: The Winter Soldier',
    'Guardians of the Galaxy',
    'Guardians of the Galaxy Vol. 2',
    'Avengers: Age of Ultron',
    'Ant-Man',
    'Captain America: Civil War',
    'Black Widow',
    'Black Panther',
    'Spider-Man: Homecoming',
    'Doctor Strange',
    'Thor: Ragnarok',
    'Ant-Man and the Wasp',
    'Avengers: Infinity War',
    'Avengers: Endgame',
    'Shang-Chi and the Legend of the Ten Rings',
    'Spider-Man: Far From Home',
    'Eternals',
    'Spider-Man: No Way Home',
    'Doctor Strange in the Multiverse of Madness',
    'Black Panther: Wakanda Forever',
    'Thor: Love and Thunder',
    'Ant-Man and the Wasp: Quantumania',
    'Guardians of the Galaxy Vol. 3',
    'The Marvels',
    'Deadpool & Wolverine',
    'Captain America: Brave New World',
    'Thunderbolts*',
    'The Fantastic Four: First Steps'
  ];
  try {
    const headers={Authorization:'Bearer '+token,accept:'application/json'};
    if (req.query && req.query.order === 'story') {
      const results=[];
      for(let start=0;start<storyTitles.length;start+=5){
        const batch=storyTitles.slice(start,start+5);
        const found=await Promise.all(batch.map(async title=>{
          const url='https://api.themoviedb.org/3/search/movie?query='+encodeURIComponent(title)+'&include_adult=false&language=ru-RU&page=1';
          const response=await fetch(url,{headers});
          if(!response.ok)throw new Error('TMDB chronology lookup failed');
          const data=await response.json();
          const normalized=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
          const exact=(data.results||[]).find(item=>normalized(item.original_title)===normalized(title))
            ||(data.results||[]).find(item=>normalized(item.title)===normalized(title));
          return exact||null;
        }));
        found.forEach((item,index)=>{if(item)results.push({...item,media_type:'movie',story_order:start+index+1});});
      }
      return res.status(200).json({results,total_results:results.length,universe:'Marvel Cinematic Universe',order:'story',missing:storyTitles.filter((title,index)=>!results.some(item=>item.story_order===index+1))});
    }
    const base='https://api.themoviedb.org/3/discover/';
    const params='?with_companies=420&language=ru-RU&sort_by=primary_release_date.asc&include_adult=false&vote_count.gte=5&page=';
    const pages=await Promise.all([1,2,3,4,5].map(async page=>{
      const response=await fetch(base+'movie'+params+page,{headers});
      if(!response.ok)throw new Error('TMDB Marvel movies request failed');
      return response.json();
    }));
    const unique=new Map();
    pages.flatMap(page=>page.results||[]).forEach(item=>{if(item.id&&!unique.has(item.id))unique.set(item.id,{...item,media_type:'movie'});});
    const results=[...unique.values()].sort((a,b)=>String(a.release_date||'9999').localeCompare(String(b.release_date||'9999')));
    return res.status(200).json({results,total_results:results.length,universe:'Marvel Studios'});
  } catch(error) {
    return res.status(502).json({error:'Не удалось загрузить киновселенную Marvel'});
  }
};
