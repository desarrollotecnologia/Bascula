# Manual general — Control Operativo de Báscula y Corrales

Este manual describe el aplicativo que reemplaza el libro de Excel «CIERRE DIARIO OPERACION BASCULA CORRALES». Sirve para cualquier persona que use el sistema. Los pasos propios de cada rol están en:

- [Manual del operador de báscula](manual-operador.md)
- [Manual del supervisor de corrales](manual-supervisor.md)
- [Manual del administrador](manual-administrador.md)

## 1. Para qué sirve

El aplicativo registra la operación diaria de báscula y corrales, consulta en SIRT la ocupación y el pesaje, calcula los indicadores y permite confirmar el cierre de cada día.

Con él se puede:

- diligenciar el cierre diario, el apartado de corrales, el control de tiempos, las paradas y las novedades de báscula;
- ver las reses que están en corrales, las que llevan 24 horas o más y los lotes que faltan por pesar;
- consultar indicadores, historial y reportes;
- administrar usuarios, metas y auditoría, si el rol lo permite.

## 2. Ingreso

1. Abra la dirección del aplicativo.
2. Escriba su usuario y su contraseña, y pulse **Ingresar**.
3. Si el administrador le asignó una contraseña temporal, el aplicativo le pide cambiarla antes de mostrar cualquier otra pantalla.
4. Si su ingreso está habilitado desde el portal, también puede usar **Ingresar desde WorkColbeef**.

La contraseña debe tener mínimo 8 caracteres, con al menos una letra y un número.

La sesión se cierra después de 30 minutos sin actividad. Mirar la pantalla no cuenta como actividad: si va a dejarla abierta en báscula, toque la pantalla o una tecla antes de que se cumplan los 30 minutos. Lo que no se haya guardado se pierde.

Después de 10 intentos fallidos con el mismo usuario hay que esperar 15 minutos.

El ícono de llave abre **Mi cuenta y contraseña**. Ahí puede ver sus datos y cambiar la contraseña. Al cambiarla se cierran las demás sesiones de su usuario.

## 3. Menú y fecha

El menú solo muestra las pantallas que su rol puede abrir. Arriba de las pantallas del día está la fecha de trabajo. Al cambiarla, las secciones del día usan esa misma fecha.

Estados de un día:

| Estado | Qué significa |
| --- | --- |
| Pendiente | El día no tiene ningún dato registrado |
| En proceso | Tiene datos y todavía se puede modificar |
| En proceso con inconsistencias | Tiene datos, pero hay una situación inusual que debe revisarse |
| Confirmado | El cierre quedó revisado y bloqueado |

A las 11:59 p. m., si el cierre automático está activo, el sistema intenta completar desde SIRT los campos vacíos del día y confirmarlo. Si falta un dato obligatorio, el día queda En proceso y hay que confirmarlo a mano.

## 4. Pantallas

### Inicio

Muestra el resumen del día seleccionado: pesados, apartados, velocidad, operatividad, tiempos y novedades. Desde aquí se entra a las secciones del día.

### Cierre diario

Equivale a la hoja de actividades del Excel: codificación inicial y final, pesados de ficho, pesados en pie, dinero en caja, animales con más de 24 h y de 48 h, pesados autorizados, total beneficio, cambios de pesos, minutos de calibración y observaciones.

- La codificación inicial se sugiere con la codificación final del día anterior más uno.
- Los pesados llegados se calculan como total menos ficho.
- **Traer de SIRT** llena los campos vacíos que SIRT conoce: codificación, pesados, animales de más de 24 h y de 48 h, y total beneficio. No reemplaza un valor que ya estaba guardado si su rol no puede editarlo.
- Los errores en rojo impiden confirmar. Las inconsistencias en amarillo permiten confirmar si se escribe una justificación de al menos 10 caracteres.
- **Enter** pasa al campo siguiente. Los cambios se guardan solos.

### Apartado de corrales

