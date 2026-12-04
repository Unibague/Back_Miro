const User = require('../models/users');
const { getMergedViewPermissions } = require('../services/viewPermissionsResolver');
const { isPdiAsignado } = require('../services/pdiAsignacion');

const isReportingRequest = (req) =>
  /^\/formularios\/[^/]+\/respuestas(?:\/|$)/.test(req.path)
  || /^\/indicadores\/[^/]+\/(periodo|evidencias)(?:\/|$)/.test(req.path)
  || (req.method === 'PUT' && /^\/indicadores\/[^/]+\/?$/.test(req.path)
    && Array.isArray(req.body?.periodos)
    && Object.keys(req.body).every((key) => ['periodos', 'accion_id', 'modificado_por'].includes(key)))
  || (req.method === 'POST' && /^\/cambios\/?$/.test(req.path));

const viewKeyForRequest = (req, role) => {
  let key = 'pdi';
  if (/^\/formularios(?:\/|$)/.test(req.path) && !isReportingRequest(req)) key = 'pdiForms';
  if (/^\/razones-rechazo(?:\/|$)/.test(req.path)) key = 'pdiForms';
  if (/^\/dashboard(?:\/|$)/.test(req.path)) key = 'pdiDashboard';
  return role === 'Responsable' ? `${key}Responsable` : key;
};

// Se ejecuta antes de los routers y de multer: un permiso de lectura nunca
// permite guardar, eliminar, importar, aprobar o subir archivos.
const requirePdiWritePermission = async (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  try {
    const email = req.headers['user-email'] || req.headers['x-user-email'] || req.session?.user?.email;
    if (!email) return res.status(401).json({ message: 'Debes iniciar sesión para modificar el PDI.' });
    const user = await User.findOne({ email: String(email), isActive: true });
    if (!user) return res.status(403).json({ message: 'Usuario no encontrado o inactivo.' });
    const { hasProfile, viewPermissions } = await getMergedViewPermissions(user);
    const key = viewKeyForRequest(req, user.activeRole);
    const levels = viewPermissions[key] || [];
    let allowed = hasProfile
      ? levels.some((level) => ['Gestionar', 'Administrar'].includes(level))
      : ['Administrador', 'Responsable', 'Productor'].includes(user.activeRole);

    // Conservar los reportes por asignación cuando el perfil no otorga el
    // módulo PDI. Un permiso explícito de Ver prevalece sobre esa asignación.
    const explicitPdiAccess = Object.entries(viewPermissions).some(([key, levels]) =>
      key.startsWith('pdi') && Array.isArray(levels) && levels.length > 0);
    if (!allowed && !explicitPdiAccess && isReportingRequest(req)
      && ['Responsable', 'Productor'].includes(user.activeRole)) {
      allowed = await isPdiAsignado({ email: user.email, fullName: user.full_name || user.name });
    }
    if (!allowed) return res.status(403).json({ message: 'Acceso denegado. Se requiere permiso de Gestionar para modificar esta sección del PDI.' });
    req.user = user;
    return next();
  } catch (error) {
    console.error('Error verificando permisos de escritura PDI:', error);
    return res.status(500).json({ message: 'No se pudieron verificar los permisos del PDI.' });
  }
};

module.exports = { requirePdiWritePermission, viewKeyForRequest };
