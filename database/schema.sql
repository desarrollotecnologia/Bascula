-- Control Operativo de Báscula y Corrales - Colbeef
-- MySQL 8.0+ (utf8mb4). Toda la información se organiza por fecha: no se crean tablas por mes.

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------------
-- Seguridad (reemplazable por WorkColbeef: ver server/src/auth)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codigo      VARCHAR(40)  NOT NULL UNIQUE,
  nombre      VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS permisos (
  codigo      VARCHAR(60)  NOT NULL PRIMARY KEY,
  descripcion VARCHAR(200) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS rol_permisos (
  rol_id         INT UNSIGNED NOT NULL,
  permiso_codigo VARCHAR(60)  NOT NULL,
  PRIMARY KEY (rol_id, permiso_codigo),
  CONSTRAINT fk_rp_rol FOREIGN KEY (rol_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_permiso FOREIGN KEY (permiso_codigo) REFERENCES permisos(codigo) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS usuarios (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario       VARCHAR(60)  NOT NULL UNIQUE,
  nombre        VARCHAR(150) NOT NULL,
  password_hash VARCHAR(100) NULL COMMENT 'NULL cuando la autenticación la provee WorkColbeef',
  external_id   VARCHAR(100) NULL UNIQUE COMMENT 'Identificador del usuario en WorkColbeef',
  rol_id        INT UNSIGNED NOT NULL,
  activo        TINYINT(1)   NOT NULL DEFAULT 1,
  token_version INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Se incrementa para invalidar las sesiones abiertas',
  debe_cambiar_password TINYINT(1) NOT NULL DEFAULT 0,
  ultimo_acceso DATETIME     NULL,
  creado_en     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_usuario_rol FOREIGN KEY (rol_id) REFERENCES roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Importaciones del Excel histórico (referencia al archivo y hoja de origen)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS importaciones (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  archivo       VARCHAR(255) NOT NULL,
  hash_sha256   CHAR(64)     NOT NULL,
  usuario_id    INT UNSIGNED NOT NULL,
  resumen       JSON         NOT NULL,
  creado_en     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_importacion_hash (hash_sha256),
  CONSTRAINT fk_importacion_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Catálogos
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS franjas_horarias (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  hora_inicio TIME         NOT NULL,
  hora_fin    TIME         NOT NULL,
  orden       SMALLINT     NOT NULL,
  activa      TINYINT(1)   NOT NULL DEFAULT 1,
  UNIQUE KEY uq_franja (hora_inicio, hora_fin)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS tipos_parada (
  codigo  VARCHAR(20)  NOT NULL PRIMARY KEY,
  nombre  VARCHAR(100) NOT NULL,
  orden   SMALLINT     NOT NULL,
  activo  TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Jornada (una fila por fecha) = cierre diario de operaciones
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jornadas (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  fecha               DATE          NOT NULL,
  estado              ENUM('BORRADOR','CERRADO') NOT NULL DEFAULT 'BORRADOR',
  version             INT UNSIGNED  NOT NULL DEFAULT 0 COMMENT 'Control de concurrencia optimista',

  cod_inicial         INT UNSIGNED  NULL,
  cod_final           INT UNSIGNED  NULL,
  pesados_ficho       INT UNSIGNED  NULL COMMENT 'Animales pesados de ficho (noche)',
  pesados_total       INT UNSIGNED  NULL COMMENT 'Total animales pesados en pie',
  pesados_llegados    INT GENERATED ALWAYS AS (CAST(pesados_total AS SIGNED) - CAST(pesados_ficho AS SIGNED)) STORED COMMENT 'Llegados durante el día = total - ficho',
  dinero_caja         DECIMAL(14,2) NULL,
  animales_mas_24h    INT UNSIGNED  NULL,
  animales_mas_48h    INT UNSIGNED  NULL,
  pesados_autorizados INT UNSIGNED  NULL,
  total_beneficio     INT UNSIGNED  NULL,
  cambios_pesos       INT UNSIGNED  NULL,
  minutos_calibracion SMALLINT UNSIGNED NULL COMMENT 'Tiempo de verificación o calibración (min)',
  observaciones       TEXT          NULL,
  justificacion_cierre TEXT         NULL COMMENT 'Obligatoria al confirmar con inconsistencias',
  campos_no_disponibles JSON        NULL COMMENT 'Campos que no existían en el formato del Excel importado',
  importacion_id      INT UNSIGNED  NULL,

  creado_por          INT UNSIGNED  NULL,
  actualizado_por     INT UNSIGNED  NULL,
  cerrado_por         INT UNSIGNED  NULL,
  cerrado_en          DATETIME      NULL,
  creado_en           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  UNIQUE KEY uq_jornada_fecha (fecha),
  KEY ix_jornada_estado (estado, fecha),
  CONSTRAINT chk_total_ficho CHECK (pesados_total IS NULL OR pesados_ficho IS NULL OR pesados_total >= pesados_ficho),
  CONSTRAINT fk_j_creado FOREIGN KEY (creado_por) REFERENCES usuarios(id),
  CONSTRAINT fk_j_actualizado FOREIGN KEY (actualizado_por) REFERENCES usuarios(id),
  CONSTRAINT fk_j_cerrado FOREIGN KEY (cerrado_por) REFERENCES usuarios(id),
  CONSTRAINT fk_j_importacion FOREIGN KEY (importacion_id) REFERENCES importaciones(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Hoja y celdas del Excel de las que proviene cada dato importado.
CREATE TABLE IF NOT EXISTS importacion_origenes (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  importacion_id INT UNSIGNED NOT NULL,
  jornada_id     INT UNSIGNED NOT NULL,
  modulo         VARCHAR(30)  NOT NULL COMMENT 'cierre | tiempos | paradas | novedades',
  hoja           VARCHAR(100) NOT NULL,
  referencia     VARCHAR(100) NOT NULL COMMENT 'Celdas de origen, p. ej. H36:H52',
  KEY ix_origen_jornada (jornada_id),
  CONSTRAINT fk_origen_importacion FOREIGN KEY (importacion_id) REFERENCES importaciones(id),
  CONSTRAINT fk_origen_jornada FOREIGN KEY (jornada_id) REFERENCES jornadas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Comportamiento de apartado de corrales (N registros por jornada)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS apartados (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  jornada_id  INT UNSIGNED NOT NULL,
  hora        TIME         NULL,
  caliente    INT UNSIGNED NOT NULL DEFAULT 0,
  cava        INT UNSIGNED NOT NULL DEFAULT 0,
  total       INT UNSIGNED GENERATED ALWAYS AS (caliente + cava) STORED,
  observacion VARCHAR(300) NULL,
  creado_por  INT UNSIGNED NULL,
  creado_en   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en DATETIME  NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_apartado_jornada (jornada_id, hora),
  CONSTRAINT fk_apartado_jornada FOREIGN KEY (jornada_id) REFERENCES jornadas(id) ON DELETE CASCADE,
  CONSTRAINT fk_apartado_usuario FOREIGN KEY (creado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Control de tiempos operativos (una fila por jornada y franja)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tiempos_franja (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  jornada_id         INT UNSIGNED NOT NULL,
  franja_id          INT UNSIGNED NOT NULL,
  animales_dia       INT UNSIGNED NULL,
  animales_pesados   INT UNSIGNED NULL,
  minutos_pesaje     SMALLINT UNSIGNED NULL,
  minutos_no_pesaje  SMALLINT UNSIGNED NULL,
  minutos_total      SMALLINT UNSIGNED GENERATED ALWAYS AS (IFNULL(minutos_pesaje,0) + IFNULL(minutos_no_pesaje,0)) STORED,
  observaciones      VARCHAR(300) NULL,
  actualizado_en     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tiempo (jornada_id, franja_id),
  CONSTRAINT fk_tiempo_jornada FOREIGN KEY (jornada_id) REFERENCES jornadas(id) ON DELETE CASCADE,
  CONSTRAINT fk_tiempo_franja FOREIGN KEY (franja_id) REFERENCES franjas_horarias(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Paradas operativas (eventos)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS paradas (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  jornada_id    INT UNSIGNED NOT NULL,
  tipo          VARCHAR(20)  NOT NULL,
  motivo        VARCHAR(200) NOT NULL,
  hora_inicio   TIME         NULL,
  duracion_min  SMALLINT UNSIGNED NOT NULL,
  observaciones VARCHAR(500) NULL,
  creado_por    INT UNSIGNED NULL,
  creado_en     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_parada_jornada (jornada_id, tipo),
  CONSTRAINT chk_parada_duracion CHECK (duracion_min > 0),
  CONSTRAINT fk_parada_jornada FOREIGN KEY (jornada_id) REFERENCES jornadas(id) ON DELETE CASCADE,
  CONSTRAINT fk_parada_tipo FOREIGN KEY (tipo) REFERENCES tipos_parada(codigo),
  CONSTRAINT fk_parada_usuario FOREIGN KEY (creado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Novedades de báscula (seguimiento a pesaje de básculas corrales)
-- Cada peso tiene un estado: VALOR (pesado), ND (no disponible), NO (no se realizó) o PENDIENTE.
-- Solo los pesos en estado VALOR participan en las diferencias: ND / NO / PENDIENTE nunca valen cero.
-- La diferencia principal (cuando hay camionero y repesaje) depende de la configuración y se calcula
-- en la aplicación (shared/src/novedades.ts).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS novedades_bascula (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  jornada_id        INT UNSIGNED NOT NULL,
  propietario       VARCHAR(120) NOT NULL,
  cuarentena        ENUM('SI','NO','ND') NULL COMMENT 'NULL = pendiente de registrar',
  camionero_estado  ENUM('VALOR','ND','NO','PENDIENTE') NOT NULL DEFAULT 'PENDIENTE',
  peso_camionero    INT UNSIGNED NULL,
  camionero_detalle VARCHAR(200) NULL COMMENT 'Parciales digitados, p. ej. 4533+2253',
  peso_cbf          INT UNSIGNED NOT NULL,
  cbf_detalle       VARCHAR(200) NULL,
  repesaje_estado   ENUM('VALOR','ND','NO','PENDIENTE') NOT NULL DEFAULT 'PENDIENTE',
  repesaje          INT UNSIGNED NULL,
  repesaje_detalle  VARCHAR(200) NULL,
  num_animales      SMALLINT UNSIGNED NOT NULL,
  dif_camionero_kg  INT GENERATED ALWAYS AS (CAST(peso_cbf AS SIGNED) - CAST(peso_camionero AS SIGNED)) STORED COMMENT 'CBF - camionero',
  dif_repesaje_kg   INT GENERATED ALWAYS AS (CAST(repesaje AS SIGNED) - CAST(peso_cbf AS SIGNED)) STORED COMMENT 'Repesaje - CBF',
  observaciones     VARCHAR(500) NULL,
  creado_por        INT UNSIGNED NULL,
  creado_en         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_novedad_jornada (jornada_id),
  KEY ix_novedad_propietario (propietario),
  CONSTRAINT chk_novedad_animales CHECK (num_animales > 0),
  CONSTRAINT chk_novedad_cbf CHECK (peso_cbf > 0),
  CONSTRAINT chk_novedad_camionero CHECK ((camionero_estado = 'VALOR') = (peso_camionero IS NOT NULL)),
  CONSTRAINT chk_novedad_repesaje CHECK ((repesaje_estado = 'VALOR') = (repesaje IS NOT NULL)),
  CONSTRAINT fk_novedad_jornada FOREIGN KEY (jornada_id) REFERENCES jornadas(id) ON DELETE CASCADE,
  CONSTRAINT fk_novedad_usuario FOREIGN KEY (creado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Configuración operativa (metas, fórmulas y límites) con vigencia por fecha.
-- El valor aplicable a un día es el de mayor vigente_desde <= fecha; si no hay ninguno se usa el
-- valor por defecto definido en shared/src/configuracion.ts. Cambiar una meta no altera días anteriores.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS configuracion (
  clave           VARCHAR(60)  NOT NULL,
  vigente_desde   DATE         NOT NULL,
  valor           JSON         NOT NULL COMMENT 'JSON null = parámetro desactivado',
  actualizado_por INT UNSIGNED NULL,
  actualizado_en  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (clave, vigente_desde),
  CONSTRAINT fk_config_usuario FOREIGN KEY (actualizado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Auditoría de cambios
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auditoria (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entidad      VARCHAR(40)  NOT NULL,
  entidad_id   INT UNSIGNED NULL,
  fecha_jornada DATE        NULL,
  accion       VARCHAR(30)  NOT NULL,
  usuario_id   INT UNSIGNED NULL,
  ip           VARCHAR(45)  NULL,
  detalle      JSON         NULL COMMENT '{ cambios: [{campo, antes, despues}], ...contexto }',
  creado_en    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_auditoria_fecha (fecha_jornada),
  KEY ix_auditoria_creado (creado_en),
  KEY ix_auditoria_usuario (usuario_id, creado_en),
  KEY ix_auditoria_entidad (entidad, entidad_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Control de migraciones posteriores a esta versión base (database/migraciones/*.sql).
CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
  archivo     VARCHAR(150) NOT NULL PRIMARY KEY,
  aplicada_en DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
