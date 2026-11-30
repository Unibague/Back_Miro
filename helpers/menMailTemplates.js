/**
 * Mensajes predeterminados del Buzón MEN: textos por defecto, tabla de fechas
 * del proceso y armado del HTML final a partir de las variables {{...}}.
 */

const PLANTILLAS_DEFECTO = {
  responsables: {
    asunto: 'Fechas del proceso {{tipo}} – {{programa}}',
    cuerpo: `Reciban un cordial saludo.

Con el propósito de facilitar la planeación y el cumplimiento oportuno de los compromisos del programa, nos permitimos recordar las fechas establecidas para el vencimiento de {{proceso}} y la entrega del informe y formatos correspondientes a su proceso de renovación.

{{tabla}}

De acuerdo con el procedimiento institucional, es necesario programar una reunión inicial para socializar la información general, los formatos correspondientes y definir conjuntamente el cronograma de trabajo.

Quedamos atentos a cualquier inquietud y a la coordinación de este espacio.

Cordialmente,`,
  },
  administradores: {
    asunto: 'Recordatorio: el {{fecha_inicio}} inicia el proceso {{tipo}} de {{programa}}',
    cuerpo: `Cordial saludo.

Le recordamos que en {{dias}} días, el {{fecha_inicio}}, inicia el proceso de renovación de {{proceso}} del programa {{programa}}. Ese día se enviará automáticamente al programa y a su línea (área, escuela y facultad) el recordatorio con las fechas establecidas.

Estas son las fechas del proceso, incluida la radicación de la solicitud:

{{tabla}}

Le sugerimos preparar la reunión inicial con el programa para socializar la información general, los formatos correspondientes y el cronograma de trabajo.

Cordialmente,`,
  },
};

/** Días de anticipación con que llega el aviso al administrador antes de la fecha de inicio. */
const DIAS_AVISO_ADMIN = 15;

/** Variables que admite cada plantilla (se muestran como ayuda al editar). */
const VARIABLES = {
  responsables: {
    '{{programa}}': 'Nombre del programa',
    '{{tipo}}': 'Tipo de proceso: AV o RC',
    '{{proceso}}': '«la acreditación en alta calidad» o «el registro calificado»',
    '{{tabla}}': 'Tabla con las fechas del proceso del programa',
  },
  administradores: {
    '{{programa}}': 'Nombre del programa',
    '{{tipo}}': 'Tipo de proceso: AV o RC',
    '{{proceso}}': '«la acreditación en alta calidad» o «el registro calificado»',
    '{{fecha_inicio}}': 'Fecha de inicio del proceso',
    '{{dias}}': `Días que faltan para el inicio (${DIAS_AVISO_ADMIN})`,
    '{{tabla}}': 'Tabla con las fechas del proceso, incluidas la digitación y la radicación',
  },
};

const NOMBRE_PROCESO = { AV: 'la acreditación en alta calidad', RC: 'el registro calificado' };

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** 'YYYY-MM-DD' → '30-jul-2029' (como en el formato institucional) */
const formatFecha = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  return m ? `${m[3]}-${MESES[Number(m[2]) - 1]}-${m[1]}` : '—';
};

/** Meses entre una fecha y el vencimiento (lo que muestra el encabezado «N meses antes») */
const mesesAntes = (fecha, vencimiento) => {
  const a = /^(\d{4})-(\d{2})/.exec(String(fecha ?? ''));
  const b = /^(\d{4})-(\d{2})/.exec(String(vencimiento ?? ''));
  if (!a || !b) return null;
  const meses = (Number(b[1]) - Number(a[1])) * 12 + (Number(b[2]) - Number(a[2]));
  return meses > 0 ? meses : null;
};

const COLOR = {
  vencimiento: { fondo: '#fff5f5', borde: '#ffc9c9', texto: '#c92a2a' },
  inicio: { fondo: '#e7f5ff', borde: '#a5d8ff', texto: '#1864ab' },
  documento: { fondo: '#f3f0ff', borde: '#d0bfff', texto: '#6741d9' },
  digitacion: { fondo: '#fff0f6', borde: '#fcc2d7', texto: '#a61e4d' },
  radicacion: { fondo: '#e6fcf5', borde: '#96f2d7', texto: '#087f5b' },
};

/* ── Ejemplo de la plantilla: en lugar de datos reales muestra qué va en cada lugar ── */
const ESTILO_EJEMPLO = 'color:#6b7280;font-style:italic;font-weight:normal;';
const marcador = (texto) => `<span style="${ESTILO_EJEMPLO}">[${escapeHtml(texto)}]</span>`;

const FILA_EJEMPLO = {
  nivel: 'Nivel',
  snies: 'SNIES',
  programa: 'Nombre del programa',
  tipo_proceso: 'AV / RC',
  fecha_vencimiento: 'Fecha de vencimiento',
  fecha_inicio: 'Fecha de inicio',
  fecha_documento_par: 'Fecha documento Vicerrectoría',
  fecha_digitacion_saces: 'Fecha de digitación SACES / SACES-CNA',
  fecha_radicado_men: 'Fecha de radicación',
};

const VARIABLES_EJEMPLO = {
  programa: 'Nombre del programa',
  tipo: 'AV / RC',
  proceso: 'la acreditación en alta calidad / el registro calificado',
  fecha_inicio: 'Fecha de inicio',
  dias: 'Días',
};

