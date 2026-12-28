import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {VRMLoaderPlugin, VRMUtils} from "@pixiv/three-vrm";

const box = document.querySelector("#stage"), art = document.querySelector("#art");
const renderer = new THREE.WebGLRenderer({alpha: true, antialias: true});
box.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
const light = new THREE.DirectionalLight(0xffffff, 2);
light.position.set(1, 1, 2);
scene.add(light, new THREE.AmbientLight(0xffffff, 0.8));
const loader = new GLTFLoader();
loader.register(p => new VRMLoaderPlugin(p));
let vrm, token = 0, talking = false;

window.stage = {
  talk: on => talking = on,
  async show(slug, name) {
    const mine = ++token;
    if (vrm) { scene.remove(vrm.scene); VRMUtils.deepDispose(vrm.scene); vrm = null; }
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
      const s = vrm.meta.metaVersion === "0" ? 1 : -1;  // lower arms from T-pose
      vrm.humanoid.getNormalizedBoneNode("leftUpperArm").rotation.z = 1.2 * s;
      vrm.humanoid.getNormalizedBoneNode("rightUpperArm").rotation.z = -1.2 * s;
      scene.add(vrm.scene);
      vrm.scene.updateMatrixWorld(true);
      const head = vrm.humanoid.getNormalizedBoneNode("head").getWorldPosition(new THREE.Vector3());
      camera.position.set(0, head.y - 0.15, 1.5);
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
  camera.updateProjectionMatrix();
  if (vrm) {
    vrm.expressionManager?.setValue("aa", talking ? Math.abs(Math.sin(t * 11)) * 0.7 : 0);
    vrm.expressionManager?.setValue("blink", t % 4 < 0.12 ? 1 : 0);
    vrm.humanoid.getNormalizedBoneNode("spine").rotation.x = Math.sin(t * 1.5) * 0.015;
    vrm.update(dt);
  }
  renderer.render(scene, camera);
});
