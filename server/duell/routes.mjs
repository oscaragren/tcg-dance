// HTTP surface of the Duell. Thin: parse, call the service, map DuellError.
import { DuellError } from "./duell.mjs";

/** @param {import("express").Express} app @param {{ authed: import("express").RequestHandler[], duells: ReturnType<typeof import("./duell.mjs").createDuells>, duelligan: ReturnType<typeof import("./duelligan.mjs").createDuelligan> }} deps */
export function registerDuellRoutes(app, { authed, duells, duelligan }) {
  const route = (handler) => (request, response) => {
    try {
      const result = handler(request);
      if (result === undefined) response.status(204).end();
      else response.status(result.status ?? 200).json(result.body);
    } catch (err) {
      if (!(err instanceof DuellError)) throw err;
      response.status(err.status).json({ message: err.message });
    }
  };
  const ok = (body = {}) => ({ body });

  app.get("/api/duell", authed, route((req) => ok(duells.overview(req.auth.userId))));

  // Cheap poll for the Duell tab badge.
  app.get("/api/duell/badge", authed, route((req) => ok({ count: duells.badge(req.auth.userId) })));

  app.post("/api/duell/challenges", authed, route((req) =>
    ({ status: 201, body: duells.challenge(req.auth.userId, {
      opponentUserId: req.body?.opponentUserId, insats: req.body?.insats,
    }) })));

  app.post("/api/duell/botduell", authed, route((req) => ({ status: 201, body: duells.startBotduell(req.auth.userId) })));

  for (const verb of ["accept", "decline", "cancel"]) {
    app.post(`/api/duell/challenges/:id/${verb}`, authed, route((req) => {
      duells[verb](req.auth.userId, req.params.id);
      return ok({ duell: duells.view(req.auth.userId, req.params.id) });
    }));
  }

  app.get("/api/duell/duelligan", authed, route((req) => ok(duelligan.standings(req.auth.userId))));

  app.get("/api/duell/:id", authed, route((req) => ok(duells.view(req.auth.userId, req.params.id))));

  app.post("/api/duell/:id/play", authed, route((req) => {
    duells.play(req.auth.userId, req.params.id, req.body?.spelkort);
    return ok(duells.view(req.auth.userId, req.params.id));
  }));
}
