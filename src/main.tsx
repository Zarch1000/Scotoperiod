import '@fontsource-variable/fraunces/opsz.css';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {connect} from './light/bridge';
import './index.css';

connect().then((start) => createRoot(document.getElementById('root')!).render(<App start={start} />));
