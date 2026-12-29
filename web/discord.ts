export {};
const links = document.querySelectorAll<HTMLAnchorElement>('a[href^="https://discord.com/users/"]');
fetch("/api/discord").then(r => r.json()).then((d: { username: string | null }) => {
  if (d.username) links.forEach(a => { a.textContent = `Discord: @${d.username}`; });
}).catch(() => {});
