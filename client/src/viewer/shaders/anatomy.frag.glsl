varying vec3 surfaceNormal;
varying vec3 world;
varying float depth;
uniform vec3 pigment;
uniform float kind;
uniform float gain;
uniform float hot;
uniform float crop;

float grain() {
  return fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec3 n = normalize(surfaceNormal);
  if (!gl_FrontFacing) n = -n;
  float rim = 1.0 - min(abs(n.z), 1.0);
  float edge = rim * rim * rim;
  float noise = grain() - 0.5;
  vec3 key = normalize(vec3(-0.54, 0.83, 0.45));
  float light = clamp(0.36 + dot(n, key) * 0.65, 0.0, 1.0);
  float spec = pow(max(0.0, dot(n, normalize(vec3(-0.42, 0.55, 0.96)))), 24.0);
  float side = pow(max(0.0, dot(n, normalize(vec3(0.86, 0.12, 0.73)))), 12.0);
  vec3 hue = mix(pigment, vec3(1.0, 0.53, 0.22), hot);
  vec3 cool = vec3(0.63, 0.92, 1.0);
  vec3 color;
  if (kind == 1.0) {
    float scan = pow(0.5 + 0.5 * cos(world.y * 2040.0), 12.0);
    color = pigment * (0.012 + 0.113 * light + 0.13 * spec + 0.1 * side +
      0.68 * rim * rim + 1.55 * edge + 0.038 * scan * (0.35 + rim)) * (1.0 + noise * 0.17);
  } else if (kind == 2.0) {
    color = hue * (0.27 + 0.57 * light + 0.62 * rim * rim + 0.17 * side + noise * 0.044);
  } else if (kind == 3.0) {
    float fade = clamp((depth + 10.6) * 0.69, 0.08, 1.0);
    color = hue * (0.24 + 0.62 * light + 0.32 * rim + 0.19 * side) * (0.20 + 0.80 * fade)
      + edge * 0.28 * cool * fade;
  } else {
    float fill = max(0.0, dot(n, normalize(vec3(0.75, 0.09, 0.32))));
    vec3 shadow = vec3(0.016, 0.042, 0.064);
    color = shadow + hue * (0.10 + 0.83 * light + 0.18 * fill + 0.14 * rim)
      + 0.3 * spec * vec3(1.0, 0.93, 0.84) + 0.15 * side * cool
      + edge * (0.32 * cool + 0.16 * hue) + noise * 0.036;
    if (kind == 4.0) {
      if (crop > 0.0 && smoothstep(0.125, 0.164, length(world)) > grain()) discard;
      color = mix(shadow, color, clamp((depth + 11.75) * 0.515, 0.17, 1.0));
    }
  }
  gl_FragColor = vec4(color * gain, 1.0);
}
