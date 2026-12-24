import { config } from '../../config';
import { hoyBogota } from '../indicadores/servicio';
import { cerrarAutomaticamente } from './servicio';

/** Colombia no tiene horario de verano: la hora de Bogotá es siempre UTC−5. */
const DESFASE_BOGOTA_MS = 5 * 60 * 60 * 1000;
const UN_DIA_MS = 24 * 60 * 60 * 1000;
/** Margen para que un temporizador que dispare unos milisegundos antes no repita la ejecución del mismo día. */
const MARGEN_MS = 60 * 1000;

/** Milisegundos hasta la próxima vez que el reloj de Bogotá marque `hora` (HH:MM). */
export function msHastaProximaEjecucion(hora: string, ahora = Date.now()): number {
  const [h, m] = hora.split(':').map(Number) as [number, number];
  const local = new Date(ahora - DESFASE_BOGOTA_MS);
  const objetivo = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, m) + DESFASE_BOGOTA_MS;
  return objetivo - ahora > MARGEN_MS ? objetivo - ahora : objetivo + UN_DIA_MS - ahora;
}

/** Programa, todos los días a la hora configurada, el cierre automático del día en curso. */
export function programarCierreAutomatico() {
  const hora = config.cierreAutomatico.hora;
  if (!hora) return;
  const programar = () => {
    setTimeout(async () => {
      const fecha = hoyBogota();
      try {
        console.log(`Cierre automático del ${fecha}: ${await cerrarAutomaticamente(fecha)}`);
      } catch (err) {
        console.error(`Cierre automático del ${fecha} falló:`, err);
      }
      programar();
    }, msHastaProximaEjecucion(hora));
  };
  programar();
}
