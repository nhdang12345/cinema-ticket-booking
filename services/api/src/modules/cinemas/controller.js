export function createCinemaController(service) {
  const detail = (action, status = 200) => async (req, res) => {
    const data = await action(req);
    if (status === 204) return res.status(204).end();
    res.status(status).json({ data });
  };
  return {
    listCinemas: (admin) => async (req, res) => res.json(await service.listCinemas(req.input.query, admin)),
    getCinema: (admin) => detail((req) => service.getCinema(req.input.params.id, admin)),
    createCinema: detail((req) => service.createCinema(req.input.body), 201),
    updateCinema: detail((req) => service.updateCinema(req.input.params.id, req.input.body)),
    deleteCinema: detail((req) => service.deleteCinema(req.input.params.id), 204),
    listRooms: async (req, res) => res.json(await service.listRooms(req.input.query, req.auth)),
    getRoom: detail((req) => service.getRoom(req.input.params.id, req.auth)),
    createRoom: detail((req) => service.createRoom(req.input.body), 201),
    updateRoom: detail((req) => service.updateRoom(req.input.params.id, req.input.body)),
    deleteRoom: detail((req) => service.deleteRoom(req.input.params.id), 204),
    getSeatMap: detail((req) => service.getSeatMap(req.input.params.id)),
    replaceSeatMap: detail((req) => service.replaceSeatMap(req.input.params.id, req.input.body)),
  };
}
