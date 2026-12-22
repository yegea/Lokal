// Older offline installations serve every known module from their existing
// cache. This new entry point upgrades that worker before loading any records.
const workers = navigator.serviceWorker;
const workerURL = new URL('../sw.js?access=2', import.meta.url);
const windowsVersion = document.documentElement.dataset.windowsVersion;
if (windowsVersion) {
  workerURL.searchParams.set('windows',windowsVersion);
  let stream;
  const connect = () => { stream ||= new EventSource('/windows-session'); };
  window.addEventListener('pagehide',()=>{stream?.close();stream=null;});
  window.addEventListener('pageshow',connect);
  connect();
}

async function upgradeBeforeOpening() {
  const running = workers?.controller;
  if (!running || running.scriptURL === workerURL.href) return;
  const status = document.querySelector('#app .boot p');
  status.textContent = 'Updating Lokal before opening your workspace…';
  const registration = await workers.register(workerURL);
  if (workers.controller?.scriptURL === workerURL.href) return;
  await new Promise((resolve,reject) => {
    const timeout = setTimeout(()=>finish(false),45000);
    function finish(ok) {
      clearTimeout(timeout);
      workers.removeEventListener('controllerchange',onChange);
      if (ok) resolve();
      else reject(Error('Lokal update incomplete.'));
    }
    function onChange() {
      if (workers.controller?.scriptURL === workerURL.href) finish(true);
    }
    workers.addEventListener('controllerchange',onChange);
    const worker = registration.installing || registration.waiting;
    if (worker) {
      const advance = () => {
        if (worker.state === 'installed') worker.postMessage({type:'SKIP_WAITING'});
        if (worker.state === 'redundant') finish(false);
      };
      worker.addEventListener('statechange',advance);
      advance();
    }
    onChange();
  });
}

try {
  await upgradeBeforeOpening();
} catch (error) {
  const status = document.querySelector('#app .boot p');
  status.textContent = 'Reconnect and retry the Lokal update. Your records are still on this device.';
  const retry = document.createElement('button');
  retry.className = 'btn primary';
  retry.textContent = 'Retry';
  retry.onclick = () => location.reload();
  status.after(retry);
  throw error;
}
await import('./app.js');
