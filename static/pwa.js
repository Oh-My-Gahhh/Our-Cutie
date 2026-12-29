if ("serviceWorker" in navigator)
    void navigator.serviceWorker.register("/sw.js");
let offer = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); offer = e; });
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
function add(parent, before) {
    if (!parent || installed)
        return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "install";
    b.textContent = "⤓ Install app";
    b.onclick = async () => {
        if (offer) {
            offer.prompt();
            offer = null;
        }
        else
            alert("iPhone or iPad: tap Share, then Add to Home Screen.\nOther browsers: open the menu and choose Install app or Add to Home screen.");
    };
    parent.insertBefore(b, before);
}
add(document.querySelector("#home header"), document.querySelector('#home header a[href="#login"]'));
add(document.querySelector("aside"), document.querySelector("#logout"));
export {};
