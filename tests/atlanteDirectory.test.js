const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAtlanteDirectory } = require('../services/atlanteDirectory');
const { prepareHistory, projectHistory } = require('../services/historicoIdentity');

const bernard = { identification: '164313', name: 'BERNARD DENIS', last_name: 'BAEYENS GRIBMONT', full_name: 'BERNARD DENIS BAEYENS GRIBMONT', program: 'PROGRAMA INGENIERIA MECANICA' };

test('consulta por documento, verifica identidad y comparte cache entre solicitudes simultaneas', async () => {
  let calls = 0;
  const lookup = createAtlanteDirectory({ get: async (url, options) => {
    calls++;
    assert.equal(url, 'https://academia.unibague.edu.co/atlante/funcionarios.php');
    assert.deepEqual(options.params, { document: '164313', verify: 'S' });
    await new Promise((resolve) => setImmediate(resolve));
    return { data: [bernard] };
  } });
  const results = await Promise.all([lookup(['164313', '164313.0', 'CC']), lookup(['164313'])]);
  assert.equal(results[0].get('164313').full_name, bernard.full_name);
  assert.equal(results[1].size, 1);
  await lookup(['164313']);
  assert.equal(calls, 1);
});

test('limita la concurrencia global incluso entre lotes diferentes', async () => {
  let active = 0;
  let maximum = 0;
  const lookup = createAtlanteDirectory({ get: async () => {
    maximum = Math.max(maximum, ++active);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    return { data: [] };
  } });
  await Promise.all([lookup(['1', '2', '3', '4', '5']), lookup(['6', '7', '8', '9', '10'])]);
  assert.equal(maximum, 4);
});

test('no asigna otra identidad ni respuestas invalidas y reintenta fallas de red', async () => {
  let calls = 0;
  const lookup = createAtlanteDirectory({ get: async () => {
    calls++;
    if (calls === 1) throw new Error('timeout');
    if (calls === 2) return { data: '<html>Error</html>' };
    return { data: [bernard] };
  } });
  assert.equal((await lookup(['7'])).size, 0);
  assert.equal((await lookup(['7'])).size, 0);
  assert.equal((await lookup(['7'])).size, 0);
  assert.equal((await lookup(['164313'])).size, 1);
});

test('cache negativa expira y permite identificar posteriormente', async () => {
  let timestamp = 0;
  let calls = 0;
  const lookup = createAtlanteDirectory({ now: () => timestamp, get: async () => ({ data: ++calls === 1 ? [] : [bernard] }) });
  await lookup(['164313']);
  await lookup(['164313']);
  assert.equal(calls, 1);
  timestamp += 10 * 60 * 1000 + 1;
  assert.equal((await lookup(['164313'])).get('164313').full_name, bernard.full_name);
});

test('resuelve solo no identificados, conserva dependencia existente y alinea columnas del historico', async () => {
  const headers = ['Documento', 'Nombre identificado', 'Programa o dependencia', 'Dependencia', 'Año'];
  const rows = [['164313', 'NO IDENTIFICADO', 'NO IDENTIFICADO', 'DEPENDENCIA HISTORICA', '2014'], ['99', 'NOMBRE EXISTENTE', 'PROGRAMA', 'OTRA', '2015']];
  const original = JSON.parse(JSON.stringify(rows));
  const prepared = await prepareHistory('DOCENTE HISTÓRICO_SNIES_2014_2025', headers, rows, async (ids) => {
    assert.deepEqual(ids, ['164313']);
    return new Map([['164313', bernard]]);
  });
  assert.deepEqual(prepared.headers, ['Documento', 'Nombre identificado', 'Dependencia', 'Año']);
  assert.deepEqual(prepared.rows[0], ['164313', bernard.full_name, 'DEPENDENCIA HISTORICA', '2014']);
  assert.deepEqual(prepared.rows[1], ['99', 'NOMBRE EXISTENTE', 'OTRA', '2015']);
  assert.deepEqual(rows, original);
  assert.deepEqual(projectHistory('APOYOS', headers, rows).headers, headers);
});

test('omite tipo de documento y completa dependencia vacia sin cambiar filas sin respuesta', async () => {
  const headers = ['ID_TIPO_DOCUMENTO', 'NUM_DOCUMENTO', 'NOMBRE_IDENTIFICADO', 'PROGRAMA_DEPENDENCIA', 'Dependencia'];
  const rows = [['CC', '164313', '', '', ''], ['CC', '7', 'NO IDENTIFICADO', '', '']];
  const prepared = await prepareHistory('Docentes', headers, rows, async () => new Map([['164313', bernard]]));
  assert.deepEqual(prepared.rows[0], ['CC', '164313', bernard.full_name, bernard.program]);
  assert.deepEqual(prepared.rows[1], ['CC', '7', 'NO IDENTIFICADO', '']);
});
