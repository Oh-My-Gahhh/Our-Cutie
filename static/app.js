const $ = s => document.querySelector(s);
let chars = [], current = null, busy = false, stopper = null;

async function api(path, method = "GET", body, signal) {
  const r = await fetch("/api" + path, {method, signal, headers: {"Content-Type": "application/json"},
    body: body && JSON.stringify(body)});
  if (r.ok) return r;
  const e = await r.json().catch(() => ({}));
  throw new Error(typeof e.detail === "string" ? e.detail : "Check what you typed and try again.");
}
const get = async p => (await api(p)).json();

function el(tag, text, cls) {
  const n = document.createElement(tag);
  n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function rich(n, text) {  // code blocks with copy; only textContent, so no injection
  n.replaceChildren(...text.split("```").map((part, i) => {
    if (i % 2 === 0) return el("span", part);
    const pre = el("pre", part.replace(/^[\w+-]*\n/, "")), code = pre.textContent, b = el("button", "Copy", "tool");
    b.onclick = () => navigator.clipboard.writeText(code);
    pre.append(b);
    return pre;
  }));
}
function tools(n, text) {
  const copy = el("button", "Copy", "tool"), say = el("button", "Read aloud", "tool");
  copy.onclick = () => navigator.clipboard.writeText(text);
  say.onclick = () => { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text)); };
  n.append(el("br", ""), copy, say);
}
function bubble(role, text, ch) {
  const n = el("div", "", "msg " + role);
  rich(n, text);
  if (role === "assistant") { n.dataset.name = ch.name; tools(n, text); }
  $("#log").append(n);
  $("#log").scrollTop = $("#log").scrollHeight;
  return n;
}
function theme(ch) {
  document.documentElement.style.setProperty("--accent", ch ? ch.theme_color : "#ff6fae");
  $("#who").textContent = ch ? ch.name : "Pick a character";
}

async function refresh() {
  $("#left").textContent = (await get("/me")).left + " left today";
  $("#chats").replaceChildren(...(await get("/conversations")).map(c => {
    const li = el("li", ""), edit = el("button", "✎", "ghost"), open = el("button", c.title, "ghost"), del = el("button", "×", "ghost");
    del.ariaLabel = "Delete chat";
    open.onclick = () => openChat(c);
    del.onclick = async () => {
      if (busy || !confirm("Delete this chat?")) return;
      await api("/conversations/" + c.id, "DELETE");
      if (current?.id === c.id) picker();
      refresh();
    };
    edit.ariaLabel = "Rename chat";
    edit.onclick = async () => {
      const title = prompt("New name", c.title)?.trim().slice(0, 40);
      if (title) { await api("/conversations/" + c.id, "PATCH", {title}); refresh(); }
    };
    li.hidden = !c.title.toLowerCase().includes($("#search").value.toLowerCase());
    li.append(open, edit, del);
    return li;
  }));
}

function picker() {
  if (busy) return;
  current = null; theme(); $("#stage").hidden = true; $("#ask").hidden = true; $("#side").classList.remove("open");
  $("#log").replaceChildren(...chars.map(ch => {
    const b = el("button", "", "pick");
    b.style.borderColor = ch.theme_color;
    const pic = el("img", "");
    pic.alt = ""; pic.onerror = () => pic.remove(); pic.src = `/static/avatars/${ch.slug}.png`;
    b.append(pic, el("b", ch.name), el("span", ch.tagline));
    b.onclick = async () => {
      openChat(await (await api("/conversations", "POST", {character_id: ch.id})).json());
      refresh();
    };
    return b;
  }));
}

async function openChat(c) {
  if (busy) return;
  current = c;
  const ch = chars.find(x => x.id === c.character_id);
  const messages = await get(`/conversations/${c.id}/messages`);
  theme(ch); $("#log").replaceChildren(); $("#ask").hidden = false; $("#side").classList.remove("open");
  $("#stage").hidden = false; window.stage?.show(ch.slug, ch.name);
  bubble("assistant", ch.greeting, ch);
  messages.forEach(m => bubble(m.role, m.content, ch));
}

async function stream(path, body, out, ch) {
  busy = true; stopper = new AbortController(); $("#send").textContent = "Stop";
  let reply = "";
  try {
    const r = await api(path, "POST", body, stopper.signal);
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buffer = "";
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      buffer += dec.decode(value, {stream: true});
      const parts = buffer.split("\n\n");
      buffer = parts.pop();
      for (const p of parts) {
        const data = JSON.parse(p.slice(6));
        if (data.error) throw new Error(data.error);
        window.stage?.talk(true);
        rich(out, reply += data.t);
        $("#log").scrollTop = $("#log").scrollHeight;
      }
    }
    tools(out, reply);
  } catch (err) {
    if (err.name !== "AbortError") out.textContent = err.message;
  }
  window.stage?.talk(false);
  busy = false; $("#send").textContent = "Send";
  refresh();
}
const char = () => chars.find(x => x.id === current.character_id);
$("#ask").onsubmit = e => {
  e.preventDefault();
  if (busy) return stopper.abort();
  const box = e.target.q, text = box.value.trim();
  if (!text) return;
  box.value = "";
  bubble("user", text);
  stream(`/conversations/${current.id}/messages`, {content: text}, bubble("assistant", "…", char()), char());
};
$("#ask").q.onkeydown = e => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) $("#ask").requestSubmit(); }
};
$("#retry").onclick = () => {
  if (busy || !current) return;
  const last = $("#log").lastElementChild;
  if ($("#log").children.length > 1 && last.classList.contains("assistant")) last.remove();
  stream(`/conversations/${current.id}/regenerate`, undefined, bubble("assistant", "…", char()), char());
};
$("#export").onclick = async () => {
  if (!current) return;
  const all = await get(`/conversations/${current.id}/messages`);
  const a = el("a", "");
  a.href = URL.createObjectURL(new Blob([all.map(m => `${m.role}: ${m.content}`).join("\n\n")]));
  a.download = "chat.txt"; a.click();
};
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
$("#mic").hidden = !Speech;
$("#mic").onclick = () => {
  const r = new Speech();
  r.onresult = e => $("#ask").q.value += e.results[0][0].transcript;
  r.start();
};

