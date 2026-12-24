# Manual de usuario — Control Operativo de Báscula y Corrales

Este manual explica cómo registrar y consultar la operación diaria de báscula y corrales en el aplicativo que
reemplaza el libro de Excel «CIERRE DIARIO OPERACION BASCULA CORRALES».

## 1. Ingreso y sesión

- Ingrese con el usuario y la contraseña que le entregó el administrador.
- **Primer ingreso:** la contraseña asignada por el administrador es temporal. El aplicativo le pedirá cambiarla antes
  de mostrar cualquier otra pantalla.
- **Política de contraseñas:** mínimo 8 caracteres, con al menos una letra y un número.
- **Cierre por inactividad:** tras 30 minutos sin actividad la sesión se cierra en todas las pestañas abiertas.
  Lo que no se guardó se pierde, así que guarde antes de retirarse del equipo.
- **Intentos fallidos:** después de 10 intentos fallidos con el mismo usuario hay que esperar 15 minutos.
- **Mi cuenta** (ícono de llave en la parte superior): muestra sus datos y permisos, y permite cambiar su contraseña.
  Al cambiarla, las demás sesiones abiertas con su usuario se cierran.

## 2. Permisos

Cada usuario tiene un rol, y cada rol tiene una combinación de estos 10 permisos independientes. El menú solo muestra
lo que su rol permite.

| Permiso | Permite |
| --- | --- |
| Registrar operaciones | Diligenciar datos **vacíos** del cierre, tiempos, apartados y paradas |
| Editar registros | **Cambiar o borrar** datos ya guardados |
| Registrar novedades | Registrar novedades de báscula |
| Confirmar cierre | Confirmar el cierre diario |
| Reabrir cierres | Reabrir un día confirmado |
| Editar días confirmados | Corregir los datos de un día confirmado sin reabrirlo (queda en la auditoría) |
| Consultar indicadores | Pantalla de indicadores |
| Visualizar historial | Consultar días anteriores, por día, mes, año o rango |
| Descargar reportes | Los 8 reportes en Excel y PDF |
| Administrar | Configuración, usuarios y roles, importación del Excel y auditoría |

Roles iniciales:

- **Operador:** registrar, editar, novedades, indicadores e historial.
- **Supervisor:** lo mismo que el operador, más confirmar cierre y descargar reportes.
- **Administrador:** todos los permisos.

Si un campo aparece bloqueado, su rol no tiene el permiso necesario para ese cambio. Por ejemplo, un usuario que solo
puede registrar no puede modificar un valor que ya fue guardado.

## 3. Estados de un día

| Estado | Significado |
| --- | --- |
| **Pendiente** | El día no tiene ningún dato registrado |
| **En proceso** | Tiene datos y todavía se puede modificar |
| **Confirmado** | El cierre fue revisado y confirmado: queda bloqueado. Para corregirlo hay que reabrirlo, salvo quien tenga «Editar días confirmados» |

Todos los días a las 11:59 p. m. el sistema intenta confirmar el día: llena desde SIRT los campos vacíos que SIRT
conoce y lo confirma si no falta ningún dato obligatorio. Si falta alguno (por ejemplo, dinero en caja), el día queda
En proceso y debe confirmarse manualmente.

## 4. Operación del día

Seleccione la fecha en la parte superior. El menú «Operación del día» tiene cinco secciones; el número junto a cada una
indica registros o pendientes.

### 4.1 Cierre diario

Equivale a la hoja de actividades diarias del Excel: codificación inicial y final, pesados de ficho, pesados en pie
total, dinero en caja, animales con más de 24 h y de 48 h, pesados autorizados, total beneficio, cambios de pesos,
minutos de calibración y observaciones.

- La **codificación inicial** se sugiere a partir de la codificación final del día anterior más uno.
- El aplicativo calcula automáticamente los pesados llegados (total − ficho), el rango de codificación
  (final − inicial + 1) y los indicadores del día.
- **Errores (rojo):** campos obligatorios vacíos o datos imposibles, como un total en pie menor que los de ficho.
  Impiden confirmar.
- **Inconsistencias (amarillo):** situaciones posibles pero inusuales, por ejemplo que el rango de codificación no
  coincida con el total pesado o que la codificación inicial no siga al día anterior. Permiten confirmar si se escribe
  una justificación.
- En los días importados del Excel, los campos que no existían en el formato de origen se marcan
  «No existía en el Excel de origen» y no se exigen.

### 4.2 Apartado de corrales

Registros de hora, animales en caliente y en cava, con su observación. El total del día se calcula solo.

### 4.3 Control de tiempos

Una fila por franja horaria con animales del día, animales pesados, minutos de pesaje, minutos de no pesaje y
observaciones. El aplicativo calcula los totales, los animales por minuto, la velocidad por hora y el cumplimiento
frente a la meta. Ninguna franja puede sumar más minutos que su duración.

### 4.4 Paradas operativas

Paradas con tipo (mantenimiento, corrales, animales de emergencia, beneficio, otros), motivo, hora de inicio, duración
y observaciones.

### 4.5 Novedades de báscula

Seguimiento al pesaje de básculas de corrales: propietario, cuarentena, peso camionero, peso CBF, repesaje, número de
animales y observaciones. Cada peso puede ser un valor, «ND» (no disponible) o «NO» (no aplica). El aplicativo calcula
la diferencia en kg y el promedio por bovino, y alerta cuando se superan los límites configurados. Si registra una
novedad igual a otra del mismo día, el aplicativo le pide confirmar antes de guardarla.

### 4.6 Confirmar el cierre

