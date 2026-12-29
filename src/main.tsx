import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './styles/fonts.css';
import './styles/global.css';
import './styles/app.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root is missing from index.html');

// No StrictMode: the WebGL scene, worker pool and file analysis must mount once.
createRoot(container).render(<App />);
