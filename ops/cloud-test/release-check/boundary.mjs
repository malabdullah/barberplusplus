// Judges every request before it leaves the browser. Redirects are never
// followed: the hop is refused here, so its target receives no request.
export function createBoundary({ judge, onRefused, onProblem, onResponse }) {
  return async route => {
    const request = route.request();
    if (!/^https?:/.test(request.url())) return route.continue();
    try {
      const verdict = judge(request);
      if (!verdict.allowed) { onRefused(verdict); return await route.abort('blockedbyclient'); }
      let response;
      try { response = await route.fetch({ maxRedirects: 0, timeout: 30000 }); }
      catch (error) { onProblem(`request failed: ${error.message.split('\n')[0]}`); return await route.abort('failed'); }
      const status = response.status();
      if (status >= 300 && status < 400 && status !== 304) { onProblem('redirect refused'); return await route.abort('blockedbyclient'); }
      await onResponse(request, response);
      return await route.fulfill({ response });
    } catch (error) {
      // The page may close while a request is in flight; nothing was forwarded.
      if (!/closed|already handled/i.test(error.message)) onProblem(`boundary: ${error.message.split('\n')[0]}`);
      return undefined;
    }
  };
}
