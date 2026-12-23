import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { z } from 'zod';
import { App } from './App';
import { ApiError } from './api/cliente';
import { ProveedorSesion } from './auth/Sesion';
import { ProveedorAvisos } from './componentes/Avisos';
import { ProveedorConfirmar } from './componentes/Dialogo';
import { ProveedorFechaTrabajo } from './hooks/fechaTrabajo';
import './estilos.css';

z.config(z.locales.es());

const cliente = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (intentos, error) => !(error instanceof ApiError && error.estado >= 400 && error.estado < 500) && intentos < 2,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={cliente}>
      <BrowserRouter>
        <ProveedorAvisos>
          <ProveedorConfirmar>
            <ProveedorSesion>
              <ProveedorFechaTrabajo>
                <App />
              </ProveedorFechaTrabajo>
            </ProveedorSesion>
          </ProveedorConfirmar>
        </ProveedorAvisos>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
