// Ejecutar desde Back_Miro en el servidor con su .env de producción.
// node scripts/restaurarAlertaLogistica.js          (inspección)
// node scripts/restaurarAlertaLogistica.js --apply  (restauración)
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const Program = require('../models/programs');
const Process = require('../models/processes');
const History = require('../models/processHistory');
const Document = require('../models/processDocuments');

async function main() {
  await mongoose.connect(process.env.DB_URI, { serverSelectionTimeoutMS: 10000 });
  const program = await Program.findById('6af49d2db8019e96654bf2d4').lean();
  if (!program || program.ultimo_rc?.codigo_resolucion !== '014597') {
    throw new Error('El programa o la resolución no coinciden con el caso esperado.');
  }
  const program_code = String(program._id);
  if (await Process.exists({ program_code, tipo_proceso: 'RC' })) {
    throw new Error('Ya existe un RC activo; no se modificaron datos.');
  }
  const history = await History.findOne({
    program_code, tipo_proceso: 'RC', estado_solicitud: 'APROBADO', codigo_resolucion: '014597',
  }).sort({ cerrado_en: -1 }).lean();
  if (!history) throw new Error('No existe el historial aprobado esperado.');
  const filtro = { program_code, tipo_proceso: 'ALERTA', alert_para_tipo: 'RC' };
  const existente = await Process.findOne(filtro).lean();
  console.log(JSON.stringify({ programa: program.nombre, alertaExistente: existente?._id ?? null,
    historial: history._id, aplicar: process.argv.includes('--apply') }));
  if (!process.argv.includes('--apply')) return;
  const fechas = {};
  for (const key of ['fecha_vencimiento', 'fecha_inicio', 'fecha_documento_par',
    'fecha_digitacion_saces', 'fecha_radicado_men', 'obs_vencimiento', 'obs_inicio',
    'obs_documento_par', 'obs_digitacion_saces', 'obs_radicado_men']) {
    fechas[key] = history[key] ?? null;
  }
  const alerta = await Process.findOneAndUpdate(filtro, { $setOnInsert: {
    ...filtro, name: `Alerta (RC) — ${program.nombre}`, fase_actual: 0,
    cerrado_process_history_id: history._id, subtipo: history.subtipo,
    snapshot_codigo_resolucion: history.codigo_resolucion,
    snapshot_fecha_resolucion: history.fecha_resolucion,
    snapshot_duracion_anos: history.duracion_resolucion,
    ...fechas, meses_inicio_antes_venc: 29, meses_doc_par_antes_venc: 17,
    meses_digitacion_antes_venc: 15, meses_radicado_antes_venc: 12,
  } }, { upsert: true, new: true, runValidators: true });
  for (const doc of history.caso_snapshot?.documentos_por_fecha?.fecha_resolucion ?? []) {
    await Document.findOneAndUpdate({ process_id: alerta._id, doc_type: 'resolucion', drive_id: doc.drive_id }, {
      $setOnInsert: { process_id: alerta._id, phase_id: null, doc_type: 'resolucion', name: doc.name,
        drive_id: doc.drive_id, view_link: doc.view_link, download_link: doc.download_link,
        mime_type: doc.mime_type, size: doc.size },
    }, { upsert: true, runValidators: true });
  }
  console.log('Alerta restaurada:', String(alerta._id));
}

main().catch(error => {
  console.error('No se completó la recuperación:', error.name);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
