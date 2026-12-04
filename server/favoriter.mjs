// Favoriter: private, one-way player bookmarks. Only the owner ever reads them.

class FavoriterError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createFavoriter({ db, clock }) {
  const now = () => new Date(clock.now()).toISOString();
  return {
    has: (userId, targetId) =>
      !!db.prepare("SELECT 1 FROM favoriter WHERE user_id = ? AND favorite_user_id = ?").get(userId, targetId),
    list: (userId) =>
      db.prepare(`SELECT u.id, u.username FROM favoriter f JOIN users u ON u.id = f.favorite_user_id
        WHERE f.user_id = ? ORDER BY u.username`).all(userId),
    add(userId, targetId) {
      if (userId === targetId) throw new FavoriterError(400, "Du kan inte favoritmarkera dig själv.");
      if (!db.prepare("SELECT 1 FROM users WHERE id = ?").get(targetId)) throw new FavoriterError(404, "Spelaren hittades inte.");
      db.prepare("INSERT OR IGNORE INTO favoriter (user_id, favorite_user_id, created_at) VALUES (?, ?, ?)")
        .run(userId, targetId, now());
    },
    remove: (userId, targetId) =>
      void db.prepare("DELETE FROM favoriter WHERE user_id = ? AND favorite_user_id = ?").run(userId, targetId),
  };
}

export function registerFavoriterRoutes(app, { authed, favoriter }) {
  const route = (handler) => (request, response) => {
    try {
      response.json(handler(request));
    } catch (err) {
      if (!(err instanceof FavoriterError)) throw err;
      response.status(err.status).json({ message: err.message });
    }
  };
  app.get("/api/favoriter", authed, route((req) => ({ favoriter: favoriter.list(req.auth.userId) })));
  app.put("/api/favoriter/:userId", authed, route((req) => {
    favoriter.add(req.auth.userId, req.params.userId);
    return { userId: req.params.userId, isFavorit: true };
  }));
  app.delete("/api/favoriter/:userId", authed, route((req) => {
    favoriter.remove(req.auth.userId, req.params.userId);
    return { userId: req.params.userId, isFavorit: false };
  }));
}
