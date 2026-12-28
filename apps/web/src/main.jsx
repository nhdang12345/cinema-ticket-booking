import { createRoot, hydrateRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import AppProviders from './AppProviders.jsx';
import { queryClient } from './lib/query-client.js';
import { queryKeys } from './lib/query-keys.js';
import { loadMovieDetailRoutes, routes } from './router.jsx';
import './index.css';

async function start() {
  const container = document.getElementById('root');
  const initialState = document.getElementById('movie-detail-state');
  const state = initialState ? JSON.parse(initialState.textContent) : null;
  if (state) {
    queryClient.setQueryData(queryKeys.movies.detail(state.id), state.movie);
  }
  const router = createBrowserRouter(state ? await loadMovieDetailRoutes() : routes);
  const app = <AppProviders client={queryClient}><RouterProvider router={router} /></AppProviders>;
  if (state) {
    hydrateRoot(container, app);
  } else {
    createRoot(container).render(app);
  }
}

void start();
