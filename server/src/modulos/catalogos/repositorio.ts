import type { RowDataPacket } from 'mysql2/promise';
import type { Catalogos, FranjaHoraria, TipoParada } from '@corrales/shared';
import { consultar, horaCorta, type Ejecutor, pool } from '../../db/pool';

interface FilaFranja extends RowDataPacket {
  id: number;
  hora_inicio: string;
  hora_fin: string;
  duracion_min: number;
  orden: number;
}

export async function listarFranjas(ejecutor: Ejecutor = pool): Promise<FranjaHoraria[]> {
  const filas = await consultar<FilaFranja>(
    `SELECT id, hora_inicio, hora_fin, TIMESTAMPDIFF(MINUTE, hora_inicio, hora_fin) AS duracion_min, orden
     FROM franjas_horarias WHERE activa = 1 ORDER BY orden`,
    [],
    ejecutor,
  );
  return filas.map((f) => ({
    id: f.id,
    horaInicio: horaCorta(f.hora_inicio)!,
    horaFin: horaCorta(f.hora_fin)!,
    duracionMin: Number(f.duracion_min),
    orden: f.orden,
  }));
}

export async function obtenerCatalogos(): Promise<Catalogos> {
  const tipos = await consultar<RowDataPacket & { codigo: TipoParada; nombre: string }>(
    'SELECT codigo, nombre FROM tipos_parada WHERE activo = 1 ORDER BY orden',
  );
  return { franjas: await listarFranjas(), tiposParada: tipos.map((t) => ({ codigo: t.codigo, nombre: t.nombre })) };
}
