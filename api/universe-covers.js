module.exports = async (req, res) => {
 const token=process.env.TMDB_READ_TOKEN;
 if(!token)return res.status(503).json({error:'TMDB_READ_TOKEN is not configured'});
 const titles={marvel:'Iron Man',dc:'Man of Steel','harry-potter':"Harry Potter and the Philosopher's Stone",'star-wars':'Star Wars','middle-earth':'The Lord of the Rings: The Fellowship of the Ring','fast-furious':'The Fast and the Furious','mission-impossible':'Mission: Impossible',pirates:'Pirates of the Caribbean: The Curse of the Black Pearl',jurassic:'Jurassic Park',avatar:'Avatar',matrix:'The Matrix',dune:'Dune','hunger-games':'The Hunger Games',twilight:'Twilight',transformers:'Transformers','planet-apes':'Rise of the Planet of the Apes',terminator:'The Terminator','toy-story':'Toy Story',rocky:'Rocky',conjuring:'The Conjuring','john-wick':'John Wick'};
 const headers={Authorization:'Bearer '+token,accept:'application/json'};
 const entries=await Promise.all(Object.entries(titles).map(async([key,query])=>{
  try{
   const response=await fetch('https://api.themoviedb.org/3/search/movie?query='+encodeURIComponent(query)+'&include_adult=false&language=en-US&page=1',{headers});
   if(!response.ok)return[key,null];
   const data=await response.json();const item=(data.results||[]).find(movie=>movie.backdrop_path||movie.poster_path);
   return[key,item?(item.backdrop_path||item.poster_path):null];
  }catch(_){return[key,null];}
 }));
 res.setHeader('Cache-Control','s-maxage=86400, stale-while-revalidate=604800');
 return res.status(200).json({covers:Object.fromEntries(entries.filter(([,path])=>path))});
};
