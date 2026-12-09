const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function loadHelper({ existing = null, program = null, fail = false } = {}) {
  const writes = [];
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../helpers/restaurarAlertaProceso.js'), 'utf8'), {
    module,
    require(name) {
      if (name === '../models/processes') return {
        findOne: async () => existing,
        findOneAndUpdate: async (filter, update, options) => {
          if (fail) throw new Error('database unavailable');
          writes.push({ filter, update, options });
          return update.$setOnInsert;
        },
      };
      if (name === '../models/programs') return {};
      if (name === './programByCode') return { findProgramByProcessCode: async () => program };
      throw new Error(name);
    },
  });
  return { restore: module.exports.restaurarAlerta, writes };
}

test('recovers the original alert id, resolution, dates, and history link', async () => {
  const { restore, writes } = loadHelper();
  const original = { _id: 'alert-id', program_code: 'program', tipo_proceso: 'ALERTA', alert_para_tipo: 'RC',
    snapshot_codigo_resolucion: '123', fecha_inicio: '2026-01-01', cerrado_process_history_id: 'history-id' };
  const result = await restore({ tipo_proceso: 'RC', program_code: 'program', alerta_origen: original });
  assert.equal(result._id, original._id);
  assert.equal(result.cerrado_process_history_id, 'history-id');
  assert.equal(result.snapshot_codigo_resolucion, '123');
  assert.equal(result.fecha_inicio, '2026-01-01');
  assert.equal(writes[0].options.upsert, true);
});

test('preserves an existing alert without overwriting or duplicating it', async () => {
  const existing = { _id: 'existing' };
  const { restore, writes } = loadHelper({ existing });
  assert.equal(await restore({ tipo_proceso: 'RC' }), existing);
  assert.equal(writes.length, 0);
});

test('recovers a legacy renewal from the current program resolution', async () => {
  const { restore } = loadHelper({ program: { nombre: 'Programa', ultimo_av: {
    fecha_resolucion: '2020-01-01', codigo_resolucion: 'AV123', duracion_resolucion: 7,
  } } });
  const result = await restore({ tipo_proceso: 'AV', program_code: 'program' }, (tipo, fecha, duracion) => {
    assert.equal(tipo, 'AV');
    assert.equal(fecha, '2020-01-01');
    assert.equal(duracion, 7);
    return { fecha_vencimiento: '2027-01-01' };
  });
  assert.equal(result.snapshot_codigo_resolucion, 'AV123');
  assert.equal(result.fecha_vencimiento, '2027-01-01');
});

test('does not invent alerts for new processes, PM, AE, or missing resolutions', async () => {
  const { restore, writes } = loadHelper({ program: { nombre: 'Programa' } });
  for (const process of [{ tipo_proceso: 'RC', subtipo: 'Nuevo' }, { tipo_proceso: 'PM' },
    { tipo_proceso: 'AE' }, { tipo_proceso: 'RC' }]) {
    assert.equal(await restore(process), null);
  }
  assert.equal(writes.length, 0);
});

test('propagates restoration failures so deletion cannot continue', async () => {
  const { restore } = loadHelper({ fail: true });
  await assert.rejects(restore({ tipo_proceso: 'RC', alerta_origen: { _id: 'alert' } }), /database unavailable/);
});

test('DELETE restores first, returns the alert, and retains the process on failure', async () => {
  for (const fail of [false, true]) {
    const calls = [];
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../controllers/processes.js'), 'utf8'), {
      module, console: { error() {} },
      require(name) {
        if (name === '../models/processes') return {
          findById: () => ({ select: async () => ({ _id: 'process' }) }),
          deleteOne: async () => calls.push('delete-process'),
        };
        if (name === '../models/phases') return { deleteMany: async () => calls.push('delete-phases') };
        if (name === '../helpers/restaurarAlertaProceso') return { restaurarAlerta: async () => {
          calls.push('restore');
          if (fail) throw new Error('unavailable');
          return { _id: 'alert' };
        } };
        return {};
      },
    });
    const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    await module.exports.remove({ params: { id: 'process' } }, res);
    assert.deepEqual(calls, fail ? ['restore'] : ['restore', 'delete-phases', 'delete-process']);
    assert.equal(res.code, fail ? 500 : 200);
    if (!fail) assert.equal(res.body.alerta._id, 'alert');
  }
});
