import * as T from 'three';

/** A translucent double-sided curtain visible from either side of the safe circle. */
export function stormWall() {
  const mat = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } }, side:T.DoubleSide, transparent:true, depthWrite:false,
    vertexShader:`varying vec2 tex; void main(){
      tex=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`uniform float time; varying vec2 tex;
    void main(){
      float y=tex.y;
      float stripes=pow(.5+.5*cos(tex.x*502.655 + y*6. - time*1.6),9.);
      float wave=pow(.5+.5*cos(y*103. -time*2.8),18.);
      float glow=exp(-max(0.,y-.023)*43.);
      vec3 color=mix(vec3(.33,.16,1.),vec3(.39,.91,1.),glow+stripes*.46+wave*.3);
      gl_FragColor=vec4(color,(.31+glow*.52+stripes*.16+wave*.24)*(1.-smoothstep(.38,1.,y)));
    }`,
  });
  const wall = new T.Mesh(new T.CylinderGeometry(1,1,80,160,1,true),mat);
  wall.position.y = 38;
  wall.visible = false;
  return wall;
}
