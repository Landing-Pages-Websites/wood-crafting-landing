// Installed before any test file, page code, SDK bytes or synthetic input is
// loaded. Every transport is denied or stubbed; only the mocked lead endpoint
// and (in wire suites) the optimizer events endpoint answer, and only from a
// per-test local handler. Nothing here can reach a real network.
import dgram from "node:dgram";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";

const LEAD_ENDPOINT = "https://analytics.gomega.ai/submission/submit";
// Hard-coded event destination in the inspected optimizer bytes (hash-bound in the wire suites).
const EVENTS_ENDPOINT = "https://events-api.gomega.ai";

const egress = { deniedFetch: [], xhr: [], beacon: [], sockets: [], windowOpen: [], resourceSrc: [], workers: [], host: [] };
const lead = { handler: null, requests: [] };
// Decoded optimizer events: fetch bodies parsed from JSON, beacon Blobs decoded later.
const wire = { handler: null, requests: [], beacons: [] };
globalThis.__egress = egress;
globalThis.__lead = lead;
globalThis.__wire = wire;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function urlOf(input) {
  if (typeof input === "string") return input;
  return input?.url ?? String(input);
}

// The platform fetch is replaced, not wrapped: no reference to it survives.
function recordWireFetch(url, init) {
  const body = typeof init.body === "string" ? JSON.parse(init.body) : { nonStringBody: typeof init.body };
  const contentType = init.headers?.["Content-Type"] ?? null;
  wire.requests.push({ url, method: init.method, keepalive: init.keepalive === true, contentType, body });
  return wire.handler(body);
}

async function guardedFetch(input, init = {}) {
  const url = urlOf(input);
  if (url === EVENTS_ENDPOINT && wire.handler) return recordWireFetch(url, init);
  if (url !== LEAD_ENDPOINT || !lead.handler) {
    egress.deniedFetch.push(url);
    throw new TypeError(`fixture: network denied for ${url}`);
  }
  lead.requests.push({ url, method: init.method, body: JSON.parse(init.body) });
  return lead.handler();
}
globalThis.fetch = guardedFetch;
window.fetch = guardedFetch;

window.XMLHttpRequest.prototype.open = function open(method, url) {
  egress.xhr.push(String(url));
  throw new Error("fixture: XHR denied");
};
window.XMLHttpRequest.prototype.send = function send() {
  egress.xhr.push("send");
  throw new Error("fixture: XHR denied");
};
Object.defineProperty(window.navigator, "sendBeacon", {
  configurable: true,
  value: (url, data) => {
    if (String(url) === EVENTS_ENDPOINT && wire.handler) {
      const text = typeof data === "string" ? data : data?.text?.();
      wire.beacons.push(Promise.resolve(text).then((body) => JSON.parse(body)));
      return true;
    }
    egress.beacon.push(String(url));
    return false;
  },
});
class DeniedSocket {
  constructor(url) { egress.sockets.push(String(url)); throw new Error("fixture: socket denied"); }
}
globalThis.WebSocket = DeniedSocket;
window.WebSocket = DeniedSocket;
globalThis.EventSource = DeniedSocket;
window.EventSource = DeniedSocket;
window.open = (url) => { egress.windowOpen.push(String(url)); return null; };
class DeniedWorker {
  constructor(url) { egress.workers.push(String(url)); throw new Error("fixture: worker denied"); }
}
for (const name of ["Worker", "SharedWorker"]) {
  globalThis[name] = DeniedWorker;
  window[name] = DeniedWorker;
}

// Host realm: the page/SDK realm shares this Node process, so deny its sockets too.
const deniedHost = (label) => function denied() {
  egress.host.push(label);
  throw new Error(`fixture: host network denied (${label})`);
};
for (const [mod, label, names] of [
  [http, "http", ["request", "get"]], [https, "https", ["request", "get"]], [net, "net", ["connect", "createConnection"]],
  [tls, "tls", ["connect"]], [dgram, "dgram", ["createSocket"]], [dns, "dns", ["lookup", "resolve", "resolve4", "resolve6", "resolveAny"]],
  [dns.promises, "dns.promises", ["lookup", "resolve", "resolve4", "resolve6", "resolveAny"]],
]) {
  for (const name of names) mod[name] = deniedHost(`${label}.${name}`);
}
net.Socket.prototype.connect = deniedHost("net.Socket.connect");

// Record any absolute off-origin resource URL assigned to a loading element
// (JSDOM runs without `resources: "usable"`, so none is ever fetched).
const LOADING_TAGS = new Set(["SCRIPT", "IFRAME", "IMG", "LINK", "SOURCE", "VIDEO", "AUDIO"]);
const isExternal = (value) => /^(https?:)?\/\//i.test(String(value)) && !String(value).includes("fixture.invalid");
const nativeSetAttribute = window.Element.prototype.setAttribute;
window.Element.prototype.setAttribute = function setAttribute(name, value) {
  if (LOADING_TAGS.has(this.tagName) && /^(src|href|srcset)$/i.test(name) && isExternal(value)) {
    egress.resourceSrc.push(`${this.tagName}:${value}`);
  }
  return nativeSetAttribute.call(this, name, value);
};
const RESOURCE_PROPS = [
  [window.HTMLScriptElement, "src"], [window.HTMLIFrameElement, "src"], [window.HTMLImageElement, "src"],
  [window.HTMLImageElement, "srcset"], [window.HTMLLinkElement, "href"], [window.HTMLSourceElement, "src"],
  [window.HTMLSourceElement, "srcset"], [window.HTMLMediaElement, "src"],
];
for (const [Ctor, prop] of RESOURCE_PROPS) {
  const desc = Object.getOwnPropertyDescriptor(Ctor.prototype, prop);
  Object.defineProperty(Ctor.prototype, prop, {
    configurable: true,
    get() { return desc.get.call(this); },
    set(value) {
      if (isExternal(value)) egress.resourceSrc.push(`${this.tagName}:${value}`);
      desc.set.call(this, value);
    },
  });
}

// Reveal uses IntersectionObserver; JSDOM lacks it. Never intersects (content stays in the DOM).
window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = window.IntersectionObserver;
