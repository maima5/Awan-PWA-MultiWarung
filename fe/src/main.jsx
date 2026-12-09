import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { WorkspaceProvider } from './components/Workspace.jsx'
import './styles/base.css'
import './styles/components.css'
import './styles/pages.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ErrorBoundary>
        <WorkspaceProvider>
          <App />
        </WorkspaceProvider>
      </ErrorBoundary>
    </BrowserRouter>
  </React.StrictMode>
)
