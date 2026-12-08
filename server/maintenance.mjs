// Maintenance mode: an admin switch that closes the game for players.
// Stored as one JSON row in `settings`; no row means the game is open. The
// migration script (#47) switches it on through setMaintenance().

const KEY = "maintenance";

export function getMaintenance(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(KEY);
  if (!row) return { on: false, reopensAt: null, note: null };
  const v = JSON.parse(row.value);
  return { on: true, reopensAt: v.reopensAt ?? null, note: v.note ?? null };
}

// autoReopen: the window lifts itself once reopensAt has passed (see
// liftMaintenanceIfDue). Without it, reopensAt is only a displayed estimate and
// the admin reopens by hand.
export function setMaintenance(db, { on, reopensAt = null, note = null, autoReopen = false, nowMs = Date.now() }) {
  if (!on) {
    endMaintenance(db, nowMs);
  } else {
    // `since` is when it was first switched on; editing the note keeps it.
    const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(KEY);
    const since = (row && JSON.parse(row.value).since) || new Date(nowMs).toISOString();
    const value = autoReopen ? { reopensAt, note, autoReopen: true, since } : { reopensAt, note, since };
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(KEY, JSON.stringify(value));
  }
  return getMaintenance(db);
}

/** Switch maintenance off if it was set with autoReopen and reopensAt has passed. */
export function liftMaintenanceIfDue(db, nowMs) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(KEY);
  if (!row) return false;
  const v = JSON.parse(row.value);
  if (!v.autoReopen) return false;
  const at = Date.parse(v.reopensAt);
  if (Number.isNaN(at) || nowMs < at) return false;
  endMaintenance(db, nowMs, at); // the window really ended at reopensAt, even if only noticed now
  return true;
}

/**
 * Switches maintenance off and pushes every running deadline back by the time
 * it was on, so nobody loses a Duell, challenge or Trade to it. Deadlines are
 * derived from timestamps: a Duell's current round start, a pending
 * challenge's creation and a pending Trade's creation.
 */
function endMaintenance(db, nowMs, endedAtMs = nowMs) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(KEY);
  db.transaction(() => {
    db.prepare("DELETE FROM settings WHERE key = ?").run(KEY);
    const since = row ? Date.parse(JSON.parse(row.value).since) : NaN;
    if (Number.isNaN(since) || endedAtMs <= since) return;
    const shift = (iso) => new Date(Date.parse(iso) + (endedAtMs - since)).toISOString();
    for (const r of db.prepare("SELECT id, created_at FROM duells WHERE status = 'pending'").all()) {
      db.prepare("UPDATE duells SET created_at = ? WHERE id = ?").run(shift(r.created_at), r.id);
    }
    for (const r of db.prepare(
      `SELECT r.duell_id, r.round_no, r.started_at FROM duell_rounds r JOIN duells d ON d.id = r.duell_id
       WHERE d.status = 'active' AND r.round_no = (SELECT MAX(round_no) FROM duell_rounds WHERE duell_id = r.duell_id)`,
    ).all()) {
      db.prepare("UPDATE duell_rounds SET started_at = ? WHERE duell_id = ? AND round_no = ?").run(shift(r.started_at), r.duell_id, r.round_no);
    }
    for (const r of db.prepare("SELECT id, created_at FROM trades WHERE status = 'pending'").all()) {
      db.prepare("UPDATE trades SET created_at = ? WHERE id = ?").run(shift(r.created_at), r.id);
    }
  })();
}
