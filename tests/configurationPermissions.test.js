const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function auth(permissions, hasProfile = true) {
  const module = { exports: {} };
  const user = { email: 'pdi@example.org', activeRole: 'Administrador' };
  const filename = path.resolve(__dirname, '../middleware/auth.js');
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, console,
    require(name) {
      if (name === '../models/users') return { findOne: async () => user };
      if (name === '../services/viewPermissionsResolver') return { getMergedViewPermissions: async () => ({ hasProfile, viewPermissions: permissions }) };
      throw new Error(`Unexpected import ${name}`);
    },
  }, { filename });
  return module.exports;
}

async function request(middleware) {
  const result = { statusCode: 200, allowed: false };
  const res = { status(code) { result.statusCode = code; return this; }, json() { return this; } };
  await middleware({ headers: { 'user-email': 'pdi@example.org' }, query: {}, body: {} }, res, () => { result.allowed = true; });
  return result;
}

test('Administrador con solo PDI no consulta usuarios/perfiles ni modifica perfiles u organigrama', async () => {
  const middleware = auth({ pdi: ['Ver'] });
  for (const key of ['users', 'profiles', 'organigrama']) {
    assert.equal((await request(middleware.requireAdminOrView(key))).statusCode, 403);
    assert.equal((await request(middleware.requireAdminOrView(key, { manage: true }))).statusCode, 403);
  }
  assert.equal((await request(middleware.requireAdminOrProfilePermission)).statusCode, 403);
});

test('Ver perfiles permite consultar, Gestionar permite guardar y sin perfil conserva acceso por rol', async () => {
  const reader = auth({ profiles: ['Ver'] });
  assert.equal((await request(reader.requireAdminOrView('profiles'))).allowed, true);
  assert.equal((await request(reader.requireAdminOrProfilePermission)).statusCode, 403);
  assert.equal((await request(auth({ profiles: ['Gestionar'] }).requireAdminOrProfilePermission)).allowed, true);
  assert.equal((await request(auth({}, false).requireAdminOrView('profiles'))).allowed, true);
  assert.equal((await request(auth({}, false).requireAdminOrProfilePermission)).allowed, true);
});
