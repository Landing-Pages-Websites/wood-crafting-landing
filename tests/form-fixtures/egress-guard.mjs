// Installed before any test file, page code or synthetic input is loaded.
// Every transport is denied or stubbed; only the mocked lead endpoint answers,
// and only from a per-test handler. Nothing here can reach a real network.
const LEAD_ENDPOINT = "https://analytics.gomega.ai/submission/submit";

const egress = { deniedFetch: [], xhr: [], beacon: [], sockets: [], windowOpen: [], resourceSrc: [] };
const lead = { handler: null, requests: [] };
globalThis.__egress = egress;
globalThis.__lead = lead;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function urlOf(input) {
  if (typeof input === "string") return input;
  return input?.url ?? String(input);
}

// The platform fetch is replaced, not wrapped: no reference to it survives.
async function guardedFetch(input, init = {}) {
  const url = urlOf(input);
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
  value: (url) => { egress.beacon.push(String(url)); return false; },
});
class DeniedSocket {
  constructor(url) { egress.sockets.push(String(url)); throw new Error("fixture: socket denied"); }
}
globalThis.WebSocket = DeniedSocket;
window.WebSocket = DeniedSocket;
globalThis.EventSource = DeniedSocket;
window.EventSource = DeniedSocket;
window.open = (url) => { egress.windowOpen.push(String(url)); return null; };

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
