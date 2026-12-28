-- Datos base. El usuario administrador inicial lo crea `npm run db:seed` (contraseña hasheada).
SET NAMES utf8mb4;

-- Permisos independientes (deben coincidir con PERMISOS en shared/src/catalogos.ts).
INSERT INTO permisos (codigo, descripcion) VALUES
  ('operacion.registrar', 'Registrar operaciones (cierre, tiempos, apartados y paradas)'),
  ('operacion.editar',    'Editar o eliminar registros ya guardados'),
  ('novedades.registrar', 'Registrar novedades de báscula'),
  ('cierre.confirmar',    'Confirmar el cierre diario'),
  ('cierre.reabrir',      'Reabrir cierres confirmados'),
  ('cierre.editar_confirmado', 'Editar los datos de días con cierre confirmado sin reabrirlos'),
  ('indicadores.ver',     'Consultar indicadores'),
  ('historial.ver',       'Visualizar información histórica'),
  ('reportes.descargar',  'Descargar reportes'),
  ('configuracion.admin', 'Administrar configuración, usuarios, importación y auditoría')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);
DELETE FROM permisos WHERE codigo NOT IN (
  'operacion.registrar','operacion.editar','novedades.registrar','cierre.confirmar','cierre.reabrir','cierre.editar_confirmado',
  'indicadores.ver','historial.ver','reportes.descargar','configuracion.admin');

INSERT INTO roles (codigo, nombre) VALUES
  ('OPERADOR',   'Operador de báscula'),
  ('SUPERVISOR', 'Supervisor de corrales'),
  ('ADMIN',      'Administrador')
ON DUPLICATE KEY UPDATE nombre = VALUES(nombre);

-- Permisos iniciales: solo se asignan a roles sin permisos, para no deshacer los cambios hechos en
-- la matriz de permisos. El rol ADMIN siempre conserva todos los permisos.
INSERT IGNORE INTO rol_permisos (rol_id, permiso_codigo)
SELECT r.id, p.codigo FROM roles r JOIN permisos p
WHERE NOT EXISTS (SELECT 1 FROM rol_permisos x WHERE x.rol_id = r.id)
  AND ((r.codigo = 'OPERADOR'   AND p.codigo IN ('operacion.registrar','operacion.editar','novedades.registrar','indicadores.ver','historial.ver'))
    OR (r.codigo = 'SUPERVISOR' AND p.codigo IN ('operacion.registrar','operacion.editar','novedades.registrar','indicadores.ver','historial.ver',
                                                  'cierre.confirmar','reportes.descargar')));
INSERT IGNORE INTO rol_permisos (rol_id, permiso_codigo)
SELECT r.id, p.codigo FROM roles r JOIN permisos p WHERE r.codigo = 'ADMIN';

-- Franjas: unión de los formatos históricos (CTO 07-19 y OP.CORRALES 07-21).
INSERT IGNORE INTO franjas_horarias (hora_inicio, hora_fin, orden) VALUES
  ('07:00','08:00', 1), ('08:00','09:00', 2), ('09:00','10:00', 3), ('10:00','11:00', 4),
  ('11:00','12:00', 5), ('12:00','13:00', 6), ('13:00','14:00', 7), ('14:00','15:00', 8),
  ('15:00','16:00', 9), ('16:00','17:00',10), ('17:00','18:00',11), ('18:00','19:00',12),
  ('19:00','20:00',13), ('20:00','21:00',14);

INSERT INTO tipos_parada (codigo, nombre, orden) VALUES
  ('MANTENIMIENTO', 'Mantenimiento', 1),
  ('CORRALES',      'Corrales', 2),
  ('EMERGENCIA',    'Animales de emergencia', 3),
  ('BENEFICIO',     'Beneficio', 4),
  ('OTROS',         'Otros motivos', 5)
ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), orden = VALUES(orden);
