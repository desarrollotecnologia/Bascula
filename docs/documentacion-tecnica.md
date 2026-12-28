# Documentación técnica — Control Operativo de Báscula y Corrales

## 1. Arquitectura

```
Navegador ── HTTPS ──> Servidor web (IIS / nginx)
                         ├─ /        archivos estáticos de client/dist (React)
                         └─ /api/*   proxy inverso ──> API Node.js (Express, puerto 4000) ──> MySQL 8
```

Monorepo con npm workspaces:

| Paquete | Contenido |
| --- | --- |
| `shared` | Tipos, esquemas zod (validación idéntica en cliente y API), catálogos de permisos y estados, y el **motor de cálculo** (`calculos.ts`, `indicadores.ts`, `novedades.ts`). |
| `server` | API REST Express 5 + mysql2. Módulos en `src/modulos/*`: jornadas, indicadores, reportes, configuración, usuarios, auditoría, importación. |
| `client` | React 19 + TanStack Query + react-router. Las páginas se cargan bajo demanda. |

Los cálculos (rango de codificación, pesados llegados, velocidad, operatividad, cumplimiento, diferencias de novedades)
se ejecutan con el mismo código en el navegador, para mostrarlos al instante, y en la API, para la validación, los
reportes y los indicadores. La API es siempre la fuente de verdad.

## 2. Configuración (`server/.env`)

| Variable | Descripción |
| --- | --- |
| `PORT` | Puerto de la API (4000) |
| `CORS_ORIGIN` | Orígenes permitidos, separados por coma. En producción, detrás del mismo dominio, puede dejarse el de la aplicación |
| `TRUST_PROXY` | Número de proxies inversos delante de la API (1 con IIS/nginx). Necesario para registrar la IP real en la auditoría y para el límite de intentos |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Conexión MySQL |
| `DB_TIMEZONE` | Zona horaria de las fechas (`-05:00`) |
| `JWT_SECRET` | Secreto de firma de sesiones. Obligatorio en producción; use 32 caracteres aleatorios o más |
| `JWT_EXPIRES_IN` | Vigencia máxima del token (`12h`). La inactividad de 30 min se controla además en el navegador |
| `WORKCOLBEEF_SSO_*`, `WORKCOLBEEF_BASE_URL` | Ingreso desde el portal WorkColbeef (sección 11) |
| `WORKCOLBEEF_PROVISIONING_SECRET` | Secreto HMAC con el que el portal crea, cambia y desactiva usuarios (sección 11) |
| `CIERRE_AUTOMATICO_HORA` | Hora de Bogotá (`HH:MM`, p. ej. `23:59`) del cierre automático del día en curso; vacía = desactivado |
| `ADMIN_USUARIO`, `ADMIN_NOMBRE`, `ADMIN_PASSWORD` | Usuario que crea `npm run db:seed` |

## 3. Instalación en producción

1. Crear la base y un usuario MySQL dedicado:
   ```sql
   CREATE DATABASE control_bascula_corrales CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   CREATE USER 'corrales'@'localhost' IDENTIFIED BY '********';
   GRANT ALL PRIVILEGES ON control_bascula_corrales.* TO 'corrales'@'localhost';
   ```
2. Copiar el proyecto al servidor, `npm ci`, crear `server\.env` a partir de `server\.env.example`.
3. `npm run build`, luego `npm run db:migrate` y `npm run db:seed`.
4. Ejecutar la API como servicio de Windows, por ejemplo con NSSM:
   `nssm install CorralesAPI "C:\Program Files\nodejs\node.exe" "--env-file=.env dist\index.js"`,
   con el directorio de trabajo en `server`.
5. Publicar `client\dist` en IIS (o nginx) y enviar `/api` a `http://localhost:4000` (IIS: URL Rewrite + ARR).
   Agregar una regla que devuelva `index.html` para las rutas de la aplicación (`/cierre/...`, `/historial`, etc.).
6. Poner `TRUST_PROXY=1` y habilitar HTTPS en el servidor web.
7. Importar el Excel histórico desde Administración › Importar Excel.
8. Programar los respaldos (sección 8).

Actualizaciones: detener el servicio, reemplazar los archivos, `npm ci`, `npm run build`, `npm run db:migrate` e
iniciar el servicio. `db:migrate` es idempotente: aplica `schema.sql`, las migraciones nuevas de
`database/migraciones/` (una sola vez cada una, en orden alfabético) y los catálogos de `seed.sql`.

## 4. Base de datos

