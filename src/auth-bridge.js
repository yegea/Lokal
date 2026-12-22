try { await window.msalRedirectBridge.broadcastResponseToMainFrame(); } catch { document.querySelector('p').textContent='Close this window and select Connect again.'; }
