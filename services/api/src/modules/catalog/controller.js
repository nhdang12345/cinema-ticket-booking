export function createCatalogController(service) {
  const detail = (action, status = 200) => async (req, res) => {
    const data = await action(req);
    if (status === 204) return res.status(204).end();
    res.status(status).json({ data });
  };
  return {
    listGenres: async (req, res) => res.json(await service.listGenres(req.input.query)),
    getGenre: detail((req) => service.getGenre(req.input.params.id)),
    createGenre: detail((req) => service.createGenre(req.input.body), 201),
    updateGenre: detail((req) => service.updateGenre(req.input.params.id, req.input.body)),
    deleteGenre: detail((req) => service.deleteGenre(req.input.params.id), 204),
    listMovies: (admin) => async (req, res) => res.json(await service.listMovies(req.input.query, admin)),
    getMovie: (admin) => detail((req) => service.getMovie(req.input.params.id, admin)),
    createMovie: detail((req) => service.createMovie(req.input.body), 201),
    updateMovie: detail((req) => service.updateMovie(req.input.params.id, req.input.body)),
    deleteMovie: detail((req) => service.deleteMovie(req.input.params.id), 204),
    listPriceRules: async (req, res) => res.json(await service.listPriceRules(req.input.query)),
    getPriceRule: detail((req) => service.getPriceRule(req.input.params.id)),
    createPriceRule: detail((req) => service.createPriceRule(req.input.body), 201),
    updatePriceRule: detail((req) => service.updatePriceRule(req.input.params.id, req.input.body)),
    deletePriceRule: detail((req) => service.deletePriceRule(req.input.params.id), 204),
    listCombos: (admin) => async (req, res) => res.json(await service.listCombos(req.input.query, admin)),
    getCombo: detail((req) => service.getCombo(req.input.params.id)),
    createCombo: detail((req) => service.createCombo(req.input.body), 201),
    updateCombo: detail((req) => service.updateCombo(req.input.params.id, req.input.body)),
    deleteCombo: detail((req) => service.deleteCombo(req.input.params.id), 204),
  };
}
