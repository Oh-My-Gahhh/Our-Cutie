import * as THREE from "three";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
function sprite(draw, size) {
  const c = document.createElement("canvas"); c.width = c.height = 64; draw(c.getContext("2d"));
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), transparent: true, depthTest: false}));
  s.scale.setScalar(size); return s;
}
const blushDot = () => sprite(x => {
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(255,70,110,.7)"); g.addColorStop(1, "rgba(255,70,110,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
}, 0.045);
const heart = () => sprite(x => { x.fillStyle = "#ff5c9d"; x.font = "56px sans-serif"; x.textAlign = "center"; x.fillText("♥", 32, 52); }, 0.08);

export const ACTIONS = ["smile", "blush", "wink", "tilt", "wave", "shy", "jump", "surprised", "love", "dance", "spin"];

export function createEmoter(vrm, scene) {
  const s = vrm.meta.metaVersion === "0" ? 1 : -1, bone = n => vrm.humanoid.getNormalizedBoneNode(n);
  const baseY = vrm.scene.rotation.y, baseP = vrm.scene.position.y, head = vrm.humanoid.getRawBoneNode("head");
  const cheeks = [blushDot(), blushDot()], hearts = [];
  cheeks.forEach(c => { c.visible = false; scene.add(c); });
  let act = "", age = 0, hold = null, wait = 1 + Math.random() * 3, spawn = 0;
  const v = new THREE.Vector3(), turn = new THREE.Quaternion();
  const face = (name, value) => vrm.expressionManager?.setValue(name, value);
  const pose = (name, x, y, z) => bone(name)?.rotation.set(x, y, z);
  return {
    play(name = ACTIONS[Math.floor(Math.random() * ACTIONS.length)], at = null) { act = name; age = 0; hold = at; },
    remove() { [...cheeks, ...hearts].forEach(o => scene.remove(o)); hearts.length = 0; },
    update(dt, t, talking) {
      if (!act && !calm && (wait -= dt) < 0) { this.play(); wait = 3 + Math.random() * 4; }
      const p = act ? (hold ?? (age += Math.min(dt, 0.1)) / 4) : 0;
      if (p >= 1) act = "";
      const e = act ? Math.max(0, Math.min(1, p * 5, (1 - p) * 5)) : 0, is = n => act === n ? e : 0;
      const wave = is("wave"), shy = is("shy"), dance = is("dance"), lerp = THREE.MathUtils.lerp;
      pose("leftUpperArm", shy * 0.5 * s, 0, lerp(1.2 * s, 0.4 * s, dance * Math.abs(Math.sin(t * 3))));
      pose("rightUpperArm", shy * 0.5 * s, 0, lerp(lerp(-1.2 * s, 0.5 * s, wave), -0.4 * s, dance * Math.abs(Math.cos(t * 3))));
      pose("leftLowerArm", 0, 0, shy * 2.3 * s);
      pose("rightLowerArm", 0, 0, -shy * 2.3 * s + wave * (0.9 + Math.sin(t * 9) * 0.5) * s);
      pose("spine", Math.sin(t * 1.5) * 0.02 + shy * 0.08 * -s, 0, dance * Math.sin(t * 3) * 0.08);
      pose("head", 0, is("shy") * Math.sin(t * 2) * 0.15, Math.sin(t * 0.8) * 0.04 + is("tilt") * 0.25 + is("love") * -0.12);
      face("happy", Math.max(is("smile"), is("love"), dance, wave * 0.8, is("jump")));
      face("surprised", is("surprised"));
      face("relaxed", Math.max(is("blush"), shy, is("tilt")));
      face("blinkLeft", is("wink"));
      face("blink", t % 4 < 0.12 && act !== "wink" ? 1 : 0);
      face("aa", talking ? Math.abs(Math.sin(t * 11)) * 0.7 : 0);
      vrm.scene.position.y = baseP + is("jump") * Math.abs(Math.sin(p * Math.PI * 6)) * 0.08;
      vrm.scene.rotation.y = baseY + (act === "spin" ? THREE.MathUtils.smoothstep(p, 0.05, 0.6) * Math.PI * 2 : 0);
      vrm.update(dt);
      head.getWorldPosition(v);
      vrm.scene.parent?.getWorldQuaternion(turn);
      const blush = Math.max(is("blush"), shy, is("love"));
      cheeks.forEach((c, i) => {
        c.visible = blush > 0.01; c.material.opacity = blush;
        c.position.set(i ? 0.045 : -0.045, 0.022, 0.1).applyQuaternion(turn).add(v);
      });
      if (act === "love" && (spawn -= dt) < 0) {
        spawn = 0.3; const h = heart();
        h.position.set(v.x + (Math.random() - 0.5) * 0.4, v.y, v.z + 0.1);
        scene.add(h); hearts.push(h);
      }
      for (let i = hearts.length - 1; i >= 0; i--) {
        hearts[i].position.y += dt * 0.18;
        if ((hearts[i].material.opacity -= dt * 0.5) <= 0) { scene.remove(hearts[i]); hearts.splice(i, 1); }
      }
    }
  };
}
