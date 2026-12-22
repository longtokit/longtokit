// Read a fetch Response as JSON without crashing on a non-JSON body.
// Hosting platforms answer timeouts and crashes with a plain-text or HTML page ("An error occurred…"),
// which r.json() turns into "Unexpected token 'A'…". Here that becomes { error: "<readable message>" }.
export async function readJson<T = Record<string, unknown>>(r: Response): Promise<T & { error?: string }> {
  const text = await r.text();
  try {
    return (text ? JSON.parse(text) : {}) as T & { error?: string };
  } catch {
    const msg =
      r.status === 504 || /timeout|timed out/i.test(text)
        ? "The server took too long to answer. Try again in a few seconds."
        : r.status >= 500
          ? `The server had a problem (${r.status}). Try again in a few seconds.`
          : `Unexpected answer from the server (${r.status}).`;
    return { error: msg } as T & { error?: string };
  }
}
