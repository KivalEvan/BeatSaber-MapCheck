import '../styles/global.scss';
import { render } from '@solidjs/web';
import { App } from './App.tsx';

const mount = document.getElementById('app');

if (!mount) {
   throw new Error('Solid application mount element was not found.');
}

const dispose = render(() => <App />, mount);
function handlePageHide(event: PageTransitionEvent) {
   if (event.persisted) return;
   window.removeEventListener('pagehide', handlePageHide);
   dispose();
}
window.addEventListener('pagehide', handlePageHide);
