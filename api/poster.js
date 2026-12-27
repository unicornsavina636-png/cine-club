module.exports = async (req, res) => {
  const rawPath = req.query.path;
  const size = ['w342','w500','w780','w1280','original'].includes(req.query.size) ? req.query.size : 'w500';
  if (typeof rawPath !== 'string' || !/^\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(rawPath)) {
    return res.status(400).json({ error: 'Invalid poster path' });
  }
  try {
    const response = await fetch('https://image.tmdb.org/t/p/' + size + rawPath, {
      headers: { accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' }
    });
    if (!response.ok) return res.status(response.status).json({ error: 'Poster not found' });
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) return res.status(502).json({ error: 'Invalid image response' });
    const image = Buffer.from(await response.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(image);
  } catch (error) {
    console.error('Poster proxy error:', error);
    return res.status(502).json({ error: 'Could not load poster' });
  }
};
