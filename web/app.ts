type Char = { id: number; slug: string; name: string; tagline: string; greeting: string; theme_color: string };
type Chat = { id: number; title: string; character_id: number };
type Msg = { role: "user" | "assistant"; content: string };
type Stage = { show(slug: string, name: string): void; talk(on: boolean): void };
// window.stage is the #stage element until stage.js replaces it
const stage = () => { const s = (window as any).stage; return typeof s?.talk === "function" ? (s as Stage) : undefined; };

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const all = <T extends Element = HTMLElement>(s: string) => Array.from(document.querySelectorAll(s)) as unknown as T[];
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = cls; n.textContent = text;
  return n;
}
function button(text: string, cls: string, run: () => unknown, label?: string) {
  const b = el("button", cls, text);
  b.type = "button"; b.onclick = () => void run();
  if (label) b.ariaLabel = b.title = label;
  return b;
}

async function api(path: string, method = "GET", body?: unknown, signal?: AbortSignal) {
  const r = await fetch("/api" + path, { method, signal, headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.ok) return r;
  const e = await r.json().catch(() => ({}));
  if (r.status >= 500 && !e.detail) throw new Error("Server error. Check the server terminal or Render logs.");
  throw new Error(typeof e.detail === "string" ? e.detail : "Check what you typed and try again.");
}
const get = async <T>(p: string): Promise<T> => (await api(p)).json();

let chars: Char[] = [], chats: Chat[] = [], current: Chat | null = null, stopper: AbortController | null = null, pending = "";
const log = $("#log"), box = $<HTMLTextAreaElement>("#box");
const charOf = (c: Chat) => chars.find(x => x.id === c.character_id)!;
const bottom = () => { log.scrollTop = log.scrollHeight; };

// ---------- messages ----------
function rich(n: HTMLElement, text: string) {  // textContent only, so replies can't inject HTML
  n.replaceChildren(...text.split("```").map((part, i) => {
    if (i % 2 === 0) return el("span", "", part);
    const code = part.replace(/^[\w+-]*\n/, ""), pre = el("pre", "", code);
    pre.append(button("Copy", "tool", () => navigator.clipboard.writeText(code)));
    return pre;
  }));
}
function tools(n: HTMLElement, text: string) {
  const row = el("div", "tools");
  row.append(button("Copy", "tool", () => navigator.clipboard.writeText(text)),
    button("Read aloud", "tool", () => { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text)); }));
  n.append(row);
}
function bubble(role: Msg["role"], text: string) {
  const n = el("div", "msg " + role);
  rich(n, text);
  if (role === "assistant" && current) n.dataset.name = charOf(current).name;
  if (role === "assistant" && text) tools(n, text);
  log.append(n); bottom();
  return n;
}

