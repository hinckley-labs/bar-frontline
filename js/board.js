// Leaderboard. When the page can reach the artifact's shared database, everyone sees one top list and each
// player keeps a single entry: their best run. Otherwise (signed out, view-only, or opened outside claude.ai)
// it shows this device's own best runs. Callsigns are player-typed text: always shown with textContent.
// Each mission has its own board: Frontline keeps the original "scores" collection, the others get "scores-<mission>".
const Board = (() => {
  const LOCAL_KEY = 'frontlineScores';
  const MAX_CALLSIGN = 16;
  const MISSIONS = ['frontline', 'rift', 'kessel'];
  const collectionOf = (m) => (m === 'frontline' ? 'scores' : 'scores-' + m);
  const missionOf = (m) => (MISSIONS.includes(m) ? m : 'frontline');
  let db = null, uid = null, canWrite = null, status = 'local';
  const rows = { frontline: [], rift: [], kessel: [] }, answered = new Set();
  const listeners = new Set();

  const emit = () => { for (const fn of listeners) fn(); };
  function readLocal() {
    try { const v = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function writeLocal(list) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(0, 25))); } catch (e) { /* storage blocked */ }
  }
  const cleanCallsign = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, MAX_CALLSIGN) || 'Pilot';
  // Shared rows are written by other people: keep only well-formed fields.
  function tidy(id, d) {
    if (!d || typeof d.score !== 'number' || !isFinite(d.score)) return null;
    return {
      id, callsign: cleanCallsign(d.callsign), score: Math.max(0, Math.round(d.score)),
      difficulty: ['easy', 'medium', 'hard'].includes(d.difficulty) ? d.difficulty : 'medium',
      result: d.result === 'win' ? 'win' : 'loss', time: Number(d.time) || 0, kills: Number(d.kills) || 0, mission: missionOf(d.mission),
    };
  }

  async function connect() {
    if (!window.claude || typeof window.claude.use !== 'function') return;
    let user = null;
    try { [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]); } catch (e) { db = null; }
    if (!db) return;
    try { uid = user ? await user.id() : null; } catch (e) { uid = null; }
    try { canWrite = user ? await user.can('data.write') : null; } catch (e) { canWrite = null; }
    status = 'loading';
    emit();
    // If the store does not answer within 10 s, say so; a later answer still fills the board.
    const timer = setTimeout(() => { if (status === 'loading') { status = 'slow'; emit(); } }, 10000);
    for (const m of MISSIONS) {
      db.collection(collectionOf(m)).orderBy('score', 'desc').limit(50).onSnapshot((snap) => {
        rows[m] = snap.docs.map((d) => tidy(d.id, { ...d.data(), mission: m })).filter(Boolean);
        if (!snap.metadata.fromCache) { answered.add(m); if (answered.size === 1) clearTimeout(timer); status = 'shared'; }
        emit();
      }, () => { if (m === 'frontline') { clearTimeout(timer); status = rows.frontline.length ? 'shared' : 'error'; emit(); } });
    }
  }

  // Record a finished battle. Resolves how it went, so the end screen can say so.
  async function submit(entry) {
    const e = { ...entry, callsign: cleanCallsign(entry.callsign), mission: missionOf(entry.mission) };
    const local = readLocal();
    local.push({ ...e, at: Date.now() });
    local.sort((a, b) => b.score - a.score);
    writeLocal(local);
    emit();
    if (!db || !uid) return { shared: false, reason: 'offline' };
    if (canWrite === false) return { shared: false, reason: 'readonly' };
    let ref;
    try { ref = db.doc(collectionOf(e.mission) + '/' + uid); } catch (err) { return { shared: false, reason: 'error' }; }
    const prev = rows[e.mission].find((r) => r.id === uid);
    if (prev && prev.score >= e.score) {
      if (prev.callsign !== e.callsign) { try { await ref.update({ callsign: e.callsign }); } catch (err) { /* keep the old name */ } }
      return { shared: true, improved: false, best: prev.score };
    }
    const body = { callsign: e.callsign, score: e.score, difficulty: e.difficulty, result: e.result, time: Math.round(e.time), kills: e.kills, at: new Date().toISOString() };
    for (let attempt = 0; attempt < 2; attempt++) {
      try { await ref.set(body); return { shared: true, improved: true }; }
      catch (err) {
        if (err && err.code === 'invalid_argument') { canWrite = false; return { shared: false, reason: 'readonly' }; }
        if (err && err.code === 'quota_exceeded') return { shared: false, reason: 'full' };
        if (!(err && err.code === 'unavailable') || attempt) return { shared: false, reason: 'error' };
        await new Promise((r) => setTimeout(r, 600 + Math.random() * 600));
      }
    }
    return { shared: false, reason: 'error' };
  }

  return {
    connect,
    submit,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get status() { return status; },
    get shared() { return status === 'shared' || status === 'loading' || status === 'slow'; },
    get me() { return uid; },
    // Top entries for a mission, optionally for one difficulty. Shared when available, otherwise this device's.
    top(mission, difficulty, n = 10) {
      const m = missionOf(mission);
      const list = this.shared ? rows[m] : readLocal().map((r, i) => tidy('local' + i, r)).filter((r) => r && r.mission === m);
      return list.filter((r) => !difficulty || r.difficulty === difficulty).slice(0, n);
    },
    lastCallsign() { try { return localStorage.getItem('callsign') || ''; } catch (e) { return ''; } },
    rememberCallsign(s) { try { localStorage.setItem('callsign', cleanCallsign(s)); } catch (e) { /* storage blocked */ } },
    cleanCallsign,
  };
})();