function face() {
  const url = "/api/avatar?" + Date.now(), img = new Image();
  img.onload = () => document.documentElement.style.setProperty("--me", `url("${url}")`);
  img.src = $("#me").src = url;
}
$("#profileBtn").onclick = () => $("#profile").showModal();
$("#close").onclick = () => $("#profile").close();
async function upload(canvas) {
  const body = await new Promise(done => canvas.toBlob(done, "image/jpeg", 0.85));
  const r = await fetch("/api/avatar", {method: "POST", body});
  if (!r.ok) throw new Error();
  face();
}
function square() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  return c;
}
$("#file").onchange = async e => {
  try {
    const bmp = await createImageBitmap(e.target.files[0]), c = square();
    const side = Math.min(bmp.width, bmp.height);
    c.getContext("2d").drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
    await upload(c);
  } catch { alert("Couldn't use that picture."); }
};
for (const [icon, color] of [["🌸","#ffb3d1"],["🐱","#ffd59e"],["🦊","#b39dff"],["🍓","#c9f2c7"],["🌙","#3b4085"],["⭐","#6ec6ff"]]) {
  const b = el("button", icon, "ghost");
  b.type = "button";
  b.style.background = color;
  b.onclick = async () => {
    const c = square(), x = c.getContext("2d");
    x.fillStyle = color; x.fillRect(0, 0, 256, 256);
    x.font = "150px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(icon, 128, 140);
    try { await upload(c); } catch { alert("Couldn't set that avatar."); }
  };
  $("#presets").append(b);
}
$("#remove").onclick = async () => {
  const password = prompt("Type your password to delete your account and chats");
  if (!password) return;
  try { await api("/delete-account", "POST", {password}); location.reload(); }
  catch (err) { alert(err.message); }
};
$("#themeBtn").onclick = () => localStorage.light = document.body.classList.toggle("light") ? "1" : "";
if (localStorage.light) document.body.classList.add("light");
$("#search").oninput = () => refresh();

const form = name => document.querySelector(`[data-view="${name}"]`);
let pending = "";  // email waiting for a code
function view() {
  const name = form(location.hash.slice(1)) ? location.hash.slice(1) : "login";
  for (const f of document.querySelectorAll("[data-view]")) {
    f.hidden = f.dataset.view !== name;
    f.querySelector(".note").textContent = "";
    if (f.elements.email && pending) f.elements.email.value = pending;
  }
  for (const a of document.querySelectorAll("#auth nav a")) a.classList.toggle("on", a.hash === "#" + name);
}
window.onhashchange = view;
document.querySelectorAll("[data-view]").forEach(f => f.onsubmit = async e => {
  e.preventDefault();
  const name = f.dataset.view, body = Object.fromEntries(new FormData(f));
  const note = f.querySelector(".note"), button = f.querySelector("button");
  if (name === "signup" && body.password !== body.confirm) return note.textContent = "Passwords don't match.";
  const path = {login: "login", signup: "register", verify: "verify", forgot: "send-code", reset: "reset"}[name];
  if (name === "forgot") body.purpose = "reset";
  button.disabled = true; note.textContent = "Please wait…";
  try {
    const res = await (await api("/" + path, "POST", body)).json();
    const next = res.verify || name === "signup" ? "verify" : name === "forgot" ? "reset" : null;
    if (next) { pending = res.verify || body.email; location.hash = next; }
    else { f.reset(); history.replaceState(null, "", "/"); await start(); }
  } catch (err) { note.textContent = err.message; }
  button.disabled = false;
});
document.querySelectorAll(".resend").forEach(a => a.onclick = async e => {
  e.preventDefault();
  const f = a.closest("form"), note = f.querySelector(".note");
  try {
    await api("/send-code", "POST", {email: f.elements.email.value, purpose: f.dataset.view === "reset" ? "reset" : "verify"});
    note.textContent = "Sent. Wait a minute before asking again.";
  } catch (err) { note.textContent = err.message; }
});
async function start() {
  try { await get("/me"); chars = await get("/characters"); }
  catch { $("#auth").hidden = false; $("#app").hidden = true; view(); return; }
  $("#auth").hidden = true; $("#app").hidden = false;
  face(); picker(); refresh();
}
for (let i = 0; i < 18; i++) {
  const p = document.createElement("i");
  p.style.cssText = `left:${Math.random()*100}%;animation-duration:${9+Math.random()*10}s;animation-delay:-${Math.random()*15}s`;
  $("#petals").append(p);
}
$("#newChat").onclick = picker;
$("#menu").onclick = () => $("#side").classList.toggle("open");
$("#logout").onclick = async () => { await api("/logout", "POST"); location.reload(); };
start();
