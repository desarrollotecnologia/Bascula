# Documentación técnica — Control Operativo de Báscula y Corrales

## 1. Arquitectura

```
Navegador ── HTTPS ──> Servidor web (IIS / nginx)
                         ├─ /        archivos estáticos de client/dist (React)
                         └─ /api/*   proxy inverso ──> API Node.js (Express, puerto 4000)
                                                          ├─ MySQL 8 (datos del aplicativo)
                                                          └─ PostgreSQL SIRT (solo lectura)
```

Monorepo con npm workspaces:

| Paquete | Contenido |
| --- | --- |
| `shared` | Tipos, esquemas zod, catálogos de permisos y estados, y el motor de cálculo (`calculos.ts`, `indicadores.ts`, `novedades.ts`, `evaluacion.ts`). |
| `server` | API REST Express 5 + mysql2. Módulos: jornadas, indicadores, reportes, configuración, usuarios, auditoría, importación y consultas SIRT. |
| `client` | React 19 + TanStack Query + react-router. Las páginas se cargan bajo demanda. |

Los cálculos se ejecutan con el mismo código en el navegador y en la API. La API es la fuente de verdad.

SIRT es una base externa de solo lectura. El aplicativo la consulta para el cierre, el apartado, los corrales actuales, la permanencia y los lotes por pesar. No escribe en SIRT.

## 2. Configuración (`server/.env`)

| Variable | Descripción |
| --- | --- |
| `PORT` | Puerto de la API (4000) |
| `CORS_ORIGIN` | Orígenes permitidos, separados por coma |
| `TRUST_PROXY` | Número de proxies inversos delante de la API (1 con IIS/nginx) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Conexión MySQL |
| `DB_TIMEZONE` | Zona horaria de las fechas (`-05:00`) |
| `JWT_SECRET` | Secreto de firma de sesiones. Obligatorio en producción |
| `JWT_EXPIRES_IN` | Vigencia máxima del token (`12h`). La inactividad de 30 min se controla en el navegador |
| `WORKCOLBEEF_SSO_*`, `WORKCOLBEEF_BASE_URL` | Ingreso desde el portal WorkColbeef |
| `WORKCOLBEEF_PROVISIONING_SECRET` | Secreto HMAC del aprovisionamiento de usuarios |
| `CIERRE_AUTOMATICO_HORA` | Hora de Bogotá del cierre automático; vacía = desactivado |
| `ADMIN_USUARIO`, `ADMIN_NOMBRE`, `ADMIN_PASSWORD` | Usuario que crea `npm run db:seed` |
| `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Conexión de solo lectura a SIRT |

No publique `server/.env`. Las contraseñas no van en el repositorio.

## 3. Instalación en producción

1. Crear la base y un usuario MySQL dedicado.
2. Copiar el proyecto al servidor, `npm ci`, crear `server\.env` a partir de `server\.env.example`.
3. `npm run build`, luego `npm run db:migrate` y `npm run db:seed`.
4. Ejecutar la API como servicio de Windows. El directorio de trabajo es `server`.
5. Publicar `client\dist` y enviar `/api` a `http://localhost:4000`. Las rutas de la aplicación deben devolver `index.html`.
6. Poner `TRUST_PROXY=1` y habilitar HTTPS.
7. Configurar la conexión a SIRT si el servidor debe consultar corrales, permanencia, lotes y el botón **Traer de SIRT**.
8. Programar los respaldos (sección 8).

Actualizaciones: detener el servicio, reemplazar los archivos, `npm ci`, `npm run build`, `npm run db:migrate` e iniciar el servicio. `db:migrate` es idempotente.

En el equipo de desarrollo, `subir.bat` confirma y sube los cambios a `origin/master`, incluido el Excel `CIERRE-DIARIO-Drive-*.xlsx`. `traer.bat` trae esos cambios. Subir el código no reemplaza la base de datos del servidor ni la del equipo local.

## 4. Base de datos

| Tabla | Contenido |
| --- | --- |
| `jornadas` | Un registro por fecha: campos del cierre, estado (`BORRADOR` = En proceso, `CERRADO` = Confirmado), versión, confirmación y justificación |
| `apartados`, `tiempos_franja`, `paradas`, `novedades_bascula` | Detalle de cada jornada. La hora del apartado puede quedar vacía hasta que el operador la escriba |
| `franjas_horarias`, `tipos_parada` | Catálogos |
| `configuracion` | Parámetros con `vigente_desde` |
| `usuarios`, `roles`, `permisos`, `rol_permisos` | Seguridad. `usuarios.token_version` invalida sesiones |
| `auditoria` | Bitácora de cambios, ingresos, descargas y cierres |
| `importaciones`, `importacion_origenes` | Archivos históricos importados y procedencia de cada día |
| `migraciones_aplicadas` | Control de migraciones |

Un día sin registro en `jornadas` es **Pendiente**.

La base local de desarrollo y la base del servidor son independientes. Un día registrado en una no aparece en la otra.

## 5. Seguridad

