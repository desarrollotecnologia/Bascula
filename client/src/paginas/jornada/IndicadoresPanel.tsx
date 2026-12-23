import { etiquetaOpcion, type ConfiguracionOperativa, type IndicadoresDia } from '@corrales/shared';
import type { FilaIndicador } from '../../componentes/Indicadores';
import { entero } from '../../utilidades/formato';

export function filasIndicadoresDia(i: IndicadoresDia): Record<'pesaje' | 'tiempos' | 'resultado', FilaIndicador[]> {
  return {
    pesaje: [
      { etiqueta: 'Total pesados en pie', i: i.animalesPesados },
      { etiqueta: 'Pesados en control de tiempos', i: i.animalesPesadosFranjas },
      { etiqueta: 'Llegados durante el día', i: i.pesadosLlegados, ayuda: 'total en pie − ficho' },
      { etiqueta: 'Apartado caliente', i: i.animalesCaliente },
      { etiqueta: 'Apartado cava', i: i.animalesCava },
      { etiqueta: 'Total apartados', i: i.animalesApartados },
      { etiqueta: 'Dinero en caja', i: i.dineroCaja, formato: 'moneda' },
    ],
    tiempos: [
      { etiqueta: 'Minutos de pesaje', i: i.minutosPesaje, formato: 'min' },
      { etiqueta: 'Minutos de no pesaje', i: i.minutosNoPesaje, formato: 'min' },
      { etiqueta: 'Minutos operativos', i: i.minutosOperativos, formato: 'min', ayuda: 'pesaje + no pesaje' },
      { etiqueta: 'Tiempo perdido por paradas', i: i.minutosParadas, formato: 'min' },
    ],
    resultado: [
      { etiqueta: 'Animales por minuto', i: i.animalesPorMinuto, formato: 'decimal', ayuda: 'pesados ÷ minutos operativos' },
      { etiqueta: 'Velocidad de pesaje', i: i.velocidadHora, formato: 'hora', ayuda: 'animales por minuto × 60' },
      { etiqueta: '% operatividad', i: i.operatividadPct, formato: 'pct' },
      { etiqueta: '% cumplimiento', i: i.cumplimientoPct, formato: 'pct' },
    ],
  };
}

export function DescripcionFormulas({ config }: { config: ConfiguracionOperativa }) {
  return (
    <p className="nota">
      Operatividad: {etiquetaOpcion('modoOperatividad', config.modoOperatividad)}. Cumplimiento:{' '}
      {etiquetaOpcion('modoCumplimiento', config.modoCumplimiento)}.
      {config.metaAnimalesHora !== null && ` Meta: ${entero(config.metaAnimalesHora)} animales/hora.`}
      {config.metaAnimalesDia !== null && ` Meta diaria: ${entero(config.metaAnimalesDia)} animales.`}
    </p>
  );
}
