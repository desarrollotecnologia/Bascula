import { Router } from 'express';
import { filtroAuditoriaSchema, PERMISOS } from '@corrales/shared';
import { requierePermiso } from '../../auth';
import { validar } from '../../http/errores';
import { buscarAuditoria } from './repositorio';

export const rutasAuditoria = Router();

rutasAuditoria.get('/', requierePermiso(PERMISOS.CONFIGURACION_ADMIN), async (req, res) => {
  const q = req.query;
  const filtro = validar(filtroAuditoriaSchema, {
    desde: q.desde,
    hasta: q.hasta,
    usuarioId: q.usuarioId || undefined,
    entidad: q.entidad || undefined,
    fechaJornada: q.fechaJornada || undefined,
    pagina: q.pagina || undefined,
  });
  res.json(await buscarAuditoria(filtro));
});
