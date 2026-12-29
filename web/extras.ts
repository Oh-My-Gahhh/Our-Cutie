// small comforts: shortcuts, drafts, text size, auto read, show password, offline notice, jump button
const q = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const box = q<HTMLTextAreaElement>("#box"), log = q("#log"), send = q("#send");
const make = (tag: string, cls: string, text: string) => Object.assign(document.createElement(tag), { className: cls, textContent: text });

const count = make("small", "count", "0/2000");
q("#composer").insertBefore(count, send);
const key = () => "draft:" + q("#who").textContent;
const update = () => { count.textContent = `${box.value.length}/2000`; };
box.addEventListener("input", () => { update(); localStorage.setItem(key(), box.value); });
q("#composer").addEventListener("submit", () => { localStorage.removeItem(key()); setTimeout(update); });
new MutationObserver(() => { box.value = localStorage.getItem(key()) ?? ""; update(); }).observe(q("#who"), { childList: true });

const jump = make("button", "jump", "↓");
jump.setAttribute("aria-label", "Jump to latest");
jump.hidden = true;
q("#talk").append(jump);
jump.onclick = () => { log.scrollTop = log.scrollHeight; };
log.addEventListener("scroll", () => { jump.hidden = log.scrollHeight - log.scrollTop - log.clientHeight < 200; });

const side = q("aside"), logout = q("#logout");
const setSize = (n: number) => { document.documentElement.style.fontSize = n + "px"; localStorage.size = String(n); };
setSize(Number(localStorage.size) || 16);
const size = make("button", "", "Text size");
size.onclick = () => setSize(Number(localStorage.size) >= 20 ? 14 : Number(localStorage.size) + 2);
const auto = make("button", "", "");
const label = () => { auto.textContent = `Auto read: ${localStorage.auto ? "on" : "off"}`; };
auto.onclick = () => { localStorage.auto = localStorage.auto ? "" : "1"; speechSynthesis.cancel(); label(); };
label();
side.insertBefore(size, logout); side.insertBefore(auto, logout);
let wasBusy = false;
new MutationObserver(() => {
  const busy = send.textContent === "■";
  if (wasBusy && !busy && localStorage.auto) {
    const last = Array.from(log.querySelectorAll(".msg.assistant")).at(-1);
    Array.from(last?.querySelectorAll<HTMLButtonElement>(".tool") ?? []).find(b => b.textContent === "Read aloud")?.click();
  }
  wasBusy = busy;
}).observe(send, { childList: true });

addEventListener("keydown", e => {
  if (q("#app").hidden) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); q("#newChat").click(); }
  if (e.key === "/" && !/INPUT|TEXTAREA/.test((e.target as Element).tagName)) { e.preventDefault(); box.focus(); }
  if (e.key === "Escape") document.body.classList.remove("menu");
});

for (const input of Array.from(document.querySelectorAll<HTMLInputElement>("#auth input[type=password]"))) {
  const b = make("button", "peek", "Show password") as HTMLButtonElement;
  b.type = "button";
  b.onclick = () => { const hidden = input.type === "password"; input.type = hidden ? "text" : "password"; b.textContent = hidden ? "Hide password" : "Show password"; };
  input.closest("label")!.after(b);
}
const offline = make("div", "offline", "You're offline. Messages will not send.");
document.body.append(offline);
const net = () => { offline.hidden = navigator.onLine; };
addEventListener("online", net); addEventListener("offline", net); net();
export {};  // keep these names private to this file
