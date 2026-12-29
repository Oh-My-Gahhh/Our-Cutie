"use strict";
const dialog = document.querySelector("#account");
const info = dialog.querySelector("#info"), note = dialog.querySelector("#anote");
async function call(path, body) {
    const r = await fetch("/api/account" + path, body === undefined ? {} :
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok)
        throw new Error(typeof data.detail === "string" ? data.detail : "Check what you typed.");
    return data;
}
async function load() {
    const me = await call("");
    info.textContent = `@${me.username} · joined ${me.joined} · ${me.chats} chats`;
}
document.querySelector("#accountBtn").onclick = () => {
    note.textContent = "";
    dialog.showModal();
    void load();
};
dialog.querySelector("#closeAccount").onclick = () => dialog.close();
for (const f of Array.from(dialog.querySelectorAll("form")))
    f.onsubmit = async (e) => {
        e.preventDefault();
        const path = f.dataset.path;
        if (path === "/clear-chats" && !confirm("Delete every chat forever?"))
            return;
        try {
            await call(path, Object.fromEntries(new FormData(f)));
            note.textContent = path === "/email" ? "Code sent. Enter it below." : "Done.";
            if (path === "/email")
                dialog.querySelector('[data-path="/email/confirm"] [name=email]').value = f.elements.namedItem("email").value;
            else
                f.reset();
            if (path === "/clear-chats")
                location.replace("/");
            await load();
        }
        catch (err) {
            note.textContent = err.message;
        }
    };
dialog.querySelector("#download").onclick = async () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(await call("/export"), null, 2)], { type: "application/json" }));
    a.download = "our-cutie-chats.json";
    a.click();
};
