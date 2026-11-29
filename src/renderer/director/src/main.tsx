import React from 'react'
import ReactDOM from 'react-dom/client'
// Control Center styles (buttons, sections, modals) come along via theme.css.
import '../../../shared/theme.css'
import './director.css'
import App from './App'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
