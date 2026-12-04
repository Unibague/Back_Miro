const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function setup({ role = 'Administrador', permissions = {}, hasProfile = true, assigned = false, active = true } = {}) {
  let assignmentsChecked = 0;
  const module = { exports: {} };
  const filename = path.resolve(__dirname, '../middleware/pdiPermissions.js');
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, console,
    require(name) {
      if (name === '../models/users') return { findOne: async () => active ? { email: 'test@example.org', activeRole: role } : null };
      if (name === '../services/viewPermissionsResolver') return { getMergedViewPermissions: async () => ({ hasProfile, viewPermissions: permissions }) };
      if (name === '../services/pdiAsignacion') return { isPdiAsignado: async () => { assignmentsChecked++; return assigned; } };
      throw new Error(`Unexpected import ${name}`);
    },
  }, { filename });
  return {
    async request(method, url, headers = { 'user-email': 'test@example.org' }, body = { email: 'admin@example.org' }) {
      const result = { statusCode: 200, allowed: false };
      const res = { status(code) { result.statusCode = code; return this; }, json(body) { result.body = body; return this; } };
      await module.exports.requirePdiWritePermission({ method, path: url, headers, body }, res, () => { result.allowed = true; });
      return result;
    },
    assignmentsChecked: () => assignmentsChecked,
  };
}

test('Administrador con perfil solo Ver no puede escribir en ninguna sección PDI', async () => {
  const api = setup({ permissions: { pdi: ['Ver'], pdiForms: ['Ver'], pdiDashboard: ['Ver'], pdiCharts: ['Ver'] } });
  const writes = [
    ['POST', '/macroproyectos'], ['PUT', '/proyectos/id'], ['DELETE', '/acciones/id'],
    ['PATCH', '/indicadores/id/periodo'], ['POST', '/indicadores/id/evidencias'],
    ['POST', '/proyectos/importar-ejecutado'], ['PUT', '/config'],
    ['POST', '/formularios'], ['DELETE', '/formularios/id'], ['POST', '/formularios/id/respuestas'],
    ['POST', '/formularios/id/respuestas/resp/documento-final'],
    ['POST', '/cortes/id/notificar-usuarios'], ['PUT', '/dashboard/red-nodos'],
    ['POST', '/dashboard/red-nodos/reiniciar'], ['PUT', '/cambios/id/revision'],
  ];
  for (const [method, url] of writes) {
    const result = await api.request(method, url);
    assert.equal(result.statusCode, 403, `${method} ${url}`);
    assert.equal(result.allowed, false);
  }
  assert.equal((await api.request('GET', '/proyectos')).allowed, true);
});

test('Gestionar se aplica por sección, sin elevar permisos de otros módulos PDI', async () => {
  const api = setup({ permissions: { pdi: ['Ver'], pdiForms: ['Ver', 'Gestionar'], pdiDashboard: ['Ver'] } });
  assert.equal((await api.request('POST', '/formularios')).allowed, true);
  assert.equal((await api.request('DELETE', '/razones-rechazo/id')).allowed, true);
  assert.equal((await api.request('PUT', '/proyectos/id')).statusCode, 403);
  assert.equal((await api.request('PUT', '/dashboard/red-nodos')).statusCode, 403);
  assert.equal((await setup({ permissions: { pdi: ['Administrar'] } }).request('DELETE', '/proyectos/id')).allowed, true);
});

test('Responsable asignado con Ver no recibe permisos de escritura por su asignación', async () => {
  const api = setup({ role: 'Responsable', permissions: { pdiResponsable: ['Ver'] }, assigned: true });
  assert.equal((await api.request('POST', '/formularios/id/respuestas')).statusCode, 403);
  assert.equal(api.assignmentsChecked(), 0);
  const manager = setup({ role: 'Responsable', permissions: { pdiResponsable: ['Gestionar'] } });
  assert.equal((await manager.request('POST', '/formularios/id/respuestas')).allowed, true);
});

test('conserva acceso por rol sin perfil y reportes por asignación sin módulo, sin abrir configuración', async () => {
  assert.equal((await setup({ hasProfile: false }).request('PUT', '/config')).allowed, true);
  assert.equal((await setup({ hasProfile: false, role: 'Usuario' }).request('PUT', '/config')).statusCode, 403);
  const assigned = setup({ role: 'Productor', assigned: true });
  assert.equal((await assigned.request('POST', '/formularios/id/respuestas')).allowed, true);
  assert.equal((await assigned.request('PUT', '/config')).statusCode, 403);
  assert.equal((await assigned.request('POST', '/indicadores')).statusCode, 403);
  assert.equal((await assigned.request('PUT', '/indicadores/id', undefined, { periodos: [], accion_id: 'a', modificado_por: 'test@example.org' })).allowed, true);
  assert.equal((await assigned.request('PUT', '/indicadores/id', undefined, { periodos: [], nombre: 'Cambiar estructura' })).statusCode, 403);
});

test('no permite modificar con identidad ausente, usuario inactivo ni permisos de otro rol', async () => {
  assert.equal((await setup().request('POST', '/proyectos', {})).statusCode, 401);
  assert.equal((await setup({ active: false }).request('POST', '/proyectos')).statusCode, 403);
  assert.equal((await setup({ role: 'Responsable', permissions: { pdi: ['Gestionar'] } }).request('POST', '/proyectos')).statusCode, 403);
});