| Tabla | Contenido |
| --- | --- |
| `jornadas` | Un registro por fecha: campos del cierre, estado (`BORRADOR` = En proceso, `CERRADO` = Confirmado), versión (bloqueo optimista), confirmación y justificación, campos no disponibles en el origen |
| `apartados`, `tiempos_franja`, `paradas`, `novedades_bascula` | Detalle de cada jornada |
| `franjas_horarias`, `tipos_parada` | Catálogos |
| `configuracion` | Parámetros con `vigente_desde`: cada fecha usa el valor vigente ese día |
| `usuarios`, `roles`, `permisos`, `rol_permisos` | Seguridad. `usuarios.token_version` invalida sesiones |
| `auditoria` | Bitácora: entidad, acción, usuario, IP, fecha operativa, valores anteriores y nuevos (JSON) |
| `importaciones`, `importacion_origenes` | Archivos importados (hash, resumen) y procedencia de cada día |
| `migraciones_aplicadas` | Control de migraciones |

Un día sin registro en `jornadas` es **Pendiente**.

## 5. Seguridad

- **Contraseñas:** bcrypt; política de 8 caracteres o más con letra y número. Las contraseñas asignadas por el
  administrador quedan marcadas `debe_cambiar_password`, y la API responde `403 CAMBIO_PASSWORD` a todo excepto
  `/auth/me` y `/auth/password`.
- **Sesiones:** JWT con la versión de token del usuario. Cambiar la contraseña o el rol, desactivar o restablecer
  incrementa la versión e invalida los tokens anteriores. En cada petición se leen de la base el usuario, su estado y
  sus permisos.
- **Inactividad:** el cliente cierra la sesión tras 30 minutos sin actividad, sincronizado entre pestañas.
- **Límites:** 10 intentos fallidos de ingreso por IP y usuario cada 15 minutos; 600 peticiones por minuto por IP en
  la API.
- **Encabezados:** helmet, CORS restringido y `x-powered-by` deshabilitado.
- **Permisos en el servidor:** cada ruta exige su permiso (`requierePermiso`). Además, el servicio de jornadas compara
  el valor guardado con el nuevo: llenar un vacío exige `operacion.registrar`, y cambiar o borrar exige
  `operacion.editar`. El cliente aplica la misma regla solo para deshabilitar controles.
- **Días confirmados:** cualquier escritura devuelve `409 JORNADA_CERRADA` hasta reabrirlos (`cierre.reabrir`, con
  motivo). Con `cierre.editar_confirmado` (rol Administrador) se editan sin reabrir: el día sigue confirmado, el
  cambio no puede introducir errores nuevos (`422 CIERRE_INCOMPLETO`) y la auditoría lo marca con `diaConfirmado`.
- **Cierre automático:** a la hora de `CIERRE_AUTOMATICO_HORA` la API completa desde SIRT los campos vacíos del
  cierre del día (sin tocar lo digitado) y lo confirma si no quedan obligatorios pendientes, con una justificación
  automática si hay inconsistencias. Si faltan datos, el día sigue En proceso y queda la acción
  `CIERRE_AUTOMATICO_PENDIENTE` en la auditoría. El actor es el sistema (usuario nulo).

## 6. API

Todas las rutas van bajo `/api` y, salvo `salud` y `auth/login`, exigen `Authorization: Bearer <token>`.

| Método y ruta | Permiso |
| --- | --- |
| `POST /auth/login`, `GET /auth/me`, `POST /auth/password` | — |
| `GET /catalogos` | Sesión |
| `GET /jornadas?mes=AAAA-MM`, `GET /jornadas/:fecha`, `GET /jornadas/:fecha/auditoria` | Cualquier permiso de jornada o historial |
| `PUT /jornadas/:fecha/cierre`, `PUT /jornadas/:fecha/tiempos` | Registrar o editar (regla por campo) |
| `POST /jornadas/:fecha/{apartados,paradas}` | Registrar |
| `POST /jornadas/:fecha/novedades` (`?forzar=1` para duplicados) | Registrar novedades |
| `PUT` / `DELETE /jornadas/:fecha/{apartados,paradas,novedades}/:id` | Editar |
| `POST /jornadas/:fecha/cerrar` `{justificacion}` | Confirmar cierre |
| `POST /jornadas/:fecha/reabrir` `{motivo}` | Reabrir |
| `GET /indicadores/{dia/:fecha, mes/:mes, periodo?desde&hasta, anio/:anio}` | Indicadores o historial |
| `GET /novedades?desde&hasta&...` | Indicadores, historial o novedades |
| `GET /reportes/:tipo?desde&hasta&formato=xlsx\|pdf` | Descargar reportes |
| `GET/PUT/DELETE /configuracion...` | Administrar |
| `/administracion/usuarios...`, `/administracion/roles...` | Administrar |
| `GET /auditoria?desde&hasta&usuarioId&entidad&fechaJornada&pagina` | Administrar |
| `GET /importacion`, `POST /importacion/analizar`, `POST /importacion/confirmar` | Administrar |