// ---------- chats ----------
function theme(c?: Char) {
  document.documentElement.style.setProperty("--accent", c?.theme_color ?? "#ff6fae");
  $("#who").textContent = c?.name ?? "Choose your cutie";
  for (const id of ["#retry", "#export", "#composer"]) $(id).hidden = !c;
  $("#stage").hidden = true;
  document.body.classList.remove("menu");
}
function list() {
  const needle = $<HTMLInputElement>("#search").value.toLowerCase();
  $("#chats").replaceChildren(...chats.filter(c => c.title.toLowerCase().includes(needle)).map(c => {
    const li = el("li", c.id === current?.id ? "on" : "");
    li.append(button(c.title, "title", () => openChat(c)),
      button("✎", "icon", async () => {
        const title = prompt("New name", c.title)?.trim().slice(0, 40);
        if (title) { await api(`/conversations/${c.id}`, "PATCH", { title }); await refresh(); }
      }, "Rename chat"),
      button("×", "icon", async () => {
        if (stopper || !confirm("Delete this chat?")) return;
        await api(`/conversations/${c.id}`, "DELETE");
        if (current?.id === c.id) picker();
        await refresh();
      }, "Delete chat"));
    return li;
  }));
}
async function refresh() {
  const [me, rows] = await Promise.all([get<{ left: number; username: string }>("/me"), get<Chat[]>("/conversations")]);
  $("#left").textContent = `${me.left} left`;
  chats = rows; list();
}
function picker() {
  if (stopper) return;
  current = null; theme(); list();
  const grid = el("div", "grid");
  grid.append(...chars.map(c => {
    const card = button("", "pick", async () => {
      await openChat(await (await api("/conversations", "POST", { character_id: c.id })).json());
      await refresh();
    });
    card.style.setProperty("--accent", c.theme_color);
    const img = el("img"); img.alt = ""; img.src = `/static/avatars/${c.slug}.png`; img.onerror = () => img.remove();
    card.append(img, el("b", "", c.name), el("small", "", c.tagline));
    return card;
  }));
  log.replaceChildren(grid);
}
async function loadStage(c: Char) {  // 3D code downloads only when a model exists
  const found = await fetch(`/static/models/${c.slug}.vrm`, { method: "HEAD" });
  if (!found.ok || !current || charOf(current).id !== c.id) return;
  $("#stage").hidden = false;
  const path = "/static/stage.js";
  await import(path);
  stage()?.show(c.slug, c.name);
}
async function openChat(chat: Chat) {
  if (stopper) return;
  current = chat;
  const c = charOf(chat), messages = await get<Msg[]>(`/conversations/${chat.id}/messages`);
  theme(c); list(); log.replaceChildren();
  bubble("assistant", c.greeting);
  messages.forEach(m => bubble(m.role, m.content));
  if (!messages.length) {
    const chips = el("div", "chips");
    chips.append(...["Explain something cool", "Help me study", "Debug my code"].map(t =>
      button(t, "chip", () => { box.value = t; $<HTMLFormElement>("#composer").requestSubmit(); })));
    log.append(chips);
  }
  void loadStage(c);
}
async function stream(path: string, body?: unknown) {
  const out = bubble("assistant", "");
  out.classList.add("typing");
  stopper = new AbortController(); $("#send").textContent = "■";
  let reply = "", frame = 0;
  const paint = () => { frame = 0; rich(out, reply); bottom(); };
  try {
    const res = await api(path, "POST", body, stopper.signal);
    const reader = res.body!.getReader(), dec = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += dec.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop()!;
      for (const p of parts) {
        const data = JSON.parse(p.slice(6)) as { t?: string; error?: string };
        if (data.error) throw new Error(data.error);
        reply += data.t ?? "";
        out.classList.remove("typing"); stage()?.talk(true);
        frame ||= requestAnimationFrame(paint);
      }
    }
  } catch (err) {
    if ((err as Error).name !== "AbortError") reply ||= (err as Error).message;
  }
  cancelAnimationFrame(frame); paint(); out.classList.remove("typing"); tools(out, reply);
  stage()?.talk(false); stopper = null; $("#send").textContent = "➤";
  await refresh();
}
$("#composer").onsubmit = e => {
  e.preventDefault();
  if (stopper) return stopper.abort();
  const content = box.value.trim();
  if (!content || !current) return;
  box.value = ""; log.querySelector(".chips")?.remove();
  bubble("user", content);
  void stream(`/conversations/${current.id}/messages`, { content });
};
box.onkeydown = e => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!stopper) $<HTMLFormElement>("#composer").requestSubmit(); }
};
$("#retry").onclick = () => {
  if (stopper || !current) return;
  const bubbles = all("#log .msg");
  if (bubbles.length > 1 && bubbles.at(-1)!.classList.contains("assistant")) bubbles.at(-1)!.remove();
  void stream(`/conversations/${current.id}/regenerate`);
};
$("#export").onclick = async () => {
  if (!current) return;
  const rows = await get<Msg[]>(`/conversations/${current.id}/messages`), a = el("a");
  a.href = URL.createObjectURL(new Blob([rows.map(m => `${m.role}: ${m.content}`).join("\n\n")]));
  a.download = "chat.txt"; a.click();
};
const Speech = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
$("#mic").hidden = !Speech;
$("#mic").onclick = () => {
  const r = new Speech();
  r.onresult = (e: any) => { box.value += e.results[0][0].transcript; };
  r.start();
};

// ---------- profile ----------
function face() {
  const url = `/api/avatar?${Date.now()}`, img = new Image();
  img.onload = () => { document.documentElement.style.setProperty("--me", `url("${url}")`); $<HTMLImageElement>("#me").src = url; };
  img.src = url;
}
async function upload(draw: (x: CanvasRenderingContext2D) => void) {
  const c = el("canvas"); c.width = c.height = 256;
  draw(c.getContext("2d")!);
  const body = await new Promise<Blob>(done => c.toBlob(b => done(b!), "image/jpeg", 0.85));
  if (!(await fetch("/api/avatar", { method: "POST", body })).ok) return alert("Couldn't set that avatar.");
  face();
}
$<HTMLInputElement>("#file").onchange = async e => {
  try {
    const bmp = await createImageBitmap((e.target as HTMLInputElement).files![0]), s = Math.min(bmp.width, bmp.height);
    await upload(x => x.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 256, 256));
  } catch { alert("Couldn't use that picture."); }
};
for (const [icon, color] of [["🌸","#ffb3d1"],["🐱","#ffd59e"],["🦊","#b39dff"],["🍓","#c9f2c7"],["🌙","#3b4085"],["⭐","#6ec6ff"]]) {
  const b = button(icon, "preset", () => upload(x => {
    x.fillStyle = color; x.fillRect(0, 0, 256, 256);
    x.font = "150px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(icon, 128, 140);
  }));
  b.style.background = color;
  $("#presets").append(b);
}
$("#profileBtn").onclick = () => $<HTMLDialogElement>("#profile").showModal();
$("#remove").onclick = async () => {
  const password = $<HTMLInputElement>("#delpass").value;
  if (!password || !confirm("Delete your account and all chats forever?")) return;
  try { await api("/delete-account", "POST", { password }); location.replace("/"); }
  catch (err) { alert((err as Error).message); }
};

