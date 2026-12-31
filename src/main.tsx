import '@fontsource-variable/saira/index.css'
import '@fontsource/saira-stencil-one/index.css'
import './index.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { Layout } from './components/Layout'
import { unlockSound } from './lib/sounds'
import { isConnected } from './lib/supabase'
import { ContactsPage } from './pages/ContactsPage'
import { CrashPage, NotFoundPage } from './pages/ErrorPages'
import { KeypadPage } from './pages/KeypadPage'
import { LogPage } from './pages/LogPage'
import { MePage } from './pages/MePage'
import { PersonPage } from './pages/PersonPage'
import { usePhone } from './store/phone'

unlockSound()
if (isConnected) void usePhone.getState().boot()

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <CrashPage />,
    children: [
      { path: '/', element: <KeypadPage /> },
      { path: '/contacts', element: <ContactsPage /> },
      { path: '/log', element: <LogPage /> },
      { path: '/me', element: <MePage /> },
      { path: '/call/:number', element: <PersonPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
