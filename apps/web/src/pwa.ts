interface Registrar {
  serviceWorker?: { register(url: string): Promise<unknown> };
}
interface LoadTarget {
  addEventListener(type: 'load', listener: () => void): void;
}

/** Installs the offline worker after the game has loaded, so it never competes with startup. */
export function registerServiceWorker(nav: Registrar, target: LoadTarget, base: string): void {
  const worker = nav.serviceWorker;
  if (!worker) return;
  target.addEventListener('load', () => {
    // Without a worker the game still plays online; there is nothing to recover.
    worker.register(`${base}sw.js`).catch(() => undefined);
  });
}
