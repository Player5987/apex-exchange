import React from 'react';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import AppShell from './components/layout/AppShell';
import './index.css';
import Placeholder from './pages/Placeholder';
import Trade from './pages/Trade';
import { ROUTES } from './routes';

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: ROUTES.map((r) => ({ path: r.path, element: r.path === '/trade' ? <Trade /> : <Placeholder title={r.label} /> })),
  },
]);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
);
