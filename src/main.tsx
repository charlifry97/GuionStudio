import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './mobile.css';
import {installDeviceClass} from './lib/device';
import {installMobileDrawers} from './lib/mobileDrawers';
import {installMobilePopovers} from './lib/mobilePopovers';
import {installMobileChrome} from './lib/mobileChrome';

// Móvil, tablet o escritorio: ajusta la interfaz antes de pintarla
installDeviceClass();

createRoot(document.getElementById('root')!).render(<App />);
installMobileDrawers();
installMobilePopovers();
installMobileChrome();
