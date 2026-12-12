import { mkdir, readFile, writeFile } from "node:fs/promises";
import { SEO, urlFor } from "../src/data/seoRoutes.js";
import { NAV_LINKS } from "../src/components/layout/navData.js";

const dist = new URL("../dist/", import.meta.url);
const template = await readFile(new URL("index.html", dist), "utf8");

const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function swap(html, pattern, replacement, label) {
  if (!pattern.test(html)) {
    throw new Error(`prerender-meta: could not find ${label} in dist/index.html`);
  }
  return html.replace(pattern, replacement);
}

// Each page also gets its own text and links in the HTML itself, so crawlers have
// something to read before any JavaScript runs. React replaces it when it mounts.
// The data comes from the feed written by export-agent-knowledge.mjs (prebuild).
const feed = JSON.parse(await readFile(new URL("agent-knowledge.json", dist), "utf8"));

const h2 = (text) => `<h2>${esc(text)}</h2>`;
const p = (text) => `<p>${esc(text)}</p>`;
const a = (href, text) => `<a href="${esc(href)}">${esc(text)}</a>`;
const ul = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;

const projectList = () =>
  feed.projects
    .map((x) => `<h3>${esc(x.title)}</h3>${p(x.tagline)}${p(x.description)}<p>${a(x.url, `View ${x.title}`)}</p>`)
    .join("");

const BODY = {
  home: () =>
    h2("Services") +
    ul(feed.services.map((s) => `${a("/services", s.title)}: ${esc(s.tagline)}`)) +
    h2("Selected work") +
    ul(feed.projects.map((x) => `${a(x.url, x.title)}: ${esc(x.tagline)}`)),
  about: () =>
    p("I design and build AI assistants, automation and web apps for businesses, from the first conversation to a live launch. I work directly with you, explain everything in plain language and build around how your business actually runs.") +
    h2("How I work") +
    ul([
      "Plain language: I explain everything without jargon. You tell me the goal, I handle the technology.",
      "One developer, start to finish: you work directly with me, so there are no hand-offs.",
      "A fixed quote: scope, timeline and price are agreed before any work begins.",
    ]),
  projects: () => h2("Live projects") + projectList(),
  services: () =>
    feed.services
      .map((s) => h2(s.title) + p(s.description) + ul(s.features.map(esc)) + p(`${s.price}. ${s.priceNote}`))
      .join(""),
  skills: () =>
    feed.skillCategories
      .map((c) => h2(c.title) + p(c.tagline) + ul(c.skills.map((s) => `${esc(s.name)}: ${esc(s.detail)}`)))
      .join(""),
  contact: () =>
    h2("Get in touch") +
    ul([
      a("https://wa.me/919764506058", "WhatsApp +91 97645 06058"),
      a("mailto:leonoelzuze@gmail.com", "leonoelzuze@gmail.com"),
      a("https://www.linkedin.com/in/leozuze/", "LinkedIn"),
      a("https://github.com/leozuze", "GitHub"),
    ]),
  notFound: () => "",
};

const HEADINGS = {
  home: "Leo Zuze, freelance AI engineer and full-stack developer",
  about: "About Leo Zuze",
  projects: "Projects by Leo Zuze",
  services: "Services",
  skills: "Skills and tools",
  contact: "Contact Leo Zuze",
  notFound: "Page not found",
};

// Hidden for the first few seconds so it does not flash before the app mounts,
// then shown in case the JavaScript never loads.
function pageBody(key) {
  const nav = `<nav>${NAV_LINKS.map((l) => a(l.to, l.label)).join(" ")}</nav>`;
  return (
    `<style>#prerender{max-width:40rem;margin:0 auto;padding:4rem 1.5rem;font-family:system-ui,sans-serif;color:#16140f;opacity:0;animation:prerender-in 0s 4s forwards}@keyframes prerender-in{to{opacity:1}}</style>` +
    `<div id="prerender">${nav}<main><h1>${esc(HEADINGS[key])}</h1>${p(SEO[key].description)}${BODY[key]()}</main></div>`
  );
}

const meta = (attr, key) => new RegExp(`<meta\\s+${attr}="${key}"\\s+content="[^"]*"\\s*\\/?>`);

function build(key) {
  const entry = SEO[key];
  const url = urlFor(entry.path);
  const title = esc(entry.title);
  const description = esc(entry.description);
  let html = template;

  html = swap(html, /<title>[\s\S]*?<\/title>/, `<title>${title}</title>`, "<title>");
  html = swap(html, meta("name", "description"), `<meta name="description" content="${description}" />`, "description");
  html = swap(
    html,
    meta("name", "robots"),
    `<meta name="robots" content="${entry.noindex ? "noindex, follow" : "index, follow"}" />`,
    "robots"
  );
  html = swap(
    html,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
    entry.noindex ? "" : `<link rel="canonical" href="${url}" />`,
    "canonical"
  );
  html = swap(html, meta("property", "og:url"), `<meta property="og:url" content="${url}" />`, "og:url");
  html = swap(html, meta("property", "og:title"), `<meta property="og:title" content="${title}" />`, "og:title");
  html = swap(html, meta("property", "og:description"), `<meta property="og:description" content="${description}" />`, "og:description");
  html = swap(html, meta("name", "twitter:title"), `<meta name="twitter:title" content="${title}" />`, "twitter:title");
  html = swap(html, meta("name", "twitter:description"), `<meta name="twitter:description" content="${description}" />`, "twitter:description");
  // The <noscript> fallback in index.html would repeat the same text on every page.
  html = swap(html, /\s*<noscript>[\s\S]*?<\/noscript>/, "", "<noscript>");
  html = swap(html, /<div id="root"><\/div>/, () => `<div id="root">${pageBody(key)}</div>`, "#root");
  return html;
}

// With "cleanUrls" on Vercel, /about is served from about.html
const outputs = [
  ["index.html", "home"],
  ["about.html", "about"],
  ["projects.html", "projects"],
  ["services.html", "services"],
  ["skills.html", "skills"],
  ["contact.html", "contact"],
  ["404.html", "notFound"], // unknown URLs get a real 404 status with this page
];

await mkdir(dist, { recursive: true });
for (const [file, key] of outputs) {
  await writeFile(new URL(file, dist), build(key), "utf8");
  console.log(`prerender-meta: wrote dist/${file}`);
}