Los errores siguen el formato `{ codigo, mensaje, detalles? }`.

## 7. Importación del Excel histórico

`server/src/modulos/importacion/`:

- `lector.ts` lee el libro con exceljs y usa el resultado guardado de cada fórmula.
- `analizar.ts` reconoce cada hoja por sus encabezados, no por su nombre:
  - **cierre:** fila «ACTIVIDADES» con una columna por fecha;
  - **tiempos:** bloques «# ANIMALES PESADOS» por día;
  - **novedades:** encabezado «PROPIETARIO».
- `servicio.ts` guarda el análisis en memoria durante 30 minutos con un token y lo confirma en una sola transacción.

Reglas:

- Los días existentes no se tocan.
- Los días con errores se importan En proceso, con los datos erróneos vacíos.
- Los días sin errores se importan Confirmados. Si tienen inconsistencias, llevan la justificación automática.
- **Conflictos** (el mismo día en dos hojas):
  1. si los valores son compatibles, se unen;
  2. si no, se usa la elección del usuario;
  3. si no hay elección, se toma la hoja cuyo mes predominante coincide con la fecha;
  4. si nada de lo anterior aplica, se marca ERROR y ese dato no se importa.
- Los apartados sin fecha y las novedades con errores no se importan.
- Cada día guarda su origen (archivo y hojas) y los campos que no existían en ese formato.

Hallazgos del archivo 2025 (718 días importados: 692 confirmados y 26 en proceso):

- Diciembre de 2025 no tiene hoja de control de tiempos en el libro.
- Octubre (OP.CORRALES10-25 frente a TPAOCT25) y tres días de noviembre (OP.NOVIEMBRE frente a TAP NOV25) tienen
  conflictos que el administrador debe resolver en la pantalla de importación.
- La hoja oculta « » contiene tiempos de agosto de 2024 y puede excluirse.
- 26 días quedan En proceso por campos vacíos o «$ -» en dinero en caja.

## 8. Respaldos

Scripts en `scripts/respaldo/` (PowerShell 5.1; leen la conexión de `server\.env`; la contraseña se pasa a mysqldump
en un archivo temporal con permisos restringidos, nunca por línea de comandos):

| Script | Uso |
| --- | --- |
| `respaldar.ps1 [-Destino C:\Respaldos\Corrales] [-DiasRetencion 30] [-DirectorioMysql ...]` | mysqldump completo (`--single-transaction`, rutinas, triggers, eventos). Verifica que el volcado esté completo, lo comprime en `.sql.zip`, elimina los respaldos más antiguos que la retención y escribe `respaldo.log` |
| `restaurar.ps1 -Archivo <zip> [-SinRespaldoPrevio] [-Forzar]` | Pide escribir RESTAURAR, toma un respaldo de seguridad del estado actual, verifica que el respaldo sea de la misma base y la reemplaza. Detenga la API antes |
| `programar-tarea.ps1 [-Hora 23:00] [-Destino ...] [-DiasRetencion 30]` | Registra la tarea diaria en el Programador de tareas (cuenta SYSTEM). Ejecutar como administrador |

Si `mysqldump` no está en el PATH, los scripts lo buscan en `C:\Program Files\MySQL` y `C:\Program Files\MariaDB`, o
se indica con `-DirectorioMysql`. Copie el destino de los respaldos a otro equipo o unidad de red y pruebe una
restauración periódicamente en un ambiente de pruebas.

## 9. Pruebas

`npm test` ejecuta:

- **`shared/test`**: el motor de cálculo y la regresión contra el Excel histórico
  (`fixtures/excel-historico.json`, extraído con `_analisis/xl_fixtures.py`). Toda diferencia con el Excel debe
  corresponder a un error conocido del libro.
- **`server/test/integracion.test.ts`**: levanta un MySQL temporal (mysql-memory-server; la primera vez descarga los
  binarios), aplica las migraciones y recorre la API con supertest:
  - autenticación, cambio obligatorio de contraseña e invalidación de sesiones;
  - reglas de usuarios y roles;
  - los 9 permisos, incluida la regla de registrar frente a editar por campo;
  - el flujo del cierre: errores, justificación, bloqueo, reapertura y auditoría con valor anterior y nuevo;
  - la persistencia de cada módulo y los indicadores;
  - los 8 reportes en xlsx y pdf, validando el contenido;
  - la importación de un libro con días válidos, con inconsistencias, con errores y ya existentes.

