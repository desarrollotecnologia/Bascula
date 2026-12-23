-- Permite dejar la hora del apartado vacía al importar lotes desde SIRT,
-- para que el operador digite manualmente la hora de finalización del plan.
ALTER TABLE apartados MODIFY COLUMN hora TIME NULL;
