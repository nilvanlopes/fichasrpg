const renewalTimeoutMs = 8_000;
let activeRenewal;

function startUrl(destination) {
  const url = new URL("/outpost.goauthentik.io/start", window.location.origin);
  url.searchParams.set("rd", destination);
  return url.href;
}

export function sessionLoginUrl(destination = window.location.href) {
  return startUrl(destination);
}

export function renewSession() {
  if (activeRenewal) return activeRenewal;

  activeRenewal = new Promise(resolve => {
    const frame = document.createElement("iframe");
    let settled = false;
    const timeout = window.setTimeout(() => finish(null), renewalTimeoutMs);

    const finish = user => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      frame.onload = null;
      frame.onerror = null;
      frame.remove();
      resolve(user);
    };

    frame.setAttribute("title", "Verificação de sessão");
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.style.display = "none";
    frame.onload = async () => {
      if (settled) return;
      let finalUrl;
      try {
        finalUrl = new URL(frame.contentWindow.location.href);
      } catch {
        finish(null);
        return;
      }

      if (finalUrl.origin !== window.location.origin || finalUrl.pathname !== "/api/session") {
        finish(null);
        return;
      }

      try {
        const response = await fetch("/api/session", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          redirect: "manual",
          headers: { Accept: "application/json" },
        });
        if (!response.ok || response.type === "opaqueredirect") {
          finish(null);
          return;
        }
        const data = await response.json();
        finish(data?.user ?? null);
      } catch {
        finish(null);
      }
    };
    frame.onerror = () => finish(null);

    frame.src = startUrl(new URL("/api/session", window.location.origin).href);
    document.body.appendChild(frame);
  }).finally(() => {
    activeRenewal = undefined;
  });

  return activeRenewal;
}
