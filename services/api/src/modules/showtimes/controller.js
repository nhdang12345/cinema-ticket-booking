export function createShowtimeController(service) {
  const detail = (action, status = 200) => async (req, res) => {
    const data = await action(req);
    if (status === 204) return res.status(204).end();
    res.status(status).json({ data });
  };
  return {
    listPublicShowtimes: async (req, res) => res.json(await service.listPublicShowtimes(req.input.query)),
    listShowtimes: async (req, res) => res.json(await service.listShowtimes(req.input.query, req.auth)),
    getShowtime: (admin) => detail((req) => service.getShowtime(req.input.params.id, admin ? req.auth : undefined)),
    getSeatMap: detail((req) => service.getSeatMap(req.input.params.id)),
    createShowtime: detail((req) => service.createShowtime(req.input.body, req.auth), 201),
    updateShowtime: detail((req) => service.updateShowtime(req.input.params.id, req.input.body, req.auth)),
    deleteShowtime: detail((req) => service.deleteShowtime(req.input.params.id, req.auth), 204),
    changeStatus: detail((req) => service.changeStatus(req.input.params.id, req.input.body.status, req.auth)),
  };
}
