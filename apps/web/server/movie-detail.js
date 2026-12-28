const detailPath = /^\/movies\/([^/]+)\/?$/i;
const requestBase = 'http://localhost';

export function createMovieDetailHandler({ loadRenderer, loadTemplate, apiOrigin }) {
  return async (req, res, next) => {
    if (!URL.canParse(req.url, requestBase)) {
      return next();
    }
    const requestUrl = new URL(req.url, requestBase);
    const match = detailPath.exec(requestUrl.pathname);
    if (!match || !['GET', 'HEAD'].includes(req.method)) {
      return next();
    }
    try {
      const template = await loadTemplate(req.url);
      let result = { status: 200, html: template };
      if (requestUrl.searchParams.get('render') !== 'csr') {
        const id = decodeMovieId(match[1]);
        const { renderMovieRequest } = await loadRenderer();
        result = await renderMovieRequest({ requestUrl, id, template, apiOrigin });
        if (result.status === 503) {
          res.setHeader('Retry-After', '5');
        }
      }
      res.statusCode = result.status;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(req.method === 'HEAD' ? undefined : result.html);
    } catch (error) {
      next(error);
    }
  };
}

function decodeMovieId(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
