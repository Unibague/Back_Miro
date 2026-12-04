const axios = require('axios');

const normalizeDocument = (value) => String(value ?? '').trim().replace(/\.0+$/, '');

// Cache compartida entre hojas/páginas; las fallas de red se pueden reintentar.
const createAtlanteDirectory = ({ get = axios.get, now = Date.now } = {}) => {
  const cache = new Map();
  const pending = new Map();
  const waiting = [];
  let active = 0;
  const acquire = async () => {
    if (active >= 4) await new Promise((resolve) => waiting.push(resolve));
    else active += 1;
  };
  const release = () => {
    if (waiting.length) waiting.shift()();
    else active -= 1;
  };
  const lookup = async (value) => {
    const id = normalizeDocument(value);
    if (!/^\d+$/.test(id)) return null;
    const cached = cache.get(id);
    if (cached && cached.expires > now()) return cached.person;
    if (pending.has(id)) return pending.get(id);
    const request = (async () => {
      await acquire();
      try {
        const response = await get('https://academia.unibague.edu.co/atlante/funcionarios.php', {
          params: { document: id, verify: 'S' }, timeout: 8000,
        });
        if (!Array.isArray(response.data)) return null;
        const person = response.data.find((item) => normalizeDocument(item.identification) === id
          && String(item.full_name || item.name || '').trim()) || null;
        if (cache.size >= 5000) cache.delete(cache.keys().next().value);
        cache.set(id, { person, expires: now() + (person ? 6 * 60 * 60 * 1000 : 10 * 60 * 1000) });
        return person;
      } catch {
        return null;
      } finally {
        release();
      }
    })();
    pending.set(id, request);
    try { return await request; } finally { pending.delete(id); }
  };
  return async (values) => {
    const ids = [...new Set(values.map(normalizeDocument).filter((id) => /^\d+$/.test(id)))];
    const found = new Map();
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, async () => {
      while (next < ids.length) {
        const id = ids[next++];
        const person = await lookup(id);
        if (person) found.set(id, person);
      }
    }));
    return found;
  };
};

module.exports = { createAtlanteDirectory, getFuncionariosByIds: createAtlanteDirectory(), normalizeDocument };
