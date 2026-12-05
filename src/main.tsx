import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/chakra-petch/latin-400.css'
import '@fontsource/chakra-petch/latin-600.css'
import '@fontsource/chakra-petch/latin-700.css'
import '@fontsource/russo-one/latin-400.css'
import './style.css'
import { App } from './app'
createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>)
if(import.meta.env.PROD&&location.protocol.startsWith('http')&&'serviceWorker' in navigator){
  addEventListener('load',()=>{void navigator.serviceWorker.register('./sw.js').catch(()=>{})},{once:true})
}
