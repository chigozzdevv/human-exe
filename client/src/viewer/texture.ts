export const noise=`
  float hash(vec3 p){
    p=fract(p*.1031);
    p+=dot(p,p.zyx+31.32);
    return fract((p.x+p.y)*p.z);
  }
  float fleck(vec3 p) {
    vec3 i=floor(p),f=fract(p);
    vec3 u=f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),u.x),
      mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),u.x),u.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),u.x),
      mix(hash(i+vec3(0,1,1)),hash(i+1.),u.x),u.y),u.z);
  }
  float highlight(vec3 n) {
    float a=max(0.,dot(n,normalize(vec3(-.34,.39,1.))));
    float b=max(0.,dot(n,normalize(vec3(.63,.13,1.))));
    return pow(a,26.)*.23+pow(a,164.)*.48+pow(b,61.)*.21;
  }
  vec3 gradient(vec3 n, float h){
    float g=length(vec2(dFdx(h),dFdy(h)));
    return normalize(n+vec3(-dFdx(h),-dFdy(h),.0)/(1.+g));
  }`

export const endothelium=`
  vec2 wallCell(vec2 coordinate){
    vec2 base=floor(coordinate);
    vec2 f=coordinate-base;
    vec2 distances=vec2(9.);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 offset=vec2(float(i),float(j));
      vec2 id=offset+base;
      vec2 seed=.18+.64*vec2(hash(vec3(id,3.)),hash(vec3(id,8.)));
      vec2 delta=offset+seed-f;
      float d=dot(delta,delta);
      distances=vec2(min(distances.x,d),min(distances.y,max(distances.x,d)));
    }
    return sqrt(distances);
  }
`

export const lobules=`
  vec3 seed3(vec3 p) {
    p=fract(p*vec3(.1031,.103,.0973));
    p+=dot(p,p.yxz+33.33);
    return fract((p.xxy+p.yxx)*p.zyx);
  }
  vec3 septa(vec3 position) {
    vec3 base=floor(position),f=position-base;
    vec3 closest=vec3(8.,8.,0.);
    for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec3 tile=vec3(float(x),float(y),float(z));
      vec3 site=seed3(base+tile);
      vec3 d=tile+.15+.7*site-f;
      float r=dot(d,d);
      if(r<closest.x)closest=vec3(r,closest.x,site.x);
      else closest.y=min(closest.y,r);
    }
    vec2 d=sqrt(closest.xy);
    return vec3(d.y-d.x,d.x,closest.z);
  }`
