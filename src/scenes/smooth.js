// Smooth edges (multisampling) for a scene that also has glow added to it.
// Everything is drawn on one multisampled surface. Three.js drops the colors
// on such a surface after every draw, so whatever goes on top must bring the
// picture so far along, as a backdrop in the same draw. The depth stays, so a
// plane can still be hidden by the globe.
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

export function createSmoothPasses(camera, width, height) {
  const surface = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
  const material = new THREE.ShaderMaterial({
    uniforms: { tMap: { value: null } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D tMap; varying vec2 vUv; void main() { gl_FragColor = texture2D(tMap, vUv); }',
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  });
  const quad = new FullScreenQuad(material);
  const copy = (renderer, from, to) => {
    material.uniforms.tMap.value = from.texture;
    renderer.setRenderTarget(to);
    quad.render(renderer);
  };

  class SmoothPass extends Pass {
    constructor(scene, onTop) {
      super();
      this.scene = scene;
      this.needsSwap = false;
      if (onTop) { // draw over the picture so far, instead of a new one
        this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material.clone());
        this.backdrop.frustumCulled = false;
        this.backdrop.renderOrder = -1000; // before everything else
        scene.add(this.backdrop);
      }
    }

    render(renderer, writeBuffer, readBuffer) {
      const { autoClear } = renderer;
      renderer.autoClear = false;
      renderer.setRenderTarget(surface);
      if (this.backdrop) this.backdrop.material.uniforms.tMap.value = readBuffer.texture;
      else renderer.clear();
      renderer.render(this.scene, camera);
      copy(renderer, surface, readBuffer);
      renderer.autoClear = autoClear;
    }
  }

  return {
    pass: (scene, onTop = false) => new SmoothPass(scene, onTop),
    dispose() {
      surface.dispose();
      material.dispose();
      quad.dispose();
    },
  };
}
