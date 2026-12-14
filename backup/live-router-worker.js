// Copy of the live Cloudflare worker "dih-prod-directory" (dih-edge-router.js), saved Dec 13 2026 (Central).
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const directoryBase = normalizePath(env.DIRECTORY_BASE || "/directory");

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    const redirect = await resolveLegacyRedirect(url, env);
    if (redirect) {
      return Response.redirect(new URL(redirect, url.origin).toString(), 301);
    }

    if (url.pathname === "/sitemap.xml") {
      return serveKv(env, "/sitemap.xml", "application/xml; charset=utf-8", 3600);
    }
    if (url.pathname === "/sitemap-directory.xml") {
      return serveKv(env, "/sitemap-directory.xml", "application/xml; charset=utf-8", 3600);
    }
    if (url.pathname === "/llms.txt") {
      return serveKv(env, "/llms.txt", "text/plain; charset=utf-8", 3600);
    }
    if (url.pathname === directoryBase || url.pathname.startsWith(`${directoryBase}/`)) {
      return serveDirectory(url, env);
    }

    return fetch(request);
  },
};

async function resolveLegacyRedirect(url, env) {
  const path = normalizePath(url.pathname);
  const redirects = await getRedirects(env);
  if (!redirects) return null;

  if (redirects.exact && redirects.exact[path]) return redirects.exact[path];
  if (redirects.providerPaths && redirects.providerPaths[path]) return redirects.providerPaths[path];

  if (path === "/providers/listing") {
    const slug = cleanSlug(url.searchParams.get("slug"));
    return slug && redirects.providersBySlug ? redirects.providersBySlug[slug] || null : null;
  }

  const providerMatch = path.match(/^\/providers\/([^/]+)\/([^/]+)$/);
  if (providerMatch) {
    const slug = cleanSlug(providerMatch[2]);
    if (slug && redirects.providersBySlug && redirects.providersBySlug[slug]) {
      return redirects.providersBySlug[slug];
    }
  }

  const categoryMatch = path.match(/^\/providers\/([^/]+)$/);
  if (categoryMatch && redirects.categories) {
    return redirects.categories[cleanSlug(categoryMatch[1])] || null;
  }

  return null;
}

async function serveDirectory(url, env) {
  const key = normalizePath(safeDecode(url.pathname));
  const html = await env.DIRECTORY_PAGES.get(key, { type: "text" });
  if (html) {
    const type = contentType(key);
    const body = type.startsWith("text/html") ? await rewriteLegacyLinks(html, env) : html;
    return htmlResponse(body, type, 0, env);
  }

  if (!key.includes(".")) {
    const indexHtml = await env.DIRECTORY_PAGES.get(`${key}/index.html`, { type: "text" });
    if (indexHtml) return htmlResponse(await rewriteLegacyLinks(indexHtml, env), "text/html; charset=utf-8", 0, env);
  }

  return new Response("Not found", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...securityHeaders(env),
    },
  });
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function rewriteLegacyLinks(html, env) {
  html = html ? html.replace(/https?:\/\/tally\.so\/r\/(ZjlMJ5|GxLZzQ|ODL60M|0QOXPQ)/g, (m, id) => id === "0QOXPQ" ? "https://dialedinhealth.kit.com/39b0bb5dc1" : "https://dialedinhealth.kit.com/71cde178bd") : html;
  if (!html || html.indexOf("/providers/") === -1) return html;
  const r = await getRedirects(env);
  if (!r) return html;
  return html.replace(
    /(https?:\/\/(?:www\.)?dialedin\.health)?\/providers\/([a-z0-9-]+(?:\/[a-z0-9-]+)?)(?=["'#)\s<])/g,
    (match, host, rest) => {
      const p = `/providers/${rest}`;
      const t =
        (r.exact && r.exact[p]) ||
        (r.providerPaths && r.providerPaths[p]) ||
        (rest.indexOf("/") === -1 && r.categories && r.categories[rest]) ||
        null;
      if (!t) return match;
      if (/^https?:\/\//.test(t)) return t;
      return host ? `https://www.dialedin.health${t}` : t;
    }
  );
}

async function serveKv(env, key, type, maxAge) {
  const value = await env.DIRECTORY_PAGES.get(key, { type: "text" });
  if (!value) {
    return new Response("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", ...securityHeaders(env) },
    });
  }
  return htmlResponse(value, type, maxAge, env);
}

async function getRedirects(env) {
  try {
    return await env.DIRECTORY_PAGES.get("redirects", { type: "json" });
  } catch {
    return null;
  }
}

function htmlResponse(body, type, maxAge, env) {
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": type,
      "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}, must-revalidate`,
      ...securityHeaders(env),
      ...corsHeaders(),
    },
  });
}

function contentType(path) {
  if (path.endsWith(".css")) return "text/css; charset=utf-8";
  if (path.endsWith(".xml")) return "application/xml; charset=utf-8";
  if (path.endsWith(".txt")) return "text/plain; charset=utf-8";
  if (path.endsWith(".json")) return "application/json; charset=utf-8";
  return "text/html; charset=utf-8";
}

function normalizePath(value) {
  const path = `/${String(value || "").replace(/^\/+|\/+$/g, "")}`;
  return path === "/" ? "/" : path;
}

function cleanSlug(value) {
  return String(value || "").trim().toLowerCase().replace(/^\/+|\/+$/g, "");
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

function securityHeaders(env) {
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
  if (env && env.STAGING_NOINDEX === "true") {
    headers["X-Robots-Tag"] = "noindex, nofollow";
  }
  return headers;
}
