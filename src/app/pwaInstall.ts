import { createSignal } from 'solid-js';

interface BeforeInstallPromptEvent extends Event {
   prompt(): Promise<void>;
   readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

export type PwaInstallState = 'unavailable' | 'available' | 'installing' | 'installed';

const [pwaInstallState, setPwaInstallState] = createSignal<PwaInstallState>('unavailable');
let installPrompt: BeforeInstallPromptEvent | null = null;

export { pwaInstallState };

export function capturePwaInstallPrompt(event: Event): void {
   event.preventDefault();
   installPrompt = event as BeforeInstallPromptEvent;
   setPwaInstallState('available');
}

export function markPwaInstalled(): void {
   installPrompt = null;
   setPwaInstallState('installed');
}

export async function requestPwaInstall(): Promise<'accepted' | 'dismissed'> {
   const prompt = installPrompt;
   if (!prompt) throw new Error('App installation is unavailable.');

   installPrompt = null;
   setPwaInstallState('installing');
   try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setPwaInstallState(choice.outcome === 'accepted' ? 'installed' : 'unavailable');
      return choice.outcome;
   } catch (error) {
      setPwaInstallState('unavailable');
      throw error;
   }
}
