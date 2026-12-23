# Control Operativo de Báscula y Corrales — Colbeef

Aplicativo web que reemplaza el libro de Excel «CIERRE DIARIO OPERACION BASCULA CORRALES». Registra el cierre diario,
el apartado de corrales, el control de tiempos por franja, las paradas y las novedades de báscula; calcula los
indicadores, controla la confirmación de cada día y genera los reportes en Excel y PDF.

| Documento | Para quién |
| --- | --- |
| [Manual de usuario](docs/manual-usuario.md) | Operadores, supervisores y administradores |
| [Documentación técnica](docs/documentacion-tecnica.md) | Sistemas: instalación, arquitectura, respaldos, pruebas |

## Requisitos

- Node.js 20 o superior y npm 10.
- MySQL 8 (o MariaDB 10.6+) para producción.
- Windows Server o Windows 10/11 para los scripts de respaldo (PowerShell 5.1).

## Puesta en marcha (desarrollo)

```powershell
npm install
copy server\.env.example server\.env      # ajustar DB_*, JWT_SECRET y ADMIN_PASSWORD

# Si el equipo no tiene MySQL: base temporal en 127.0.0.1:3307 (usuario root sin contraseña, base «corrales»).
cd server; npx tsx scripts/bd-desarrollo.ts   # dejar abierta esta terminal

npm run db:migrate       # crea tablas y datos base
npm run db:seed          # crea el usuario administrador (ADMIN_USUARIO / ADMIN_PASSWORD)
npm run dev:server       # API en http://localhost:4000
npm run dev:client       # aplicación en http://localhost:5174
```

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas del motor de cálculo (contra el Excel histórico) y pruebas de integración de la API con una base MySQL temporal |
| `npm run typecheck` | Verificación de tipos de los tres paquetes |
| `npm run build` | Compila la API (`server/dist`) y la aplicación web (`client/dist`) |
| `npm run db:migrate` | Aplica el esquema, las migraciones pendientes y los catálogos |
| `npm run db:seed` | Crea o restablece el usuario administrador inicial |

## Estructura

```
shared/    Tipos, esquemas de validación, catálogos y motor de cálculo (compartido por API y cliente)
server/    API REST (Express + MySQL): autenticación, permisos, auditoría, reportes, importación
client/    Aplicación web (React + Vite)
database/  schema.sql y seed.sql
scripts/   respaldo/: respaldo, restauración y tarea programada de Windows
docs/      Manual de usuario y documentación técnica
```
