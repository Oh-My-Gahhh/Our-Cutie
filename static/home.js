import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {VRMLoaderPlugin, VRMUtils} from "@pixiv/three-vrm";
import {createEmoter} from "/static/emote.js";

const canvas = document.querySelector("#trio");
let renderer, scene, camera, loaded = false, px = 0, star = 1;
addEventListener("spotlight", e => star = e.detail);
const models = [];
canvas.addEventListener("pointerdown", () => models.forEach(m => m.emoter.play()));
addEventListener("pointermove", e => px = e.clientX / innerWidth - 0.5);

function setup() {
  loaded = true;
  renderer = new THREE.WebGLRenderer({canvas, alpha: true, antialias: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(1, 1, 2);
  scene.add(sun, new THREE.AmbientLight(0xffffff, 0.9));
  const loader = new GLTFLoader();
  loader.register(p => new VRMLoaderPlugin(p));
  ["citlali", "yaemiko", "tachyon"].forEach(async (slug, i) => {
    try {
      const vrm = (await loader.loadAsync(`/static/models/${slug}.vrm`)).userData.vrm;
      VRMUtils.rotateVRM0(vrm);
      const holder = new THREE.Group();
      holder.position.set((i - 1) * 0.75, 0, i === 1 ? 0.3 : 0);
      holder.add(vrm.scene);
      scene.add(holder);
      models.push({holder, i, emoter: createEmoter(vrm, scene)});
    } catch (e) { console.warn(`No 3D model for ${slug}`, e); }
  });
}

const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  const w = canvas.clientWidth, h = canvas.clientHeight, dt = clock.getDelta(), t = clock.elapsedTime;
  if (!w || !h) return;  // home page hidden: draw nothing
  if (!loaded) setup();
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const k = 2 * Math.tan(Math.PI / 12);
  camera.position.set(px * 0.5, 1.15, Math.max(1.35 / k, 2.3 / (k * camera.aspect)));
  camera.lookAt(0, 1.05, 0);
  camera.updateProjectionMatrix();
  for (const {holder, i, emoter} of models) {
    holder.rotation.y = px * 0.6 + (1 - i) * 0.12;
    holder.position.z += ((i === star ? 0.45 : 0) - holder.position.z) * 0.08;
    emoter.update(dt, t + i * 1.3, false);
  }
  renderer.render(scene, camera);
}
frame();