1. Pulse **Confirmar cierre**. Se muestra un resumen del día: totales, indicadores, errores e inconsistencias.
2. Si hay errores, corríjalos primero.
3. Si hay inconsistencias, escriba una justificación de al menos 10 caracteres.
4. Confirme. El día queda **Confirmado** y bloqueado; la justificación se muestra en la parte superior del día.

Para corregir un día confirmado, un usuario con permiso de reabrir pulsa **Reabrir jornada** y escribe el motivo.

### 4.7 Historial de cambios del día

Al final de cada día, «Historial de cambios» muestra quién cambió qué, cuándo, y el valor anterior y el nuevo.

## 5. Análisis

- **Inicio:** resumen del día seleccionado y gráficos de tendencia.
- **Indicadores:** indicadores de un día, mes o periodo frente a las metas.
- **Historial:** consulta por **día**, **mes**, **año** o **rango** de fechas (hasta 400 días). Muestra el estado de
  cada día; al pulsar un día se abre su detalle.
- **Reportes:** 8 reportes, cada uno descargable en Excel y en PDF para el rango de fechas elegido.

| Reporte | Contenido |
| --- | --- |
| Cierre diario de operaciones | Actividades del cierre por día. Con un solo día incluye todo el detalle |
| Consolidado mensual | Totales e indicadores de cada mes, con columna TOTAL |
| Control de tiempos operativos | Pesaje por día y comportamiento por franja horaria |
| Comportamiento de apartado de corrales | Registros de apartado y resumen por día |
| Indicadores operativos | Indicadores diarios y del periodo frente a las metas |
| Novedades de báscula | Pesos, diferencias y promedio por bovino |
| Control de paradas | Paradas por tipo y motivo |
| Informe general de operaciones | Resumen ejecutivo del periodo y días por atender |

## 6. Administración

### 6.1 Configuración

Metas e indicadores: meta de pesaje por hora, meta diaria, meta de operatividad, fórmula de operatividad, fórmula de
cumplimiento, diferencia principal de novedades y límites de diferencia. Cada valor tiene una fecha **vigente desde**:
los días anteriores conservan el valor que tenían, y los posteriores se recalculan con el nuevo.

### 6.2 Usuarios y roles

- Crear usuarios con una contraseña temporal; el usuario debe cambiarla al ingresar.
- Editar nombre y rol, o desactivar un usuario. Cambiar el rol o desactivar cierra sus sesiones abiertas.
- Restablecer la contraseña, que vuelve a ser temporal.
- Crear roles, marcar sus permisos en la matriz y eliminar roles sin usuarios. El rol Administrador siempre conserva
  todos los permisos, y siempre debe quedar al menos un usuario activo que pueda administrar.

### 6.3 Importar Excel

Carga los datos históricos del libro de Excel. Se usa una sola vez por archivo.

1. Seleccione el archivo `.xlsx`. El aplicativo lo **analiza sin guardar nada** y muestra:
   - las hojas reconocidas: cierre diario, control de tiempos, novedades, plantillas sin datos o no reconocidas;
   - los días que se importarán y con qué estado: **Confirmado** si no tienen errores, **En proceso** si los tienen.
     Los días con inconsistencias históricas pero sin errores se confirman con la justificación automática
     «Inconsistencia histórica importada del Excel; no se modificó.»;
   - los **conflictos**: el mismo día con valores distintos en dos hojas. Elija qué hoja usar o «Ninguna»;
   - el reporte de validación con cada error y advertencia, su hoja y su celda.
2. Puede desmarcar hojas para excluirlas; el análisis se repite.
3. Los días que ya existen en el aplicativo **no se sobrescriben**.
4. Pulse **Confirmar importación**. Cada día importado indica el archivo y las hojas de las que proviene.

Reglas acordadas: los apartados sin fecha no se importan, y las novedades con errores tampoco. Si el mismo archivo ya
se importó antes, el aplicativo lo advierte.

### 6.4 Auditoría

Consulta de todos los eventos: creación, modificación y eliminación con el valor anterior y el nuevo, confirmaciones,
reaperturas, importaciones, descargas de reportes, ingresos e intentos fallidos, y cambios de contraseña y de
permisos. Se puede filtrar por fechas, usuario, módulo y día operativo.

## 7. Del Excel al aplicativo

| Proceso en el Excel | Dónde se hace ahora |
| --- | --- |
| Diligenciar la columna del día en la hoja de actividades (OP.CORRALES) | Operación del día › Cierre diario |
| Tabla «Comportamiento apartado corrales» | Operación del día › Apartado de corrales |
| Hoja de control de tiempos por franja (CTO / TAP) | Operación del día › Control de tiempos |
| Filas de paradas (mantenimiento, corrales, emergencia, beneficio, otros) | Operación del día › Paradas operativas |
| Hoja «Seguimiento a pesaje básculas» (novedades) | Operación del día › Novedades de báscula |
| Fórmulas de totales, velocidad, operatividad, cumplimiento y diferencias | Cálculo automático (Indicadores y cada sección) |
| Columna TOTAL y totales mensuales | Reportes › Consolidado mensual, Indicadores e Historial › Mes |
| Copiar la hoja del mes anterior y cambiar las fechas | No es necesario: cada fecha existe por sí sola |
| Buscar un día o un mes anterior | Historial (día, mes, año o rango) |
| Imprimir o enviar el libro | Reportes en Excel o PDF |
| Proteger celdas o revisar quién cambió algo | Confirmación del cierre, permisos y auditoría |
| Ajustar metas en las fórmulas | Administración › Configuración (con vigencia por fecha) |
| Guardar copias del archivo | Respaldo automático diario de la base de datos (lo gestiona Sistemas) |
