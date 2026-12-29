# Control Operativo de Báscula y Corrales — Colbeef

Aplicativo web que reemplaza el libro de Excel «CIERRE DIARIO OPERACION BASCULA CORRALES». Registra el cierre diario, el apartado de corrales, el control de tiempos, las paradas y las novedades de báscula. Consulta en SIRT los corrales actuales, la permanencia y los lotes por pesar. Calcula los indicadores, confirma cada día y genera reportes en Excel y PDF.

La base de cada instalación es independiente. Lo registrado en el equipo local no aparece solo en el servidor, y lo registrado en el servidor no aparece solo en el equipo local.

## Manuales

| Documento | Para quién |
| --- | --- |
| [Manual general](docs/manual-usuario.md) | Cualquier persona que use el aplicativo |
| [Manual del operador de báscula](docs/manual-operador.md) | Rol inicial Operador |
| [Manual del supervisor de corrales](docs/manual-supervisor.md) | Rol inicial Supervisor |
| [Manual del administrador](docs/manual-administrador.md) | Rol Administrador |
| [Documentación técnica](docs/documentacion-tecnica.md) | Sistemas: instalación, arquitectura, SIRT, respaldos y pruebas |

## Qué incluye

- Cierre diario con guardado automático, datos traídos de SIRT y confirmación del día.
- Apartado de corrales. La hora la escribe el operador; **Traer de SIRT** carga los lotes del plan de faena.
- Control de tiempos por franja, paradas operativas y novedades de báscula.
- Corrales actuales, con número de corral, propietario del ingreso y empresa de la res.
- Lotes por pesar, con machos, hembras, códigos y marca de las reses ya pesadas.
- Permanencia de reses con 24 horas o más.
- Indicadores, historial y 8 reportes.
- Usuarios, roles, metas con vigencia por fecha y auditoría.
- Ingreso local y, si está configurado, ingreso desde WorkColbeef.

## Requisitos

- Node.js 20 o superior y npm 10.
- MySQL 8, o una base temporal de desarrollo.
- Conexión de solo lectura a SIRT si se van a usar las consultas de corrales, permanencia, lotes y **Traer de SIRT**.

## Puesta en marcha (desarrollo)

```powershell
npm install
copy server\.env.example server\.env

# Si el equipo no tiene MySQL: base temporal en 127.0.0.1:3307
cd server; npx tsx scripts/bd-desarrollo.ts

npm run db:migrate
npm run db:seed
npm run dev:server
npm run dev:client
```

La API queda en `http://localhost:4000` y la aplicación en `http://localhost:5174`. Ajuste en `server\.env` la base, el secreto de sesión, el administrador inicial y, si aplica, la conexión a SIRT. No suba ese archivo al repositorio.

## Subir y traer cambios

| Archivo | Qué hace |
| --- | --- |
| `subir.bat` | Confirma los cambios, incluye el Excel `CIERRE-DIARIO-Drive-*.xlsx` y los sube a GitHub |
| `traer.bat` | Trae a este equipo los cambios que ya están en GitHub |

Deje en la carpeta un solo Excel del cierre diario. El `.bat` se detiene si no lo encuentra o si hay varios.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas del cálculo y de la API |
| `npm run typecheck` | Verificación de tipos |
| `npm run build` | Compila la API y la aplicación web |
| `npm run db:migrate` | Aplica esquema, migraciones y catálogos |
| `npm run db:seed` | Crea o restablece el administrador inicial |

## Estructura

```
shared/    Tipos, validación, catálogos y motor de cálculo
server/    API REST, permisos, auditoría, reportes y consultas a SIRT
client/    Aplicación web
database/  Esquema y datos base
scripts/   Respaldos y restauración
docs/      Manuales y documentación técnica
```