- Contraseñas con bcrypt. Mínimo 8 caracteres, con letra y número. La contraseña temporal obliga al cambio en el primer ingreso.
- JWT con versión de token. Cambiar contraseña o rol, desactivar o restablecer invalida las sesiones anteriores.
- El cliente cierra la sesión tras 30 minutos sin actividad.
- 10 intentos fallidos por IP y usuario cada 15 minutos. 600 peticiones por minuto por IP.
- Cada ruta exige su permiso. Llenar un vacío exige `operacion.registrar`. Cambiar o borrar exige `operacion.editar`.
- Un día confirmado rechaza escrituras con `409 JORNADA_CERRADA`, salvo reapertura o `cierre.editar_confirmado`.
- El pool de SIRT registra el error si PostgreSQL cierra una conexión inactiva. Ese corte no debe tumbar la API.

## 6. Pantallas y permisos

| Pantalla | Permiso |
| --- | --- |
| Inicio, cierre, apartado, tiempos, paradas, novedades | Cualquier permiso de ver jornada |
| Corrales actuales, permanencia, lotes por pesar | Cualquier permiso de ver jornada |
| Indicadores | `indicadores.ver` |
| Historial | `historial.ver` |
| Reportes y exportación del inventario de corrales | `reportes.descargar` |
| Configuración, usuarios, auditoría | `configuracion.admin` |

La pantalla **Importar Excel** no está en el menú de esta versión. El módulo de importación sigue en la API y exige `configuracion.admin`.

## 7. Consultas a SIRT

| Consulta | Uso |
| --- | --- |
| Datos del día | **Traer de SIRT** en el cierre y el cierre automático. Completa solo campos vacíos |
| Planes de faena del día | **Traer de SIRT** en apartado. Inserta lotes nuevos en cava y actualiza la cantidad de los ya traídos. La hora la escribe el operador |
| Corrales actuales | Reses con corral activo. Muestra número de corral, propietario del ingreso y empresa de la res |
| Permanencia | Reses pesadas en pie, fuera de plan de faena, con 24 horas o más respecto de la fecha |
| Lotes por pesar | Lotes de ingreso de la fecha con reses sin peso en pie. Incluye sexo de la ficha, códigos y cuáles ya se pesaron |

**Lotes por pesar** se vuelve a consultar cada 10 segundos. Un lote sin códigos queda en el apartado **Sin código asignado**. Cuando SIRT asigna los códigos, el lote pasa al apartado de lotes con código.

## 8. API

Todas las rutas van bajo `/api` y, salvo salud e ingreso, exigen `Authorization: Bearer <token>`.

| Método y ruta | Permiso |
| --- | --- |
| `POST /auth/login`, `GET /auth/me`, `POST /auth/password` | — |
| `GET /jornadas/:fecha` y el detalle del día | Ver jornada o historial |
| `PUT` del cierre y de tiempos; alta de apartados y paradas | Registrar o editar |
| Novedades | `novedades.registrar` para crear; `operacion.editar` para cambiar o borrar |
| `POST /jornadas/:fecha/cerrar` y `/reabrir` | Confirmar o reabrir |
| `GET /jornadas/:fecha/sirt` y `POST /jornadas/:fecha/sirt/apartados` | Ver jornada; la escritura exige registrar o editar |
| `GET /sirt/corrales`, `/sirt/permanencia`, `/sirt/lotes-pesaje` | Ver jornada |
| `GET /sirt/corrales/exportar` | Descargar reportes |
| Indicadores, historial y reportes | El permiso de cada pantalla |
| Configuración, usuarios, roles y auditoría | Administrar |
| `GET /importacion`, `POST /importacion/analizar`, `POST /importacion/confirmar` | Administrar |

Los errores siguen el formato `{ codigo, mensaje, detalles? }`.

## 9. Importación del Excel histórico

El módulo `server/src/modulos/importacion/` lee el libro, reconoce las hojas por sus encabezados y confirma el análisis en una transacción.

- Los días que ya tienen información no se sobrescriben.
- Los días sin errores se importan confirmados. Los días con errores quedan en proceso.
- Los conflictos entre hojas se resuelven en el análisis.
- Cada día importado guarda el archivo y las hojas de origen.

La importación escribe solo en la base de la instalación donde se ejecuta.

## 10. Respaldos

Scripts en `scripts/respaldo/`:

| Script | Uso |
| --- | --- |
| `respaldar.ps1` | mysqldump completo, verificación, compresión y retención |
| `restaurar.ps1` | Restaura un respaldo después de pedir confirmación. Detenga la API antes |
| `programar-tarea.ps1` | Registra la tarea diaria en el Programador de tareas |

Copie los respaldos a otro equipo y pruebe una restauración en un ambiente de pruebas.

## 11. Pruebas

`npm test` ejecuta el motor de cálculo, la regresión contra el Excel histórico y las pruebas de integración de la API con un MySQL temporal.

`npm run typecheck` verifica los tres paquetes.

## 12. Integración con WorkColbeef

El portal puede abrir el aplicativo con la sesión ya iniciada. El ingreso local sigue disponible.

El portal redirige a `/auth/sso/workcolbeef?sso_code=…`. La API canjea el código, ubica al usuario local y emite la misma sesión JWT. El ingreso no crea usuarios.

El aprovisionamiento llega a `POST /api/internal/workcolbeef/users/sync` firmado con `WORKCOLBEEF_PROVISIONING_SECRET`. El rol debe ser un `roles.codigo` existente. Para desactivar el ingreso desde el portal, ponga `WORKCOLBEEF_SSO_ENABLED=false` y reinicie la API.