// ---------- sign in ----------
const form = (name: string) => document.querySelector<HTMLFormElement>(`[data-view="${name}"]`);
function view() {
  if (!$("#app").hidden) return;
  const hash = location.hash.slice(1), name = form(hash) ? hash : "home";
  $("#home").hidden = name !== "home";
  $("#auth").hidden = name === "home";
  for (const f of all<HTMLFormElement>("[data-view]")) {
    f.hidden = f.dataset.view !== name;
    f.querySelector(".note")!.textContent = "";
    const email = f.elements.namedItem("email") as HTMLInputElement | null;
    if (email && pending) email.value = pending;
  }
}
for (const list of all(".rules")) {
  const input = list.closest("form")!.querySelector<HTMLInputElement>('[name="password"]')!;
  input.oninput = () => { for (const li of Array.from(list.children) as HTMLElement[]) li.classList.toggle("ok", new RegExp(li.dataset.r!).test(input.value)); };
}
document.addEventListener("pointermove", e => {
  document.body.style.setProperty("--mx", `${e.clientX}px`);
  document.body.style.setProperty("--my", `${e.clientY}px`);
});
window.onhashchange = view;
for (const f of all<HTMLFormElement>("[data-view]")) f.onsubmit = async e => {
  e.preventDefault();
  const name = f.dataset.view!, body = Object.fromEntries(new FormData(f)) as Record<string, string>;
  const note = f.querySelector(".note")!, submit = f.querySelector<HTMLButtonElement>("button:not(.peek)")!;
  if (name === "signup" && body.password !== body.confirm) { note.textContent = "Passwords don't match."; return; }
  const path = ({ login: "login", signup: "register", verify: "verify", forgot: "send-code", reset: "reset" } as Record<string, string>)[name];
  if (name === "forgot") body.purpose = "reset";
  submit.disabled = true; note.textContent = "Please wait…";
  try {
    const res = await (await api("/" + path, "POST", body)).json();
    const next = "verify" in res || name === "signup" ? "verify" : name === "forgot" ? "reset" : "";
    if (next) { pending = res.verify ?? body.email; location.hash = next;
      if (res.verify === "") setTimeout(() => { form("verify")!.querySelector(".note")!.textContent = "Enter your email, then press Resend code."; }); }
    else { f.reset(); history.replaceState(null, "", "/"); await start(); }
  } catch (err) { note.textContent = (err as Error).message; }
  submit.disabled = false;
};
for (const a of all<HTMLAnchorElement>(".resend")) a.onclick = async e => {
  e.preventDefault();
  const f = a.closest("form")!, note = f.querySelector(".note")!;
  try {
    await api("/send-code", "POST", { email: (f.elements.namedItem("email") as HTMLInputElement).value,
      purpose: f.dataset.view === "reset" ? "reset" : "verify" });
    note.textContent = "Sent. Wait a minute before asking again.";
  } catch (err) { note.textContent = (err as Error).message; }
};

$("#newChat").onclick = picker;
$("#menu").onclick = () => document.body.classList.toggle("menu");
$("#shade").onclick = () => document.body.classList.remove("menu");
$("#search").oninput = list;
$("#themeBtn").onclick = () => { localStorage.light = document.body.classList.toggle("light") ? "1" : ""; };
document.body.classList.toggle("light", !!localStorage.light);
$("#logout").onclick = async () => { await api("/logout", "POST"); location.replace("/"); };

async function start() {
  try { [chars] = await Promise.all([get<Char[]>("/characters"), get("/me")]); }
  catch { $("#app").hidden = true; view(); return; }
  $("#auth").hidden = $("#home").hidden = true; $("#app").hidden = false;
  face(); picker(); await refresh();
}
void start();
