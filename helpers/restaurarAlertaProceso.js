const Process = require('../models/processes');
const Program = require('../models/programs');
const { findProgramByProcessCode } = require('./programByCode');

// Se restaura antes de borrar: un fallo deja el proceso disponible para reintentar.
async function restaurarAlerta(process, calcularFechas) {
  if (!['RC', 'AV'].includes(process.tipo_proceso)) return null;
  const filtro = {
    program_code: process.program_code,
    tipo_proceso: 'ALERTA',
    alert_para_tipo: process.tipo_proceso,
  };
  const existente = await Process.findOne(filtro);
  if (existente) return existente;

  let datos = process.alerta_origen;
  if (!datos) {
    // Compatibilidad con procesos creados antes de guardar la alerta de origen.
    if (['Nuevo', 'Reforma curricular', 'No renovación'].includes(process.subtipo)) return null;
    const programa = await findProgramByProcessCode(Program, process.program_code);
    if (!programa) return null;
    const sufijo = process.tipo_proceso.toLowerCase();
    const vigente = programa[`ultimo_${sufijo}`];
    const fecha = vigente?.fecha_resolucion ?? programa[`fecha_resolucion_${sufijo}`];
    const codigo = vigente?.codigo_resolucion ?? programa[`codigo_resolucion_${sufijo}`];
    const duracion = vigente?.duracion_resolucion ?? programa[`duracion_resolucion_${sufijo}`];
    if (!fecha || !codigo || duracion == null) return null;
    datos = {
      ...filtro,
      name: `Alerta (${process.tipo_proceso}) — ${programa.nombre}`,
      fase_actual: 0,
      snapshot_fecha_resolucion: fecha,
      snapshot_codigo_resolucion: codigo,
      snapshot_duracion_anos: duracion,
      ...calcularFechas(process.tipo_proceso, fecha, duracion),
    };
  }
  // Conservar el id original recupera también los enlaces a sus documentos.
  const { __v, createdAt, updatedAt, alerta_origen, ...alerta } = datos;
  return Process.findOneAndUpdate(filtro, { $setOnInsert: alerta }, {
    upsert: true, new: true, runValidators: true,
  });
}

module.exports = { restaurarAlerta };
