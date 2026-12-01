import { createRoot } from 'react-dom/client'
import App from './App'
import { ThemeProvider } from './theme/ThemeContext'
import './index.css'
import './styles/tokens.css'
import './styles/app.css'
import './styles/motion.css'
createRoot(document.getElementById('root')!).render(<ThemeProvider><App /></ThemeProvider>)
