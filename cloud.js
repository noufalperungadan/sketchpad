/* Optional backup of diagrams to the viewer's own Claude account, used only when this page is opened
   as a Claude artifact (where browser storage can come back empty). Anywhere else, `window.claude`
   does not exist and this does nothing: diagrams stay in the browser. */
const Cloud = (() => {
  const LIMIT = 900000; // bytes of JSON one diagram may take
  const pending = new Map(); // id -> latest doc waiting to be sent
  let timer = 0, sending = false, link = null, active = false, onState = () => {};
  const ready = (async () => {
    try {
      if (!window.claude?.use) return null;
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db || !user?.id) return null;
      link = { db, base: 'data/users/' + await user.id() + '/' };
      active = true; onState(true);
      return link;
    } catch { return null; }
  })();
  const at = id => link.db.doc(link.base + id);

  async function send() {
    if (sending || !link || !pending.size) return;
    sending = true;
    for (const [id, doc] of [...pending]) {
      pending.delete(id);
      const body = JSON.stringify(doc.elements);
      if (body.length > LIMIT) { Cloud.tooBig = true; continue; }
      try { await at(id).set({ id, name: doc.name, t: doc.t || Date.now(), elements: body }); }
      catch { if (!pending.has(id)) pending.set(id, doc); } // try again later
    }
    sending = false;
    if (pending.size) timer = setTimeout(send, 5000);
  }
  return {
    ready, tooBig: false,
    get active() { return active; },
    set onState(fn) { onState = fn; if (active) fn(true); },
    push(doc) {
      pending.set(doc.id, { id: doc.id, name: doc.name, t: doc.t, elements: doc.elements });
      clearTimeout(timer); timer = setTimeout(send, 1500);
    },
    flush() { clearTimeout(timer); return send(); },
    async remove(id) {
      pending.delete(id);
      if (await ready) try { await at(id).delete(); } catch {}
    },
    /* Every diagram stored in the account, as { id, name, t, elements }. */
    async pull() {
      if (!await ready) return [];
      try {
        const snap = await link.db.collection(link.base.slice(0, -1)).get();
        return snap.docs.flatMap(s => {
          const d = s.data();
          try { return [{ id: d.id || s.id, name: String(d.name || 'Untitled'), t: +d.t || 0, elements: JSON.parse(d.elements) }]; }
          catch { return []; }
        });
      } catch { return []; }
    },
  };
})();
