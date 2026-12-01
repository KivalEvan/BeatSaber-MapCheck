import '../styles/global.scss';
import { render } from 'solid-js/web';
import { App } from './App.tsx';

const mount = document.getElementById('app');

if (!mount) {
   throw new Error('Solid application mount element was not found.');
}

const dispose = render(() => <App />, mount);
const handlePageHide = (event: PageTransitionEvent) => {
   if (event.persisted) return;
   window.removeEventListener('pagehide', handlePageHide);
   dispose();
};
window.addEventListener('pagehide', handlePageHide);
