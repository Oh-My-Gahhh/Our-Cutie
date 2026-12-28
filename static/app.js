const $ = s => document.querySelector(s);
let chars = [], current = null, busy = false;

async function api(path, method = "GET", body) {
  const r = await fetch("/api" + path, {method, headers: {"Content-Type": "application/json"},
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
function bubble(role, text, ch) {
  const n = el("div", text, "msg " + role);
  if (role === "assistant") n.dataset.name = ch.name;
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
    const li = el("li", ""), open = el("button", c.title, "ghost"), del = el("button", "×", "ghost");
    del.ariaLabel = "Delete chat";
    open.onclick = () => openChat(c);
    del.onclick = async () => {
      if (busy || !confirm("Delete this chat?")) return;
      await api("/conversations/" + c.id, "DELETE");
      if (current?.id === c.id) picker();
      refresh();
    };
    li.append(open, del);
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

$("#ask").onsubmit = async e => {
  e.preventDefault();
  const box = e.target.q, text = box.value.trim(), send = e.target.querySelector("button");
  if (!text || busy) return;
  busy = send.disabled = true;
  const ch = chars.find(x => x.id === current.character_id);
  bubble("user", text);
  const out = bubble("assistant", "…", ch);
  box.value = "";
  try {
    const r = await api(`/conversations/${current.id}/messages`, "POST", {content: text});
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buffer = "", reply = "";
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
        out.textContent = reply += data.t;
        $("#log").scrollTop = $("#log").scrollHeight;
      }
    }
  } catch (err) {
    out.textContent = err.message;
    box.value = text;
  }
  window.stage?.talk(false);
  busy = send.disabled = false;
  refresh();
};
$("#ask").q.onkeydown = e => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#ask").requestSubmit(); }
};

async function start() {
  try { chars = await get("/characters"); }
  catch { $("#login").hidden = false; $("#app").hidden = true; return; }
  $("#login").hidden = true; $("#app").hidden = false;
  picker(); refresh();
}
$("#login").onsubmit = async e => {
  e.preventDefault();
  try {
    await api("/" + e.submitter.value, "POST", Object.fromEntries(new FormData(e.target)));
    e.target.reset(); $("#loginError").textContent = ""; start();
  } catch (err) { $("#loginError").textContent = err.message; }
};
$("#newChat").onclick = picker;
$("#menu").onclick = () => $("#side").classList.toggle("open");
$("#logout").onclick = async () => { await api("/logout", "POST"); location.reload(); };
start();
