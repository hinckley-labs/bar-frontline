// Leaderboard. When the page can reach the artifact's shared database, everyone sees one top list and each
// player keeps a single entry: their best run. Otherwise (signed out, view-only, or opened outside claude.ai)
// it shows this device's own best runs. Callsigns are player-typed text: always shown with textContent.
const Board = (() => {
  const LOCAL_KEY = 'frontlineScores';
  const MAX_CALLSIGN = 16;
  let db = null, uid = null, canWrite = null, rows = [], status = 'local';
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
      result: d.result === 'win' ? 'win' : 'loss', time: Number(d.time) || 0, kills: Number(d.kills) || 0,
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
    db.collection('scores').orderBy('score', 'desc').limit(50).onSnapshot((snap) => {
      rows = snap.docs.map((d) => tidy(d.id, d.data())).filter(Boolean);
      if (!snap.metadata.fromCache) { clearTimeout(timer); status = 'shared'; }
      emit();
    }, () => { clearTimeout(timer); status = rows.length ? 'shared' : 'error'; emit(); });
  }

  // Record a finished battle. Resolves how it went, so the end screen can say so.
  async function submit(entry) {
    const e = { ...entry, callsign: cleanCallsign(entry.callsign) };
    const local = readLocal();
    local.push({ ...e, at: Date.now() });
    local.sort((a, b) => b.score - a.score);
    writeLocal(local);
    emit();
    if (!db || !uid) return { shared: false, reason: 'offline' };
    if (canWrite === false) return { shared: false, reason: 'readonly' };
    let ref;
    try { ref = db.doc('scores/' + uid); } catch (err) { return { shared: false, reason: 'error' }; }
    const prev = rows.find((r) => r.id === uid);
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
    // Top entries, optionally for one difficulty. Shared when available, otherwise this device's.
    top(difficulty, n = 10) {
      const list = this.shared ? rows : readLocal().map((r, i) => ({ id: 'local' + i, ...tidy('local' + i, r) })).filter((r) => r.score >= 0);
      return list.filter((r) => !difficulty || r.difficulty === difficulty).slice(0, n);
    },
    lastCallsign() { try { return localStorage.getItem('callsign') || ''; } catch (e) { return ''; } },
    rememberCallsign(s) { try { localStorage.setItem('callsign', cleanCallsign(s)); } catch (e) { /* storage blocked */ } },
    cleanCallsign,
  };
})();
