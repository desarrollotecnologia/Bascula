import { crearApp } from './app';
import { config } from './config';
import { programarCierreAutomatico } from './modulos/jornadas/cierreAutomatico';

crearApp().listen(config.puerto, () => {
  const sso = config.workcolbeef.sso.completo ? 'habilitado' : 'deshabilitado';
  const cierre = config.cierreAutomatico.hora ? `a las ${config.cierreAutomatico.hora}` : 'deshabilitado';
  console.log(`API Control Operativo de Báscula y Corrales en http://localhost:${config.puerto}/api (ingreso WorkColbeef: ${sso}; cierre automático: ${cierre})`);
  programarCierreAutomatico();
});
