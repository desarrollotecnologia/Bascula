import type { KeyboardEvent } from 'react';

const SELECTOR_CAMPOS =
  'input:not([disabled]):not([readonly]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]):not([readonly])';

function enfocar(el: HTMLElement | null | undefined) {
  if (!el) return;
  el.focus();
  if (el instanceof HTMLInputElement) el.select();
}

/**
 * Enter avanza al siguiente campo y Shift+Enter retrocede.
 * Enter en un campo con `data-enviar`, o Ctrl+Enter en cualquiera, envía el formulario.
 */
export function navegarConEnter(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Enter' || e.altKey || e.nativeEvent.isComposing) return;
  const t = e.target as HTMLElement;
  if (!(t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement)) return;
  if (t instanceof HTMLTextAreaElement && !e.ctrlKey) return;

  e.preventDefault();
  if (e.ctrlKey || t.dataset.enviar !== undefined) {
    t.form?.requestSubmit();
    return;
  }
  const campos = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(SELECTOR_CAMPOS)).filter((c) => c.tabIndex >= 0);
  enfocar(campos[campos.indexOf(t) + (e.shiftKey ? -1 : 1)]);
}

/** Flechas arriba/abajo recorren la misma columna de una grilla (`data-fila` / `data-col`). */
export function navegarGrilla(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') {
    navegarConEnter(e);
    return;
  }
  const t = e.target as HTMLElement;
  const fila = Number(t.dataset.fila);
  if (!t.dataset.col || Number.isNaN(fila)) return;
  e.preventDefault();
  const destino = e.currentTarget.querySelector<HTMLElement>(
    `[data-fila="${fila + (e.key === 'ArrowDown' ? 1 : -1)}"][data-col="${t.dataset.col}"]`,
  );
  enfocar(destino);
}
