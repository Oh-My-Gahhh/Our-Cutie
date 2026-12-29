const links = document.querySelectorAll('a[href^="https://discord.com/users/"]');
fetch("/api/discord").then(r => r.json()).then((d) => {
    if (d.username)
        links.forEach(a => { a.textContent = `Discord: @${d.username}`; });
}).catch(() => { });
export {};
