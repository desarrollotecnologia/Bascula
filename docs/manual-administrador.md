# Manual del administrador

Este manual es para el rol **Administrador**. Ese rol conserva todos los permisos. El uso diario de las pantallas está en el [manual general](manual-usuario.md).

## Qué puede hacer

El administrador puede registrar, editar, confirmar, reabrir, corregir un día confirmado, consultar, descargar reportes y administrar el aplicativo.

En el menú de Administración aparecen **Configuración**, **Usuarios y roles** y **Auditoría**.

## Usuarios

1. Abra **Usuarios y roles**.
2. Cree el usuario con nombre, rol y una contraseña temporal.
3. Entregue esa contraseña. En el primer ingreso el aplicativo obliga a cambiarla.
4. Si alguien olvida la contraseña, restablézcala. Vuelve a ser temporal y se cierran sus sesiones.
5. Para retirar el acceso, desactive el usuario. También se cierran sus sesiones.

Cambiar el rol de un usuario cierra las sesiones que tenga abiertas.

## Roles y permisos

Los roles iniciales son:

| Rol | Permisos iniciales |
| --- | --- |
| Operador de báscula | Registrar, editar, novedades, indicadores e historial |
| Supervisor de corrales | Los del operador, más confirmar cierre y descargar reportes |
| Administrador | Todos |

Puede crear un rol y marcar sus permisos. El rol Administrador siempre conserva todos los permisos. No se puede eliminar un rol que todavía tiene usuarios. Siempre debe quedar al menos un usuario activo que pueda administrar.

Permisos disponibles:

- Registrar operaciones: llenar datos vacíos del cierre, tiempos, apartados y paradas.
- Editar registros: cambiar o borrar datos ya guardados.
- Registrar novedades de báscula.
- Confirmar el cierre.
- Reabrir cierres confirmados.
- Editar días confirmados sin reabrirlos.
- Consultar indicadores.
- Ver el historial.
- Descargar reportes.
- Administrar configuración, usuarios y auditoría.

## Configuración

En **Configuración** se ajustan las metas y las fórmulas: meta de pesaje por hora, meta diaria, meta de operatividad, fórmula de operatividad, fórmula de cumplimiento, diferencia principal de novedades y límites de diferencia.

Cada valor tiene una fecha **vigente desde**. Los días anteriores conservan el valor que tenían. Los días desde esa fecha se recalculan con el valor nuevo.

## Días confirmados

Para corregir un día confirmado puede:

- **Reabrir jornada**, escribir el motivo y dejar que se corrija y se vuelva a confirmar; o
- editar el día sin reabrirlo. El día sigue confirmado, el cambio no puede dejar errores nuevos y la auditoría lo marca como hecho sobre un día confirmado.

## Auditoría

**Auditoría** muestra ingresos, intentos fallidos, cambios de datos, confirmaciones, reaperturas, descargas y cambios de usuarios o permisos. Se puede filtrar por fechas, usuario, módulo y día operativo. En cada cambio de un dato se ve el valor anterior y el nuevo.

## Cierre automático

Si Sistemas dejó activa la hora de cierre automático, a esa hora el aplicativo completa desde SIRT los campos vacíos del día y lo confirma si no falta ningún obligatorio. Si falta alguno, el día sigue En proceso y la auditoría registra que el cierre automático quedó pendiente.

## Consultas que dependen de SIRT

**Corrales actuales**, **Permanencia en corrales** y **Lotes por pesar** leen SIRT. Si SIRT no responde, esas pantallas muestran el error. **Lotes por pesar** conserva la última consulta que sí llegó y vuelve a intentar sola.

**Traer de SIRT** en el cierre y en el apartado también depende de esa conexión. No borra lo que el operador ya digitó.
