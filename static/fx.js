"use strict";
// visual effects only; the app works without this file
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canvas = document.createElement("canvas");
canvas.id = "sparks";
document.body.prepend(canvas);
const ctx = canvas.getContext("2d");
let mx = -999, my = -999;
const dots = Array.from({ length: Math.min(70, Math.round(innerWidth / 18)) }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 3, v: 0.0002 + Math.random() * 0.0007 }));
function draw() {
    const w = (canvas.width = innerWidth), h = (canvas.height = innerHeight);
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--accent");
    for (const d of dots) {
        d.y = (d.y - d.v + 1) % 1;
        let x = d.x * w + Math.sin(d.y * 12 + d.r) * 18, y = d.y * h;
        const dist = Math.hypot(x - mx, y - my);
        if (dist < 120) {
            x += ((x - mx) / dist) * (120 - dist) * 0.4;
            y += ((y - my) / dist) * (120 - dist) * 0.4;
        }
        ctx.globalAlpha = 0.25 + d.r / 8;
        ctx.beginPath();
        ctx.ellipse(x, y, d.r, d.r * 1.7, d.y * 9, 0, 7);
        ctx.fill();
    }
    requestAnimationFrame(draw);
}
if (!calm)
    draw();
addEventListener("pointermove", e => {
    mx = e.clientX;
    my = e.clientY;
    const card = e.target.closest(".pick,.features article");
    if (card && !calm && e.pointerType === "mouse") {
        const b = card.getBoundingClientRect();
        card.style.transform = `rotateY(${((mx - b.left) / b.width - 0.5) * 16}deg) rotateX(${(0.5 - (my - b.top) / b.height) * 16}deg) translateY(-6px)`;
        card.onpointerleave = () => { card.style.transform = ""; };
    }
});
addEventListener("pointerdown", e => {
    const b = e.target.closest("button,a.cta");
    if (!b)
        return;
    const box = b.getBoundingClientRect(), s = document.createElement("span");
    s.className = "ripple";
    s.style.left = `${e.clientX - box.left}px`;
    s.style.top = `${e.clientY - box.top}px`;
    b.append(s);
    setTimeout(() => s.remove(), 600);
});
const seen = new IntersectionObserver(list => list.forEach(i => i.isIntersecting && i.target.classList.add("in")));
document.querySelectorAll(".reveal").forEach(n => seen.observe(n));
const names = Array.from(document.querySelectorAll(".names div"));
names.forEach((n, i) => {
    n.tabIndex = 0;
    const pick = () => {
        names.forEach(o => o.classList.toggle("on", o === n));
        document.documentElement.style.setProperty("--accent", n.style.getPropertyValue("--c"));
        dispatchEvent(new CustomEvent("spotlight", { detail: i }));
    };
    n.onpointerenter = n.onclick = n.onfocus = pick;
});
// transitions: sakura burst on send, colour wipe when a character opens, circular theme switch
function burst(x, y) {
    if (calm)
        return;
    for (let i = 0; i < 14; i++) {
        const s = document.createElement("span");
        s.className = "burst";
        s.textContent = i % 2 ? "♥" : "✦";
        s.style.left = `${x}px`;
        s.style.top = `${y}px`;
        s.style.setProperty("--dx", `${Math.cos(i / 14 * 6.28) * (50 + Math.random() * 50)}px`);
        s.style.setProperty("--dy", `${Math.sin(i / 14 * 6.28) * (50 + Math.random() * 50)}px`);
        document.body.append(s);
        setTimeout(() => s.remove(), 800);
    }
}
document.querySelector("#composer")?.addEventListener("submit", () => {
    const b = document.querySelector("#send").getBoundingClientRect();
    burst(b.left + b.width / 2, b.top);
});
const who = document.querySelector("#who");
new MutationObserver(() => {
    if (calm)
        return;
    const wipe = document.createElement("div");
    wipe.className = "wipe";
    document.body.append(wipe);
    setTimeout(() => wipe.remove(), 700);
}).observe(who, { childList: true });
const themeButton = document.querySelector("#themeBtn");
if (themeButton) {
    const flip = themeButton.onclick;
    themeButton.onclick = e => {
        const doc = document;
        if (!doc.startViewTransition || calm)
            flip?.call(themeButton, e);
        else
            doc.startViewTransition(() => flip?.call(themeButton, e));
    };
}
