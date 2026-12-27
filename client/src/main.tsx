import { createRoot } from 'react-dom/client'
import { App } from './ui/app.tsx'
import './ui/style.css'
import './ui/atlas.css'

createRoot(document.getElementById('root')!).render(<App />)
