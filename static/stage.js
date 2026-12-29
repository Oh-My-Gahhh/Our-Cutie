import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {VRMLoaderPlugin, VRMUtils} from "@pixiv/three-vrm";
import {createEmoter} from "/static/emote.js";

const box = document.querySelector("#stage"), art = document.querySelector("#art");
const renderer = new THREE.WebGLRenderer({alpha: true, antialias: true});
box.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
const light = new THREE.DirectionalLight(0xffffff, 2);
light.position.set(1, 1, 2);
scene.add(light, new THREE.AmbientLight(0xffffff, 0.8));
const loader = new GLTFLoader();
loader.register(p => new VRMLoaderPlugin(p));
let top = 1.7, headY = 1.4, vrm, emoter, token = 0, talking = false;
renderer.domElement.addEventListener("pointerdown", () => emoter?.play());

window.stage = {
  talk: on => talking = on,
  play: (name, at) => emoter?.play(name, at),
  async show(slug, name) {
    const mine = ++token;
    if (vrm) { emoter?.remove(); emoter = null; scene.remove(vrm.scene); VRMUtils.deepDispose(vrm.scene); vrm = null; }
    // shown until (or instead of) a 3D model: your picture, else the initial
    art.textContent = name[0];
    const img = new Image();
    img.alt = name;
    img.onload = () => { if (mine === token && !vrm) art.replaceChildren(img); };
    img.src = `/static/avatars/${slug}.png`;
    try {
      const gltf = await loader.loadAsync(`/static/models/${slug}.vrm`);
      if (mine !== token) return;
      vrm = gltf.userData.vrm;
      VRMUtils.rotateVRM0(vrm);
      scene.add(vrm.scene);
      emoter = createEmoter(vrm, scene);
      vrm.scene.updateMatrixWorld(true);
      const head = vrm.humanoid.getNormalizedBoneNode("head").getWorldPosition(new THREE.Vector3());
      headY = head.y;
      top = new THREE.Box3().setFromObject(vrm.scene).max.y;
      art.textContent = "";
    } catch { /* no model file: keep the picture */ }
  }
};

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta(), t = clock.elapsedTime, w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // tall panel: whole body; wide panel: upper body, always with the top of the head
  const k = 0.536, bottom = camera.aspect < 0.8 ? 0 : headY - 0.6, view = top + 0.12 - bottom;
  camera.position.set(0, bottom + view / 2, Math.max(view / k, 0.9 / (k * camera.aspect)) + 0.15);
  camera.updateProjectionMatrix();
  emoter?.update(dt, t, talking);
  renderer.render(scene, camera);
});
