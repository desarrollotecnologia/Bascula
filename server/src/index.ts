import { crearApp } from './app';
import { config } from './config';

crearApp().listen(config.puerto, () => {
  const sso = config.workcolbeef.sso.completo ? 'habilitado' : 'deshabilitado';
  console.log(`API Control Operativo de Báscula y Corrales en http://localhost:${config.puerto}/api (ingreso WorkColbeef: ${sso})`);
});
