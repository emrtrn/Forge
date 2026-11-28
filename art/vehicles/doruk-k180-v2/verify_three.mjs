// Standalone Playwright smoke. Local files are served from memory-backed routes.
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, sep } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const three = resolve(repo, 'node_modules/three');
const asset = resolve(repo, 'public/assets/vehicles/doruk-k180-v2/doruk-k180_v2.glb');
const origin = 'http://doruk.test';
const html = `<!doctype html><meta charset="utf-8"><style>*{margin:0}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>`;
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  const page = await browser.newPage({ viewport:{width:1100,height:750},deviceScaleFactor:1 });
  const errors = [];
  const unexpected = [];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
  await page.route('**/*',async route=>{
    const url = new URL(route.request().url());
    if(url.origin===origin && url.pathname==='/') return route.fulfill({contentType:'text/html',body:html});
    if(url.origin===origin && url.pathname==='/truck.glb') return route.fulfill({contentType:'model/gltf-binary',body:await readFile(asset)});
    if(url.origin===origin && url.pathname.startsWith('/three/')){
      const path=resolve(three,url.pathname.slice(7));
      if(path.startsWith(three+sep) && path.endsWith('.js')) return route.fulfill({contentType:'text/javascript',body:await readFile(path)});
    }
    unexpected.push(url.pathname);
    return route.abort();
  });
  await page.goto(origin);
  const stats = await page.evaluate(async ()=>{
    const THREE = await import('three');
    const {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js');
    const {RoomEnvironment} = await import('three/addons/environments/RoomEnvironment.js');
    const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(innerWidth,innerHeight);
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    document.body.append(renderer.domElement);
    const gltf=await new GLTFLoader().loadAsync('/truck.glb');
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(0x9ba2a5);
    const pmrem=new THREE.PMREMGenerator(renderer);
    scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;
    const sun=new THREE.DirectionalLight(0xfff2df,2.2);
    sun.position.set(3,7,4);
    scene.add(sun,gltf.scene);
    const camera=new THREE.PerspectiveCamera(31,innerWidth/innerHeight,.1,100);
    camera.position.set(6.25,3.48,8.4);
    camera.lookAt(0,1.20,-.14);
    const maps = new Map();
    const materials = new Map();
    gltf.scene.traverse(node=>{
      if(!node.isMesh)return;
      for(const m of [].concat(node.material)){
        materials.set(m.name,m.type);
        for(const k of ['map','roughnessMap','metalnessMap','normalMap']){
          if(m[k])maps.set(m[k].source.uuid,[m[k].image.width,m[k].image.height]);
        }
      }
    });
    for(const key of ['Wheel_FL','Wheel_FR','Wheel_RL','Wheel_RR','Socket_CargoAnchor','Socket_DriverSeat','Socket_CameraAnchor']){
      if(!gltf.scene.getObjectByName(key))throw new Error('Missing '+key);
    }
    await renderer.compileAsync(scene,camera);
    renderer.render(scene,camera);
    renderer.getContext().finish();
    return {revision:THREE.REVISION,embeddedTextureSizes:[...maps.values()],materials:Object.fromEntries(materials),
            meshBounds:new THREE.Box3().setFromObject(gltf.scene,true).getSize(new THREE.Vector3()).toArray(),
            webglError:renderer.getContext().getError()};
  });
  if(errors.length || unexpected.length || stats.webglError || stats.embeddedTextureSizes.length!==6) throw Error(JSON.stringify({errors,unexpected,stats}));
  await page.screenshot({path:resolve(here,'renders/Three-WebGL.png')});
  await writeFile(resolve(here,'three-validation.json'),JSON.stringify({...stats,errors,unexpected},null,2));
  console.log('Independent Three.js render passed',stats.revision);
} finally {
  await browser.close();
}