`server/scripts/humo.ts` es una prueba rápida contra un servidor en ejecución. Para el desarrollo,
`scripts/bd-desarrollo.ts` levanta un MySQL temporal y `scripts/reiniciar-bd-desarrollo.ts` lo vacía; este último se
niega a ejecutarse contra el puerto 3306 o en producción.

## 10. Parámetros configurables

Las fórmulas que el Excel no definía de forma única quedaron como parámetros en Administración › Configuración, con
vigencia por fecha:

- meta de pesaje por hora y meta diaria;
- meta de operatividad;
- fórmula de operatividad: pesaje sobre el tiempo total, o descontando paradas;
- fórmula de cumplimiento: velocidad sobre la meta, promedio de franjas o meta diaria;
- diferencia principal de novedades: CBF − camionero, o repesaje − CBF;
- límites de diferencia por bovino y por pesaje.

Cambiar un valor recalcula los días desde su fecha de vigencia; los anteriores conservan el valor que tenían.

## 11. Integración con WorkColbeef

En el portal, la tarjeta **Báscula › Control Diario** (aplicación `bascula-control-diario`, módulo `bascula`) abre el
aplicativo con la sesión ya iniciada. El inicio de sesión local sigue disponible como respaldo.

**Ingreso (SSO).** El portal redirige a `/auth/sso/workcolbeef?sso_code=…`, un código de un solo uso que vence en 60 s.
La página `EntradaWorkColbeefPage` envía el código a `POST /api/auth/sso/workcolbeef`. La API lo canjea con
`POST {WORKCOLBEEF_BASE_URL}/api/sso/exchange` (encabezados `X-SSO-Client-Id` y `X-SSO-Client-Secret`) y recibe
`{ active, sub, username, name, email }`. Luego ubica al usuario local por `usuarios.external_id = sub`. Si aún no está
vinculado, lo busca por una coincidencia única de `usuario` con el usuario o el correo del portal y guarda el vínculo.
El ingreso no crea usuarios. Después emite la misma sesión JWT del inicio local y abre `/cierre/<hoy>`.

**Aprovisionamiento.** Al asignar, cambiar o quitar el acceso en Configuración › Usuarios del portal, este llama a
`POST /api/internal/workcolbeef/users/sync` con:

- el cuerpo `{ workcolbeef_user_id, username, name, email, role, permissions: {}, active }`;
- la firma `X-WorkColbeef-Signature` = HMAC-SHA256 en hexadecimal de `"<X-WorkColbeef-Timestamp>.<cuerpo>"`, con
  `WORKCOLBEEF_PROVISIONING_SECRET` y una tolerancia de 5 minutos.

`role` debe ser un `roles.codigo` existente (`OPERADOR`, `SUPERVISOR`, `ADMIN`), y los permisos salen de la matriz de
roles de esta aplicación. Los usuarios creados así no tienen contraseña local (`password_hash` NULL). Cambiar el rol o
desactivar al usuario incrementa `token_version` y cierra sus sesiones abiertas. La respuesta es
`{ ok, local_user_id, role, active }`, o `{ error }` con 401 (firma), 409 (identidad en conflicto) o 422 (datos o rol).

**Alta en el portal** (`SuiteColbeef\laravel`):

1. Migración `2026_12_23_000001_enable_bascula_control_diario_sso.php`: crea la aplicación y concede el acceso inicial.
2. `config/workcolbeef_provisioning.php`: entrada `bascula-control-diario` (prefijo `BASCULA`), con
   `BASCULA_PROVISIONING_SECRET` igual a `WORKCOLBEEF_PROVISIONING_SECRET`.
3. `php artisan portal:sso-client bascula-control-diario bascula-control-diario http://192.168.20.205:8020 --name="Báscula - Control Diario"`
   entrega el secreto una sola vez; va en `WORKCOLBEEF_SSO_CLIENT_SECRET`. Luego
   `php artisan portal:sso-client bascula-control-diario --application=bascula-control-diario --activate-only`.
4. `php artisan portal:reprovision bascula-control-diario --apply --allow-production` sincroniza los accesos.

Para desactivar el ingreso desde el portal sin afectar el inicio local, ponga `WORKCOLBEEF_SSO_ENABLED=false` y
reinicie la API. Para agregar otro aplicativo al apartado Báscula, cree otra aplicación con `module_slug = bascula` y
un botón `data-program-id` en la tarjeta `moduleTile--bascula` de `site.html`.