Registra la hora, los animales en caliente y en cava, y una observación. El total se calcula solo. La hora la escribe el operador: SIRT no entrega la hora de cierre del plan.

**Traer de SIRT** agrega los lotes del plan de faena de esa fecha que todavía no están registrados, con la cantidad en cava. Si el lote ya estaba, actualiza la cantidad. Pulsarlo otra vez no duplica el lote.

### Corrales actuales

Consulta en vivo las reses que SIRT tiene marcadas en un corral. Muestra el número del corral, el nombre, el tipo, el propietario del ingreso y la empresa de la res. Esos dos nombres pueden ser distintos; cuando lo son, la fila queda resaltada.

Se puede buscar, filtrar por corral y abrir un grupo para ver cada código. Quien puede descargar reportes también puede bajar este inventario en Excel o PDF.

### Lotes por pesar

Lista los lotes de ingreso de la fecha que todavía tienen reses sin peso en pie. Arriba van los lotes que ya tienen código. Abajo, en **Sin código asignado**, van los lotes a los que SIRT todavía no les asignó código.

En cada lote se ven los machos y las hembras que faltan por pesar. Cuando una res se pesa, su código queda marcado como pesado, con el sexo y el peso que registró SIRT. La lista se actualiza sola cada 10 segundos y muestra la hora de la última consulta.

### Permanencia en corrales

Lista las reses pesadas en pie que todavía no están en un plan de faena y llevan 24 horas o más en la fecha seleccionada. Separa las que van entre 24 y 48 horas de las que pasan de 48 horas. Muestra el código, el corral y los dos nombres de SIRT.

### Control de tiempos

Una fila por franja horaria: animales del día, animales pesados, minutos de pesaje, minutos de no pesaje y observaciones. El aplicativo calcula los totales, la velocidad y el cumplimiento frente a la meta. Una franja no puede sumar más minutos que su duración.

### Paradas operativas

Registra paradas de mantenimiento, corrales, animales de emergencia, beneficio u otros motivos, con hora de inicio, duración y observación.

### Novedades de báscula

Registra el seguimiento al pesaje: propietario, cuarentena, peso camionero, peso CBF, repesaje, número de animales y observaciones. Cada peso puede ser un valor, ND o NO. El aplicativo calcula la diferencia y el promedio por bovino, y alerta cuando se superan los límites configurados. Si la novedad es igual a otra del mismo día, pide confirmación antes de guardarla.

### Indicadores

Muestra los indicadores de un día, un mes o un periodo frente a las metas.

### Historial

Consulta el calendario por mes, año o rango. Cada día muestra los pesados y el estado. Al pulsar un día se abre su cierre.

### Reportes

Permite descargar 8 reportes en Excel o PDF para el rango elegido: cierre diario, consolidado mensual, control de tiempos, apartado de corrales, indicadores, novedades, paradas e informe general. La misma pantalla tiene vistas de resumen, detalle, paradas y diferencias de peso.

### Administración

Solo el administrador ve Configuración, Usuarios y roles, y Auditoría. El detalle está en el [manual del administrador](manual-administrador.md).

## 5. Confirmar y reabrir

1. Revise que no queden errores.
2. Pulse **Confirmar cierre**.
3. Si hay inconsistencias, escriba la justificación.
4. Confirme. El día queda bloqueado.

Para corregir un día confirmado, quien tenga permiso de reabrir usa **Reabrir jornada** y escribe el motivo. El administrador puede corregir un día confirmado sin reabrirlo; ese cambio queda en la auditoría.

Al final del día, **Historial de cambios** muestra quién cambió qué, cuándo, y el valor anterior y el nuevo.

## 6. Si un campo aparece bloqueado

Su rol no tiene permiso para ese cambio. Registrar permite llenar un dato vacío. Editar permite cambiar o borrar un dato que ya estaba guardado. Si no puede confirmar, descargar o administrar, pida el acceso al administrador.
