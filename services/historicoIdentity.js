const { getFuncionariosByIds, normalizeDocument } = require('./atlanteDirectory');

const key = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const missing = (value) => ['', 'noidentificado', 'sinidentificar'].includes(key(value));
const isDocenteHistory = (fileName) => /docente|profesor/.test(key(fileName));
const visibleIndexes = (fileName, headers) => headers.map((_, i) => i).filter((i) =>
  !isDocenteHistory(fileName) || !['programaodependencia', 'programadependencia'].includes(key(headers[i])));
const projectHistory = (fileName, headers, rows) => {
  const indexes = visibleIndexes(fileName, headers);
  return { headers: indexes.map((i) => headers[i]), rows: rows.map((row) => indexes.map((i) => row[i] ?? '')) };
};

// Se aplica también al leer archivos anteriores; no modifica las filas originales.
const prepareHistory = async (fileName, headers, rows, lookup = getFuncionariosByIds) => {
  const nameIndex = headers.findIndex((h) => key(h) === 'nombreidentificado');
  const documentIndex = headers.findIndex((h) => {
    const normalized = key(h);
    return !normalized.includes('tipo') && (/documento|identificacion|cedula/.test(normalized));
  });
  const dependencyIndex = headers.findIndex((h) => key(h) === 'dependencia');
  let output = rows;
  if (nameIndex >= 0 && documentIndex >= 0) {
    const people = await lookup(rows.filter((row) => missing(row[nameIndex])).map((row) => row[documentIndex]));
    output = rows.map((row) => {
      if (!missing(row[nameIndex])) return row;
      const person = people.get(normalizeDocument(row[documentIndex]));
      if (!person) return row;
      const copy = [...row];
      copy[nameIndex] = person.full_name || [person.name, person.last_name].filter(Boolean).join(' ');
      if (dependencyIndex >= 0 && missing(copy[dependencyIndex])) copy[dependencyIndex] = person.program || person.faculty || '';
      return copy;
    });
  }
  return projectHistory(fileName, headers, output);
};

module.exports = { isDocenteHistory, projectHistory, prepareHistory };