/**
 * Tabla compacta de fechas con estilos en línea para correo.
 * Con radicacion (aviso al administrador) agrega digitación y radicación.
 * fila = { nivel, snies, programa, tipo_proceso, fecha_vencimiento,
 *          fecha_inicio, fecha_documento_par, fecha_digitacion_saces, fecha_radicado_men }
 */
const tablaFechas = (fila, { radicacion = false, ejemplo = false } = {}) => {
  // En el ejemplo los meses dependen de cada proceso: se indica con «N»
  const meses = (campo) => (ejemplo ? 'N' : mesesAntes(fila[campo], fila.fecha_vencimiento));
  const columnas = [
    ['Vencimiento', 'fecha_vencimiento', COLOR.vencimiento],
    ['Inicio del proceso', 'fecha_inicio', COLOR.inicio],
    ['Lectura de Vicerrectoría', 'fecha_documento_par', COLOR.documento],
    ...(radicacion ? [
      [fila.tipo_proceso === 'AV' ? 'Digitación en SACES-CNA' : 'Digitación en SACES', 'fecha_digitacion_saces', COLOR.digitacion],
      ['Radicación de la solicitud', 'fecha_radicado_men', COLOR.radicacion],
    ] : []),
  ];

  const texto = (valor, { mayus = false } = {}) => (ejemplo
    ? marcador(valor)
    : escapeHtml(mayus ? String(valor || '').toUpperCase() : (valor || '—')));
  const encabezado = ([titulo, campo, color]) => `<th scope="col" style="padding:12px 8px;background:#f8f9fa;border-bottom:1px solid #dee2e6;text-align:center;vertical-align:middle;font-size:11px;font-weight:700;letter-spacing:0.3px;text-transform:uppercase;color:${color.texto};">${escapeHtml(titulo)}</th>`;
  const celda = ([, campo, color]) => {
    const anticipacion = meses(campo);
    return `<td style="padding:14px 8px;text-align:center;vertical-align:top;">
      <span style="display:inline-block;padding:5px 8px;border-radius:6px;background:${color.fondo};color:${color.texto};font-size:13px;font-weight:600;">${ejemplo ? marcador(fila[campo]) : formatFecha(fila[campo])}</span>
      ${anticipacion ? `<div style="font-size:10px;color:#868e96;margin-top:6px;">${anticipacion} meses antes del vencimiento</div>` : ''}
    </td>`;
  };

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-family:Arial,sans-serif;font-size:13px;margin:12px 0;width:100%;max-width:820px;border:1px solid #e9ecef;border-radius:10px;overflow:hidden;background:#ffffff;">
      <tr><td style="padding:14px 16px;border-bottom:1px solid #e9ecef;">
        <span style="display:inline-block;background:#f3f0ff;color:#7048e8;border-radius:8px;padding:4px 10px;font-size:12px;font-weight:700;">Proceso ${texto(fila.tipo_proceso)}</span>
        <div style="font-size:14px;font-weight:700;color:#343a40;margin-top:8px;">${texto(fila.programa, { mayus: true })}</div>
        <div style="font-size:12px;color:#687582;margin-top:5px;">${texto(fila.nivel)} &nbsp;·&nbsp; SNIES: ${texto(fila.snies)}</div>
      </td></tr>
      <tr><td><table aria-label="Fechas del proceso" width="100%" cellspacing="0" cellpadding="0" style="width:100%;table-layout:fixed;border-collapse:collapse;"><thead><tr>${columnas.map(encabezado).join('')}</tr></thead><tbody><tr>${columnas.map(celda).join('')}</tr></tbody></table></td></tr>
    </table>`;
};

const reemplazar = (texto, variables) =>
  Object.entries(variables).reduce((t, [k, v]) => t.split(`{{${k}}}`).join(v), String(texto ?? ''));

/**
 * Arma asunto y HTML. El cuerpo es texto plano (se escapa y se respetan los
 * saltos de línea); {{tabla}} se reemplaza por la tabla. Si la plantilla no
 * trae {{tabla}}, la tabla se agrega al final para que las fechas no se pierdan.
 */
const renderPlantilla = ({ asunto, cuerpo }, variables, tablaHtml, { ejemplo = false } = {}) => {
  const vars = Object.fromEntries(Object.entries(variables).map(([k, v]) => [k, String(v ?? '')]));
  const varsHtml = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, ejemplo ? marcador(v) : escapeHtml(v)]));
  if (ejemplo) Object.keys(vars).forEach((k) => { vars[k] = `[${vars[k]}]`; });

  let html = reemplazar(escapeHtml(cuerpo), varsHtml);
  html = html.includes('{{tabla}}') ? html.split('{{tabla}}').join(tablaHtml) : `${html}\n${tablaHtml}`;
  // Saltos de línea → <br>, sin romper el HTML de la tabla
  html = html.split(tablaHtml).map((parte) => parte.replace(/\r?\n/g, '<br>')).join(tablaHtml);

  return {
    asunto: reemplazar(asunto, vars).trim(),
    html: `<div style="font-family: Arial, sans-serif; font-size: 14px; color: #212529; line-height: 1.5;">${html}</div>`,
  };
};

module.exports = {
  PLANTILLAS_DEFECTO,
  VARIABLES,
  NOMBRE_PROCESO,
  DIAS_AVISO_ADMIN,
  FILA_EJEMPLO,
  VARIABLES_EJEMPLO,
  escapeHtml,
  formatFecha,
  tablaFechas,
  renderPlantilla,
};
