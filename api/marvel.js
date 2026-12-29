module.exports = async (req, res) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({error:'TMDB token is not configured'});
  try {
    const headers={Authorization:'Bearer '+token,accept:'application/json'};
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
    return res.status(502).json({error:'Не удалось загрузить общую киновселенную Marvel'});
  }
};
