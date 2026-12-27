#ifdef DEFORM
attribute vec3 delta;
uniform float weight;
#endif
varying vec3 surfaceNormal;
varying vec3 world;
varying float depth;

void main() {
  vec3 point = position;
  #ifdef DEFORM
  point += weight * delta;
  #endif
  vec4 view = modelViewMatrix * vec4(point, 1.0);
  surfaceNormal = normalMatrix * normal;
  world = (modelMatrix * vec4(point, 1.0)).xyz;
  depth = view.z;
  gl_Position = projectionMatrix * view;
}
