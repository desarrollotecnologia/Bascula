import { crearApp } from './app';
import { config } from './config';

crearApp().listen(config.puerto, () => {
  console.log(`API Control Operativo de Báscula y Corrales en http://localhost:${config.puerto}/api (auth: ${config.auth.modo})`);
});
