// ---------- Mannequin réaliste : corps MakeHuman (CC0) skinné, piloté par le moteur de poses de l'appli ----------
(function(){
if(!window.T3||!window.AN||!document.getElementById('bodymeta'))return;
const T=window.T3.THREE,{RoundedBoxGeometry}=window.T3;
const V3=(x,y,z)=>new T.Vector3(x,y,z);
// moteur : x avant, y bas, z gauche (cm)  ->  scène : X gauche, Y haut, Z avant
const cv=p=>V3(p[2],-p[1],p[0]);
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};

// ---------- données du corps ----------
function b64(s){const bin=atob(s),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u.buffer}
const META=JSON.parse(document.getElementById('bodymeta').textContent),BUF=b64(document.getElementById('bodybin').textContent.replace(/\s+/g,''));
function arr(n){const o=META.off[n],C={int16:Int16Array,int8:Int8Array,uint8:Uint8Array,uint16:Uint16Array}[o[2]];return new C(BUF,o[0],o[1])}

// ---------- textures (images intégrées à la page) : chargées en arrière-plan, l'image se met à jour à leur arrivée ----------
let TEXN=0;const TX={};
function tex(id,srgb,rep){if(TX[id])return TX[id];const t=new T.Texture();t.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;t.anisotropy=8;if(rep)t.wrapS=t.wrapT=T.RepeatWrapping;
 const el=document.getElementById(id);if(el){TEXN++;const im=new Image();im.onload=im.onerror=()=>{t.image=im;t.needsUpdate=true;if(--TEXN==0&&window.AN&&AN.repaint)AN.repaint()};im.src=el.textContent.trim()}return TX[id]=t}
// grain de peau : pores et fines ridules, répétés sur tout le corps (relief calculé une fois)
function poreTex(){const n=256,h=new Float32Array(n*n);let s=7;const rnd=()=>(s=(s*16807)%2147483647)/2147483647,P=[];
 for(let i=0;i<520;i++)P.push([rnd()*n,rnd()*n,.7+rnd()*.6]);
 const cell=new Float32Array(n*n);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){let a=1e9,b=1e9,w=1;for(const q of P){let dx=Math.abs(x-q[0]),dy=Math.abs(y-q[1]);if(dx>n/2)dx=n-dx;if(dy>n/2)dy=n-dy;const d=dx*dx+dy*dy;if(d<a){b=a;a=d;w=q[2]}else if(d<b)b=d}
  a=Math.sqrt(a);b=Math.sqrt(b);cell[y*n+x]=Math.min(1,(b-a)/3.2)*.8-Math.exp(-a*a/(2.2*w))*1.1}
 h.set(cell);const d=new Uint8Array(n*n*4),H=(x,y)=>h[((y+n)%n)*n+(x+n)%n];
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const gx=(H(x-1,y)-H(x+1,y))*.5,gy=(H(x,y-1)-H(x,y+1))*.5,i=(y*n+x)*4;d[i]=128+gx*120;d[i+1]=128+gy*120;d[i+2]=128+h[y*n+x]*90;d[i+3]=255}
 const t=new T.DataTexture(d,n,n,T.RGBAFormat);t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.anisotropy=8;t.needsUpdate=true;return t}

const v4=()=>[0,0,0,0].map(()=>new T.Vector4());
const U={uP:{value:v4()},uS:{value:v4()},uF:{value:v4()},uBL:{value:v4()},uBR:{value:v4()},uGlow:{value:0},uTime:{value:0},uShow:{value:1},uPore:{value:null}};
const C=T.ShaderChunk;
// lumière qui diffuse sous la peau : chaque couleur « déborde » plus ou moins dans l'ombre (rouge surtout), et traverse oreilles et doigts
const SCAT=C.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
`vec3 nlS=mix(vec3(dot(geometryNormal,directLight.direction)),vec3(dot(gNs,directLight.direction)),vec3(.62,.30,.18));
 vec3 wr=vec3(.34,.13,.07);vec3 sc=clamp((nlS+wr)/(1.+wr),0.,1.);sc=pow(sc,1.+wr);
 float bk=clamp(dot(-gNs,directLight.direction)*.8+.2,0.,1.);
 reflectedLight.directDiffuse += directLight.color*(sc+bk*gThin*vec3(.55,.10,.04))*BRDF_Lambert( material.diffuseColor );`);
const LBEG=C.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap[^;]*?\)) : 1\.0;/,
 'if(directLight.visible&&receiveShadow){float sh_=$1;directLight.color*=vec3(pow(sh_,.60),pow(sh_,.90),sh_);}');
const HEADV='attribute vec4 mA0;attribute vec4 mA1;attribute vec4 mA2;attribute vec4 mA3;attribute vec4 tint;uniform vec4 uBL[4];uniform vec4 uBR[4];varying vec4 vM0;varying vec4 vM1;varying vec4 vM2;varying vec4 vM3;varying vec4 vT;varying vec3 vLP;varying vec3 vLN;',
 BODYV=`vM0=mA0;vM1=mA1;vM2=mA2;vM3=mA3;vT=tint;vLP=position;vLN=normal;
 {float bl=dot(mA0,uBL[0])+dot(mA1,uBL[1])+dot(mA2,uBL[2])+dot(mA3,uBL[3]),br=dot(mA0,uBR[0])+dot(mA1,uBR[1])+dot(mA2,uBR[2])+dot(mA3,uBR[3]);
 transformed+=normal*(mix(br,bl,smoothstep(-1.,1.,position.x))-tint.a*.55);}`,
 HEADF=`uniform vec4 uP[4];uniform vec4 uS[4];uniform vec4 uF[4];uniform float uGlow;uniform float uTime;uniform float uShow;uniform sampler2D uPore;
 varying vec4 vM0;varying vec4 vM1;varying vec4 vM2;varying vec4 vM3;varying vec4 vT;varying vec3 vLP;varying vec3 vLN;vec3 gNs;float gThin;float gAO;
 float mk(vec4 u[4]){return clamp(dot(vM0,u[0])+dot(vM1,u[1])+dot(vM2,u[2])+vM3.x*u[3].x+vM3.y*u[3].y+vM3.z*u[3].z,0.,1.);}
 float gP;float gS;`,
 MASKS='gP=smoothstep(.22,.80,mk(uP))*uShow;gS=smoothstep(.25,.85,mk(uS))*uShow*(1.-gP);',
 GLOW=`{float pul=.72+.28*sin(uTime*4.2);float fr=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.);
  totalEmissiveRadiance+=vec3(1.,.60,.14)*gP*GK*(.05+.17*uGlow*pul)*(1.+1.6*fr)+vec3(.95,.34,.12)*gS*GK*(.03+.07*uGlow)*(1.+1.6*fr);}`,
 OCC=`{vec3 ao3=mix(vec3(gAO),pow(vec3(gAO),vec3(.62,.88,1.)),.8);reflectedLight.indirectDiffuse*=ao3;reflectedLight.indirectSpecular*=gAO*gAO;reflectedLight.directDiffuse*=mix(vec3(1.),ao3,.45);reflectedLight.directSpecular*=mix(1.,gAO,.7);}`;
function skinMaterial(){
 U.uPore.value=poreTex();
 const m=new T.MeshPhysicalMaterial({map:tex('sk_d',1),normalMap:tex('sk_n'),roughness:1,metalness:0,ior:1.4,clearcoat:.22,clearcoatRoughness:.38,sheen:.14,sheenRoughness:.42,sheenColor:new T.Color(0xffd9c2)});
 m.normalScale.set(1.05,1.05);
 m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\n'+HEADV).replace('#include <begin_vertex>','#include <begin_vertex>\n'+BODYV);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\n'+HEADF)
  .replace('#include <map_fragment>',`vec4 dT=texture2D(map,vMapUv);vec4 nT=texture2D(normalMap,vNormalMapUv);vec3 po=texture2D(uPore,vNormalMapUv*34.).xyz*2.-1.;
   diffuseColor.rgb*=dT.rgb;gAO=vT.x;gThin=vT.y;${MASKS}
   diffuseColor.rgb*=1.+po.z*.05*(1.-vT.z*.5);
   diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.22,.98,.52)+vec3(.055,.028,.0),gP*(.55+.3*uGlow));
   diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.18,.84,.62)+vec3(.03,.006,.0),gS*(.5+.2*uGlow));
   diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.10,1.0,.80),mk(uF)*(1.-gP)*.35);`)
  .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(nT.b-po.z*.05,.2,.95);')
  .replace('#include <normal_fragment_maps>',`gNs=nonPerturbedNormal;vec3 mapN;mapN.xy=(nT.xy*2.-1.)*normalScale+po.xy*.26*(1.-vT.z*.6);mapN.z=sqrt(max(.06,1.-dot(mapN.xy,mapN.xy)));normal=normalize(tbn*mapN);`)
  .replace('#include <clearcoat_normal_fragment_maps>','#ifdef USE_CLEARCOAT\n clearcoatNormal=normalize(mix(gNs,normal,.75));\n#endif')
  .replace('#include <emissivemap_fragment>','#define GK 1.\n'+GLOW)
  .replace('#include <lights_physical_pars_fragment>',SCAT).replace('#include <lights_fragment_begin>',LBEG)
  .replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\n material.clearcoat*=1.-vT.z*.8;')
  .replace('#include <aomap_fragment>',OCC)};
 return m}
// short : tissu noir, plis réels, liseré et bande latérale dorés
function shortMaterial(){
 const m=new T.MeshPhysicalMaterial({map:tex('sh_d'),normalMap:tex('sh_n'),roughness:.86,metalness:0,sheen:.55,sheenRoughness:.55,sheenColor:new T.Color(0x3b3834),side:T.DoubleSide});m.normalScale.set(1.1,1.1);
 m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\n'+HEADV).replace('#include <begin_vertex>','#include <begin_vertex>\n'+BODYV);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\n'+HEADF)
  .replace('#include <map_fragment>',`float lu=texture2D(map,vMapUv).r;gAO=vT.x;gThin=0.;gNs=vec3(0.);${MASKS}gP*=.5;gS*=.5;
   vec3 fab=vec3(.020,.0195,.0205)*(.55+.9*lu);
   float side=smoothstep(.86,.93,vLN.x*sign(vLP.x));float st=side*smoothstep(1.5,1.25,abs(vLP.z+.6));
   diffuseColor.rgb=mix(fab,vec3(.58,.36,.09)*(.6+.5*lu),st*step(vLP.y,WAIST-3.));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.40,.12)*(.6+.5*lu),smoothstep(WAIST-1.9,WAIST-1.7,vLP.y)*(1.-smoothstep(WAIST-.75,WAIST-.55,vLP.y))*.0);`.replace(/WAIST/g,META.waist.toFixed(2)))
  .replace('#include <emissivemap_fragment>','#define GK .55\n'+GLOW).replace('#include <aomap_fragment>',OCC)};
 return m}
// cheveux courts en dégradé : 12 couches de mèches au-dessus du cuir chevelu
function shells(g,n){const o=new T.BufferGeometry(),N=g.attributes.position.count;for(const k in g.attributes){const a=g.attributes[k],b=new a.array.constructor(a.array.length*n);for(let l=0;l<n;l++)b.set(a.array,l*a.array.length);o.setAttribute(k,new T.BufferAttribute(b,a.itemSize,a.normalized))}
 const la=new Float32Array(N*n),ix=[];for(let l=0;l<n;l++){for(let i=0;i<N;i++)la[l*N+i]=(l+1)/n;for(let i=0;i<g.index.count;i++)ix.push(g.index.array[i]+l*N)}
 o.setAttribute('lay',new T.BufferAttribute(la,1));o.setIndex(ix);return o}
function hairMaterial(){const m=new T.MeshPhysicalMaterial({color:0xffffff,roughness:.62,sheen:.25,sheenRoughness:.4,sheenColor:new T.Color(0x5a4030),transparent:true,depthWrite:false,envMapIntensity:.55});
 m.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 tint;attribute float lay;varying vec4 vT;varying float vL;varying vec2 vHU;')
  .replace('#include <begin_vertex>',`#include <begin_vertex>
   vT=tint;vL=lay;vHU=uv;{float len=tint.z*1.0;vec3 cb=normalize(vec3(position.x*.05,-.15,.85));cb-=normal*dot(cb,normal);transformed+=normal*len*lay+cb*len*lay*lay*.55;}`);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
   varying vec4 vT;varying float vL;varying vec2 vHU;float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`)
  .replace('#include <map_fragment>',`vec2 g=mat2(.83,.56,-.56,.83)*vHU*1150.+.35*sin(vHU.yx*260.),c=floor(g),q=fract(g)-.5;float r=h1(c),r2=h1(c+7.3);q+=(vec2(r,r2)-.5)*.7;
   float hL=mix(.45,1.,r)*smoothstep(.10,.85,vT.y+(r2-.5)*.7);float th=mix(.60,.20,vL/max(.05,hL))*smoothstep(.0,.5,vT.y+r*.2);float ed=smoothstep(.12,.62,vT.y);float px=max(fwidth(g.x),fwidth(g.y)),aH=(vL>hL||length(q)>th)?0.:1.,aM=clamp((ed*1.02-vL)/.42,0.,1.)*mix(.85,.10,vL*vL*.4+vL*.6)*smoothstep(0.,.35,ed);
   aM*=1.-.55*pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.);diffuseColor.a=mix(max(aH,aM*.72),aM,smoothstep(.8,1.7,px));if(diffuseColor.a<.01)discard;
   float cl=h1(floor(vHU*90.));diffuseColor.rgb=mix(vec3(.022,.014,.009),vec3(.080,.050,.030),mix(r2,.5,smoothstep(.8,1.7,px))*.6+cl*.2)*mix(.30,1.25,vL);`)};
 return m}
// ---------- construction du corps : peau, short, yeux, sourcils, cils sur le même squelette ----------
function buildBody(){
 const geo=n=>{const g=new T.BufferGeometry(),N=META.nv[n];
  g.setAttribute('position',new T.BufferAttribute(Float32Array.from(arr(n+'_pos'),v=>v/100),3));g.setAttribute('normal',new T.BufferAttribute(Float32Array.from(arr(n+'_nrm'),v=>v/127),3));
  g.setAttribute('uv',new T.BufferAttribute(Float32Array.from(arr(n+'_uv'),v=>v/65535),2));
  g.setAttribute('skinIndex',new T.BufferAttribute(Uint16Array.from(arr(n+'_j')),4));g.setAttribute('skinWeight',new T.BufferAttribute(Float32Array.from(arr(n+'_w'),v=>v/255),4));
  if(META.off[n+'_c'])g.setAttribute('tint',new T.BufferAttribute(new Uint8Array(arr(n+'_c')),4,true));
  if(META.off[n+'_m']){const mm=arr(n+'_m');for(let k=0;k<4;k++){const a=new Uint8Array(N*4);for(let i=0;i<N;i++)for(let c=0;c<4;c++)a[i*4+c]=mm[i*16+k*4+c];g.setAttribute('mA'+k,new T.BufferAttribute(a,4,true))}}
  g.setIndex(new T.BufferAttribute(new Uint16Array(arr(n+'_t')),1));return g};
 const bones=META.bones.map(b=>{const o=new T.Bone();o.name=b.n;return o}),BY={};
 META.bones.forEach((b,i)=>{BY[b.n]=i;const h=V3(b.h[0],b.h[1],b.h[2]);if(b.p<0)bones[i].position.copy(h);else{const ph=META.bones[b.p].h;bones[i].position.copy(h).sub(V3(ph[0],ph[1],ph[2]));bones[b.p].add(bones[i])}});
 const mesh=new T.SkinnedMesh(geo('sk'),skinMaterial());mesh.add(bones[0]);mesh.updateMatrixWorld(true);const skel=new T.Skeleton(bones);mesh.bind(skel);
 const add=(n,m,sh)=>{const o=new T.SkinnedMesh(n=='ha'?shells(geo(n),12):geo(n),m||hairMaterial());o.bind(skel,mesh.bindMatrix);o.frustumCulled=false;o.castShadow=!!sh;o.receiveShadow=true;mesh.add(o);return o};
 mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
 const shorts=add('sh',shortMaterial(),1);
 const ey=add('ey',new T.MeshPhysicalMaterial({map:tex('ey_d',1),roughness:.35,envMapIntensity:.9,color:0xe6e0da}));ey.receiveShadow=false;
 ey.material.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vLP;').replace('#include <begin_vertex>','#include <begin_vertex>\nvLP=position;');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vLP;').replace('#include <map_fragment>',`#include <map_fragment>
   diffuseColor.a=1.;diffuseColor.rgb*=mix(.32,1.,1.-smoothstep(-.1,.75,vLP.y-${META.eye[1].toFixed(3)}))*mix(.38,1.,smoothstep(-.78,-.42,vLP.y-${META.eye[1].toFixed(3)}))*mix(1.,.6,smoothstep(.55,1.35,abs(abs(vLP.x)-${Math.abs(META.eye[0]).toFixed(3)})));`)};
 const co=add('co',new T.MeshPhysicalMaterial({color:0,roughness:.04,ior:1.45,envMapIntensity:1.5,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));co.renderOrder=1;co.receiveShadow=false;
 const hair=(n,id,c)=>{const o=add(n,new T.MeshStandardMaterial({map:tex(id,1),color:c,roughness:.7,transparent:true,depthWrite:false,side:T.DoubleSide}));o.renderOrder=2;o.material.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>','diffuseColor.a*=texture2D(map,vMapUv).a;')};return o};
 add('ha',null,0).renderOrder=3;hair('br','br_d',0x2a1b12);hair('la','la_d',0x0d0806);
 return{mesh,shorts,bones,BY}}

// ---------- repères du squelette au repos ----------
function restInfo(BY){const H=n=>{const b=META.bones[BY[n]].h;return V3(b[0],b[1],b[2])},I={};
 I.hipc=H('upperleg01.L').add(H('upperleg01.R')).multiplyScalar(.5);I.rootH=H('root');
 I.trunkUp=H('neck01').sub(I.hipc).normalize();
 for(const s of['L','R']){const sg=s=='L'?1:-1;
  const sh=H('upperarm01.'+s),el=H('lowerarm01.'+s),wr=H('wrist.'+s),k2=H('finger2-1.'+s),k3=H('finger3-1.'+s),k5=H('finger5-1.'+s);
  const ua=el.clone().sub(sh).normalize(),fa=wr.clone().sub(el).normalize(),hd=k3.clone().sub(wr).normalize();
  // pli du coude vers l'avant : axe = bras × avant
  const bend0=V3(0,0,1).sub(ua.clone().multiplyScalar(ua.z)).normalize();
  const kn=k2.clone().sub(k5).normalize();
  let pn=hd.clone().cross(kn).normalize();if(pn.x*sg>0)pn.negate();   // paume vers le dedans
  const kmid=k2.clone().add(k5).multiplyScalar(.5);
  const grip=kmid.clone().addScaledVector(pn,2.7).addScaledVector(hd,-.6);
  I[s]={ua,fa,hd,bend0,hin0:ua.clone().cross(bend0).normalize(),kn,pn,grip,wr,
   th:H('upperleg02.'+s).sub(H('upperleg01.'+s)).normalize(),thA:H('lowerleg01.'+s).sub(H('upperleg01.'+s)).normalize(),
   sh_:H('foot.'+s).sub(H('lowerleg01.'+s)).normalize(),ft:H('toe1-1.'+s).sub(H('foot.'+s)).normalize()}}
 return I}
// rotation qui envoie le repère (a0,b0) sur (a,b)
const M1=new T.Matrix4(),M2=new T.Matrix4();
function frameQ(a0,b0,a,b,out){const x0=a0.clone().normalize(),y0=b0.clone().sub(x0.clone().multiplyScalar(b0.dot(x0))).normalize(),z0=x0.clone().cross(y0);
 const x1=a.clone().normalize(),y1=b.clone().sub(x1.clone().multiplyScalar(b.dot(x1))).normalize(),z1=x1.clone().cross(y1);
 M1.makeBasis(x1,y1,z1);M2.makeBasis(x0,y0,z0).transpose();return(out||new T.Quaternion()).setFromRotationMatrix(M1.multiply(M2))}
const perp=(v,d)=>v.clone().sub(d.clone().multiplyScalar(v.dot(d)));

// ---------- haltère à disques (charte : disques or et cuivre) ----------
function dumbbell(){const g=new T.Group(),chrome=new T.MeshStandardMaterial({color:0xd8d2c6,metalness:1,roughness:.22}),
 knurl=new T.MeshStandardMaterial({color:0x8e877c,metalness:1,roughness:.55}),
 gold=new T.MeshPhysicalMaterial({color:0xc99a34,metalness:.85,roughness:.32,clearcoat:.6,clearcoatRoughness:.25}),
 copper=new T.MeshPhysicalMaterial({color:0xb4643a,metalness:.8,roughness:.34,clearcoat:.6,clearcoatRoughness:.25}),
 dark=new T.MeshStandardMaterial({color:0x1e1c1b,metalness:.3,roughness:.6});
 const cyl=(r,l,m,y)=>{const o=new T.Mesh(new T.CylinderGeometry(r,r,l,40),m);o.position.y=y;o.castShadow=true;o.receiveShadow=true;g.add(o);return o};
 cyl(1.25,35,chrome,0);cyl(1.45,12.5,knurl,0);
 for(const s of[-1,1]){cyl(2.1,1.6,chrome,s*7.4);cyl(9.6,2.2,copper,s*9.4);cyl(4,2.3,dark,s*9.4);cyl(8.2,1.7,gold,s*11.4);cyl(3.4,1.8,dark,s*11.4);cyl(2.3,2.4,chrome,s*13.5)}
 return g}

// ---------- accessoires du moteur (banc, lit, chaise, tapis) ----------
function propMeshes(X){const g=new T.Group(),M={pr:new T.MeshPhysicalMaterial({color:0x16130f,roughness:.55,clearcoat:.12,clearcoatRoughness:.5,envMapIntensity:.3}),
 pr2:new T.MeshStandardMaterial({color:0x2a2622,metalness:.45,roughness:.45,envMapIntensity:.5}),mat:new T.MeshStandardMaterial({color:0x2b1d14,roughness:.95}),
 wall:new T.MeshStandardMaterial({color:0x1a1816,roughness:.9})};
 (X.pr||[]).forEach(q=>AN.boxes(q,X).forEach(b=>{const w=b.z1-b.z0,h=b.y1-b.y0,d=b.x1-b.x0,r=Math.min(b.r||0,w/2-.01,h/2-.01,d/2-.01);
  const geo=r>.3?new RoundedBoxGeometry(w,h,d,3,r):new RoundedBoxGeometry(w,h,d,1,.05),o=new T.Mesh(geo,M[q.c=='wall'?'wall':b.c]||M.pr);
  o.position.set((b.z0+b.z1)/2,-(b.y0+b.y1)/2,(b.x0+b.x1)/2);o.castShadow=true;o.receiveShadow=true;if(q.c=='wall')o.name='wall';g.add(o)}));return g}

const tmpQ=new T.Quaternion(),tmpQ2=new T.Quaternion(),tmpV=new T.Vector3();
function setWorld(st,name,q){const b=st.B.bones[st.B.BY[name]],p=b.parent;p.updateWorldMatrix(true,false);p.getWorldQuaternion(tmpQ2);b.quaternion.copy(tmpQ2.invert().multiply(q))}
function local(st,name,q){st.B.bones[st.B.BY[name]].quaternion.copy(q)}
const ID=new T.Quaternion();

const top0=X=>(X.pr||[]).some(q=>q.c=='mat'||q.c=='matt');
// pose complète à partir des points 3D du moteur
function applyPose(st,X,r){const Q=r.Q,p={},I=st.I;for(const k in Q.p)p[k]=cv(Q.p[k]);
 if(top0(X)&&Math.abs(p.nb.y-p.hp.y)<34)for(const k of'aA')for(const[n,m]of[['e',5.5],['w',5.5],['h',5]])if(p[k+n].y<m)p[k+n].y=m;
 const B=st.B;B.bones.forEach(b=>b.quaternion.identity());
 const up=p.nb.clone().sub(p.hp).normalize(),lat=cv(Q.lat).normalize(),fwd=up.clone().cross(lat).normalize().negate();
 // tronc : légère répartition dans la colonne pour un dos naturel
 const qT=frameQ(I.trunkUp,V3(1,0,0),up,lat);
 const root=B.bones[0];root.quaternion.copy(qT);root.position.copy(p.hp.clone().sub(I.hipc.clone().sub(I.rootH).applyQuaternion(qT)));
 // tête
 const hu=cv(Q.hu).normalize(),fc=cv(Q.face).normalize(),qH=frameQ(V3(0,1,0),V3(0,0,1),hu,fc);
 root.updateMatrixWorld(true);
 setWorld(st,'neck01',qT.clone().slerp(qH,.35));setWorld(st,'neck03',qT.clone().slerp(qH,.75));setWorld(st,'head',qH);
 // jambes
 for(const[s,k]of[['L','l'],['R','L']]){const i=I[s],h=p[k+'h'],kn=p[k+'k'],an=p[k+'a'],to=p[k+'t'];
  const th=kn.clone().sub(h).normalize(),sh=an.clone().sub(kn).normalize();
  let hin=th.clone().cross(sh);const bend=hin.length();const hfb=perp(lat,th).normalize(),wb=ss(.05,.25,bend);
  hin=bend>.01?hin.normalize().multiplyScalar(wb).add(hfb.multiplyScalar(1-wb)).normalize():hfb;
  setWorld(st,'upperleg01.'+s,frameQ(i.thA,V3(1,0,0),th,hin));
  setWorld(st,'lowerleg01.'+s,frameQ(i.sh_,V3(1,0,0),sh,perp(hin,sh)));
  let ft=to?to.clone().sub(an).normalize():fwd.clone();
  if((k=='l'?r.P.f:r.P.F)==null&&Q.p[k+'a'][1]>-12){const hz=V3(ft.x,0,ft.z);if(hz.length()>.2)ft=hz.normalize().multiplyScalar(.97).add(V3(0,-.24,0)).normalize()}setWorld(st,'foot.'+s,frameQ(i.ft,V3(1,0,0),ft,perp(hin,ft)))}
 // bras + mains + haltères
 const Bd=X.db||{},hold=Bd.h=='aA'?'aA':Bd.h=='a'?'a':Bd.h=='A'?'A':Bd.h=='c'?'aA':'';
 const sup=/^Curl(?! marteau| Zottman| croisé)/.test(st.name||'');
 const axes={},flats=[];
 for(const[s,k]of[['L','a'],['R','A']]){const i=I[s],sg=s=='L'?1:-1,sh=p[k+'s'],el=p[k+'e'],wr=p[k+'w'],hd=p[k+'h'];
  const ua=el.clone().sub(sh).normalize(),fa=wr.clone().sub(el).normalize();
  // pli du coude
  let bd=perp(fa,ua);const bl=bd.length();
  let fb=perp(fwd,ua);if(fb.length()<.35)fb=perp(up,ua);fb.normalize();
  bd=bl>.02?bd.normalize():fb.clone();const wb=ss(.1,.4,bl);const bend=bd.multiplyScalar(wb).add(fb.multiplyScalar(1-wb)).normalize();
  const hin=ua.clone().cross(bend).normalize();
  // clavicule : monte quand le bras passe au-dessus de l'horizontale
  const elev=Math.max(0,ua.dot(up)+.15);setWorld(st,'clavicle.'+s,new T.Quaternion().setFromAxisAngle(fwd,sg*elev*.22).multiply(qT));
  setWorld(st,'upperarm01.'+s,frameQ(i.ua,i.hin0,ua,hin));
  const qFa=frameQ(i.fa,i.hin0,fa,perp(hin,fa).length()>.05?perp(hin,fa):perp(fb,fa));
  // orientation de la main : axe des jointures = axe de l'haltère
  let hdir=hd.clone().sub(wr).normalize();const kn0=i.kn.clone().applyQuaternion(qFa),holds=hold.indexOf(k)>=0;
  let kt=perp(kn0,hdir).normalize(),flat=false;
  if(!holds&&fa.y<-.8&&Math.abs(up.y)<.62){const wy=wr.y,tops=[0];(X.pr||[]).forEach(q=>{if(q.c=='bed')tops.push(q.h||48);if(q.c=='chair')tops.push(46)});
   if(tops.some(t=>Math.abs(wy-t)<11)){flat=true;flats.push([s,Math.max(...tops.filter(t=>Math.abs(wy-t)<11))]);hdir=V3(up.x,0,up.z).normalize();kt=V3(0,1,0).cross(hdir).normalize().multiplyScalar(-sg);const pd=hdir.clone().cross(kt);if(pd.dot(V3(0,-1,0))*(i.hd.clone().cross(i.kn).dot(i.pn))<0)kt.negate();hdir.y=-.10;hdir.normalize()}}
  if(holds){let a;const J=Q.J,fan=J[(Bd.h=='c'?'a':k)+'f'],w=Bd.h=='c'?(Bd.w!=null?Bd.w:1):((k=='A'?r.P.W:r.P.w)!=null?(k=='A'?r.P.W:r.P.w):(Bd.w!=null?Bd.w:0));
   const dr=x=>[Math.sin(x*Math.PI/180),Math.cos(x*Math.PI/180)];
   if(Bd.o=='a')a=cv(Q.mv(dr(fan)));else if(Bd.o=='t')a=up.clone();else{const ax=cv(Q.ax),m=cv(Q.mv(dr(fan+90)));a=ax.multiplyScalar(1-w).add(m.multiplyScalar(w))}
   a.normalize();axes[k]=a.clone();
   let at=perp(a,hdir);if(at.length()>.2){at.normalize();
    if(w<.5&&Bd.o!='t'&&Bd.o!='a'){const wantLat=sup?sg:-sg;if(at.dot(lat)*wantLat<0)at.negate()}else if(at.dot(kt)<0)at.negate();
    kt=at}}
  // torsion de l'avant-bras répartie (radius/cubitus) puis poignet
  const tw=Math.atan2(kn0.clone().cross(kt).dot(fa),kn0.dot(kt));
  setWorld(st,'lowerarm01.'+s,new T.Quaternion().setFromAxisAngle(fa,tw*.3).multiply(qFa));
  setWorld(st,'lowerarm02.'+s,new T.Quaternion().setFromAxisAngle(fa,tw*.7).multiply(qFa));
  setWorld(st,'wrist.'+s,frameQ(i.hd,i.kn,hdir,kt));
  // doigts : prise fermée sur la poignée, ou main relâchée
  const cl=holds?[1.05,1.25,.85]:flat?[-.06,.04,.02]:[.25,.35,.2];
  for(let f=2;f<=5;f++){const b0=META.bones[st.B.BY['finger'+f+'-1.'+s]],fd=V3(b0.t[0]-b0.h[0],b0.t[1]-b0.h[1],b0.t[2]-b0.h[2]).normalize(),ax=fd.clone().cross(i.pn).normalize();
   for(let j=1;j<=3;j++)local(st,'finger'+f+'-'+j+'.'+s,new T.Quaternion().setFromAxisAngle(ax,cl[j-1]*(1+(f-3)*.06)))}
  {const b0=META.bones[st.B.BY['finger1-2.'+s]],fd=V3(b0.t[0]-b0.h[0],b0.t[1]-b0.h[1],b0.t[2]-b0.h[2]).normalize(),ax=fd.clone().cross(i.pn).normalize();
   local(st,'finger1-2.'+s,new T.Quaternion().setFromAxisAngle(ax,holds?.55:.15));local(st,'finger1-3.'+s,new T.Quaternion().setFromAxisAngle(ax,holds?.6:.15))}}
 root.updateMatrixWorld(true);
 // pieds au sol quand le moteur les pose au sol
 const grounded=Math.max(Q.p.la[1],Q.p.La[1])>-14&&Math.min(Q.p.la[1],Q.p.La[1])>-30;
 if(grounded){let mn=1e9;st.soles.forEach(o=>{tmpV.copy(o.o).applyMatrix4(o.b.matrixWorld);mn=Math.min(mn,tmpV.y)});root.position.y-=mn;root.updateMatrixWorld(true)}
 // à quatre pattes : genoux et paumes posés sur la surface (décalage puis bascule autour des genoux)
 if(flats.length){const top=flats[0][1]+(top0(X)&&flats[0][1]==0?2.5:0),W=n=>st.B.bones[st.B.BY[n]].getWorldPosition(new T.Vector3()),kL=W('lowerleg01.L'),kR=W('lowerleg01.R'),kn=kL.y<kR.y?kL:kR;
  if(Math.abs(kn.y-top)<16){const dy=top+5.2-kn.y;root.position.y+=dy;kn.y+=dy;const w=V3(0,0,0);flats.forEach(f=>w.add(W('wrist.'+f[0])));w.multiplyScalar(1/flats.length);const dr=V3(up.x,0,up.z).normalize(),h=w.clone().sub(kn).dot(dr),v=w.y-kn.y,an=Math.atan2(v,h)-Math.asin(Math.max(-1,Math.min(1,(top+3.9-kn.y)/Math.hypot(h,v)))),ax=V3(0,1,0).cross(dr).normalize(),q=new T.Quaternion().setFromAxisAngle(ax,an);
   root.position.sub(kn).applyQuaternion(q).add(kn);root.quaternion.premultiply(q)}
  else{const w=W('wrist.'+flats[0][0]);root.position.y+=top+3.9-w.y}root.updateMatrixWorld(true)}
 else if(top0(X)&&Math.abs(up.y)<.75){let c=1e9;for(const[n,r]of[['lowerarm01',4],['wrist',3],['lowerleg01',5.4],['foot',5.2],['toe1-1',2.4]])for(const s of'LR')c=Math.min(c,st.B.bones[st.B.BY[n+'.'+s]].getWorldPosition(tmpV).y-r);
  for(const[n,r]of[['root',7.2],['spine02',11.5],['head',7.5]])c=Math.min(c,st.B.bones[st.B.BY[n]].getWorldPosition(tmpV).y-r);c-=2.5;if(Math.abs(c)<75){root.position.y-=c;root.updateMatrixWorld(true)}}
 // haltères dans les mains
 const grip=s=>{const b=st.B.bones[st.B.BY['wrist.'+s]],h=META.bones[st.B.BY['wrist.'+s]].h,g=st.I[s].grip;return V3(g.x-h[0],g.y-h[1],g.z-h[2]).applyMatrix4(b.matrixWorld)};
 const yax=V3(0,1,0);
 st.db[0].visible=st.db[1].visible=false;
 if(Bd.h=='c'){const c=grip('L').add(grip('R')).multiplyScalar(.5),a=axes.a||up;st.db[0].visible=true;st.db[0].position.copy(c).addScaledVector(a,-6);st.db[0].quaternion.setFromUnitVectors(yax,a)}
 else{[['L','a',0],['R','A',1]].forEach(([s,k,n])=>{if(hold.indexOf(k)<0)return;const b=st.B.bones[st.B.BY['wrist.'+s]];b.getWorldQuaternion(tmpQ);
  const a=st.I[s].kn.clone().applyQuaternion(tmpQ).normalize();st.db[n].visible=true;st.db[n].position.copy(grip(s));st.db[n].quaternion.setFromUnitVectors(yax,a)})}}

// ---------- moteur de rendu partagé : un seul contexte WebGL, recopié dans le canevas de chaque lecteur ----------
let ST=null,FAIL=false;
// ---------- studio photo : grandes boîtes à lumière (reflets doux sur la peau), fond sans horizon ----------
function studioEnv(R){const S=new T.Scene();S.background=new T.Color(0x0b0a0a);const box=(w,h,x,y,z,c,k)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(k),side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);S.add(m)};
 box(9,7,7,8,9,0xfff3e6,7);box(4,12,-13,3,-5,0xffd9a0,6);box(3.5,12,13,2,-7,0xffc9a6,4.5);box(12,5,0,14,-2,0xffffff,3.2);box(10,9,-12,2,9,0xb9cbe0,.9);box(40,40,0,-9,0,0x2a1f16,1);
 const pm=new T.PMREMGenerator(R),t=pm.fromScene(S,.03).texture;return t}
function Stage(){
 const cvs=document.createElement('canvas');
 const R=new T.WebGLRenderer({canvas:cvs,antialias:true,alpha:true,premultipliedAlpha:false,powerPreference:'high-performance'});R.setPixelRatio(1);
 R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.1;R.outputColorSpace=T.SRGBColorSpace;R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
 const S=new T.Scene(),BG=new T.Color(0x0f0e0d);S.background=BG;S.environment=studioEnv(R);S.environmentIntensity=.85;
 const key=new T.DirectionalLight(0xfff1e4,2.25);key.castShadow=true;key.shadow.mapSize.set(2048,2048);
 Object.assign(key.shadow.camera,{left:-150,right:150,top:150,bottom:-150,near:10,far:800});key.shadow.bias=-.0004;key.shadow.normalBias=.35;key.shadow.radius=4;S.add(key);S.add(key.target);
 const rim=new T.DirectionalLight(0xffe6c4,2.3);S.add(rim);const rim2=new T.DirectionalLight(0xffdcc4,1.5);S.add(rim2);const fill=new T.DirectionalLight(0xc4d0de,.75);S.add(fill);[rim,rim2,fill].forEach(l=>S.add(l.target));
 // sol : flaque de lumière qui se fond dans le noir
 const flM=new T.MeshStandardMaterial({color:0x2a241e,roughness:.62,metalness:.0,transparent:true,envMapIntensity:.5});
 flM.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vR;').replace('#include <begin_vertex>','#include <begin_vertex>\nvR=position.xy;');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vR;').replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a*=1.-smoothstep(40.,235.,length(vR));')};
 const fl=new T.Mesh(new T.CircleGeometry(240,64),flM);fl.rotation.x=-Math.PI/2;fl.receiveShadow=true;fl.renderOrder=-2;S.add(fl);
 const ring=new T.Mesh(new T.RingGeometry(112,112.7,160),new T.MeshBasicMaterial({color:0xc99a34,transparent:true,opacity:.28}));ring.rotation.x=-Math.PI/2;ring.position.y=.06;ring.renderOrder=-1;S.add(ring);
 // ombre de contact sous les pieds
 const bc=document.createElement('canvas');bc.width=bc.height=128;const bg=bc.getContext('2d'),gr=bg.createRadialGradient(64,64,4,64,64,64);gr.addColorStop(0,'rgba(0,0,0,.85)');gr.addColorStop(.45,'rgba(0,0,0,.42)');gr.addColorStop(1,'rgba(0,0,0,0)');bg.fillStyle=gr;bg.fillRect(0,0,128,128);
 const bt=new T.CanvasTexture(bc),blob=[0,1].map(()=>{const m=new T.Mesh(new T.PlaneGeometry(17,36),new T.MeshBasicMaterial({map:bt,transparent:true,depthWrite:false}));m.rotation.order='YXZ';m.renderOrder=-1;S.add(m);return m});
 const cam=new T.PerspectiveCamera(26,1,5,2000);
 const B=buildBody(),I=restInfo(B.BY);S.add(B.mesh);
 const db=[dumbbell(),dumbbell()];db.forEach(d=>{d.visible=false;S.add(d)});
 const soles=[];B.mesh.updateMatrixWorld(true);
 for(const s of['L','R']){const fb=B.bones[B.BY['foot.'+s]],tb=B.bones[B.BY['toe1-1.'+s]],fh=META.bones[B.BY['foot.'+s]].h,th=META.bones[B.BY['toe1-1.'+s]].h;
  soles.push({b:fb,o:V3(0,-fh[1]+.4,-4.5)},{b:fb,o:V3(0,-fh[1]+.4,4)},{b:tb,o:V3(0,-th[1]+.4,4)})}
 const band=bandMesh();S.add(band);
 return{R,S,BG,cvs,cam,B,I,db,band,key,rim,rim2,fill,fl,ring,blob,soles,q:1,fn:0,ft:0,tl:0,props:null,W:0,H:0,ray:new T.Raycaster()}}
// contraction : volume des muscles selon l'angle des articulations (en cm)
function bulge(st){const P=n=>st.B.bones[st.B.BY[n]].getWorldPosition(new T.Vector3()),ang=(a,b,c)=>{const u=a.sub(b),w=c.sub(b);return u.angleTo(w)};
 for(const[s,u]of[['L',U.uBL],['R',U.uBR]]){const el=1-ang(P('upperarm01.'+s),P('lowerarm01.'+s),P('wrist.'+s))/Math.PI,kn=1-ang(P('upperleg01.'+s),P('lowerleg01.'+s),P('foot.'+s))/Math.PI,
  up=ang(P('lowerarm01.'+s),P('upperarm01.'+s),P('spine03'))/Math.PI,f=new Array(16).fill(0),set=(m,v)=>{f[META.masks.indexOf(m)]=v};
  set('bic',ss(.15,.75,el)*1.15);set('tri',.25+.45*(1-ss(0,.35,el)));set('delt',ss(.25,.6,up)*.55);set('quad',ss(.1,.5,kn)*.35);set('isch',ss(.2,.7,kn)*.5);set('fa',.12);set('calf',.15);{const br=Math.sin(performance.now()/1000*1.7);set('pec',.12+.22*br);set('abs',-.10-.12*br);set('dos',.10*br)}
  for(let k=0;k<4;k++)u.value[k].set(f[k*4],f[k*4+1],f[k*4+2],f[k*4+3])}
 ['L','R'].forEach((s,i)=>{const f=P('foot.'+s),t=P('toe1-1.'+s),m=st.blob[i];m.position.set((f.x+t.x)/2,.1+i*.02,(f.z+t.z)/2);m.rotation.set(-Math.PI/2,Math.atan2(t.x-f.x,t.z-f.z),0);m.material.opacity=1-ss(6,17,Math.min(f.y,t.y+4))})}
function setMask(u,list,map){const f=new Array(16).fill(0);(list||[]).forEach(m=>{(map?map[m]:[m]).forEach(k=>{const i=META.masks.indexOf(k);if(i>=0)f[i]=1})});for(let k=0;k<4;k++)u.value[k].set(f[k*4],f[k*4+1],f[k*4+2],f[k*4+3])}
// cache par exercice : accessoires 3D, centre et rayon du cadrage
function info(st,X){if(X.r3)return X.r3;const props=propMeshes(X);props.visible=false;st.S.add(props);
 const mn=V3(1e9,1e9,1e9),mx=V3(-1e9,-1e9,-1e9);for(let i=0;i<12;i++){const r=AN.pose3(X,X.T*i/12);applyPose(st,X,r);
  ['head','wrist.L','wrist.R','foot.L','foot.R','root','toe1-1.L','toe1-1.R','lowerleg01.L','lowerleg01.R'].forEach(n=>{st.B.bones[st.B.BY[n]].getWorldPosition(tmpV);mn.min(tmpV);mx.max(tmpV)})}
 mn.y=Math.max(0,mn.y-8);mx.y+=14;const c=mn.clone().add(mx).multiplyScalar(.5),sz=mx.clone().sub(mn);
 X.r3={props,c,rad:Math.max(sz.x,sz.y,sz.z)*.6+16,hy:sz.y/2+12,hw:Math.max(sz.x,sz.z)/2+14};return X.r3}
function place(st,c){st.key.target.position.copy(c);st.key.position.copy(c).add(V3(150,280,200));st.rim.position.copy(c).add(V3(-190,170,-190));st.rim2.position.copy(c).add(V3(200,110,-160));st.fill.position.copy(c).add(V3(-170,90,190))}
// caméra orbitale (mêmes conventions que les vues de l'appli : lacet 0 = profil, 90 = face)
function aim(st,V,c,rad,aspect,hy,hw){const cam=st.cam,a=V.yaw*Math.PI/180,b=Math.max(2,V.pitch)*Math.PI/180;cam.aspect=aspect;cam.updateProjectionMatrix();
 const tf=Math.tan(cam.fov*Math.PI/360),d=(hy?Math.max(hy/tf,hw/(tf*aspect)):rad/tf*Math.max(1,1/aspect))*1.04/(V.z||1),dir=V3(-Math.cos(a)*Math.cos(b),Math.sin(b),Math.sin(a)*Math.cos(b));
 const right=V3(0,1,0).cross(dir).normalize().negate(),upv=dir.clone().cross(right).negate().normalize();
 const tg=c.clone().addScaledVector(right,(V.px||0)).addScaledVector(upv,-(V.py||0));
 cam.position.copy(tg).addScaledVector(dir,d);cam.up.set(0,1,0);if(V.pitch>85)cam.up.copy(V3(Math.sin(a),0,Math.cos(a)));cam.lookAt(tg);cam.updateMatrixWorld();
 V.bw=rad*Math.max(1,aspect);V.bh=V.bw/aspect}
function blit(st,V,opt){const el=V.svg,dpr=Math.min(window.devicePixelRatio||1,opt.big?2:1.75)*st.q,cw=el.clientWidth,ch=el.clientHeight;if(!cw||!ch)return null;
 const w=Math.round(cw*dpr),h=Math.round(ch*dpr);if(el.width!==w||el.height!==h){el.width=w;el.height=h}
 if(w>st.W||h>st.H){st.W=Math.max(w,st.W);st.H=Math.max(h,st.H);st.R.setSize(st.W,st.H,false)}
 st.R.setViewport(0,st.H-h,w,h);st.R.setScissor(0,st.H-h,w,h);st.R.setScissorTest(true);return{w,h,asp:w/h}}
function out(st,V,s,mir){const ctx=V.ctx||(V.ctx=V.svg.getContext('2d'));ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,s.w,s.h);
 if(mir){ctx.translate(s.w,0);ctx.scale(-1,1)}ctx.drawImage(st.cvs,0,0,s.w,s.h,0,0,s.w,s.h)}
function speed(st,p){const n=performance.now(),d=n-(st.tl||0);if(d<4)return;st.tl=n;if(p.ps||d>400)return;st.ft=st.ft?st.ft*.94+d*.06:d;if(++st.fn<45)return;if(st.ft>34&&st.q>.7){st.q*=.82;st.fn=0;if(st.q<.75)st.key.shadow.mapSize.set(1024,1024),st.key.shadow.map&&(st.key.shadow.map.dispose(),st.key.shadow.map=null)}else if(st.ft<19&&st.q<1){st.q=Math.min(1,st.q*1.1);st.fn=-240}}
function scene(st,tr){st.S.background=tr?null:st.BG;st.fl.visible=!tr;st.ring.visible=!tr;st.blob.forEach(b=>{b.visible=!tr})}
// élastique tissu : ruban bleu en boucle autour des deux genoux, chevilles ou poignets
function bandMesh(){const n=72,g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(n*2*3),3));g.setAttribute('normal',new T.BufferAttribute(new Float32Array(n*2*3),3));
 const ix=[];for(let i=0;i<n;i++){const j=(i+1)%n;ix.push(i*2,j*2,i*2+1,i*2+1,j*2,j*2+1)}g.setIndex(ix);
 const m=new T.Mesh(g,new T.MeshStandardMaterial({color:0x3450a8,roughness:.95,metalness:0,side:T.DoubleSide}));m.castShadow=true;m.frustumCulled=false;m.visible=false;m.n=n;return m}
function bandPose(st,X){const m=st.band;if(!X||!X.el){m.visible=false;return}const P=n=>{const v=new T.Vector3();st.B.bones[st.B.BY[n]].getWorldPosition(v);return v};
 let A,B,ax,r,bw=6.5;
 if(X.el=='h'){const pa=P('wrist.L').lerp(P('finger3-1.L'),.35),pb=P('wrist.R').lerp(P('finger3-1.R'),.35);A=pa;B=pb;const ab=pb.clone().sub(pa).normalize();ax=new T.Vector3(0,1,0);ax.sub(ab.clone().multiplyScalar(ax.dot(ab)));if(ax.length()<.2)ax.set(0,0,1);ax.normalize();r=3.2;bw=6}
 else{const t=X.el=='k'?['upperleg01','lowerleg01',.8]:['lowerleg01','foot',.82],a0=P(t[0]+'.L'),a1=P(t[1]+'.L'),b0=P(t[0]+'.R'),b1=P(t[1]+'.R');
  A=a0.clone().lerp(a1,t[2]);B=b0.clone().lerp(b1,t[2]);ax=a1.clone().sub(a0).add(b1.clone().sub(b0)).normalize();r=X.el=='k'?6.6:4.6}
 const u=B.clone().sub(A);u.sub(ax.clone().multiplyScalar(u.dot(ax)));if(u.length()<.01)u.set(1,0,0);u.normalize();const w=ax.clone().cross(u).normalize();
 const n=m.n,pos=m.geometry.attributes.position,nor=m.geometry.attributes.normal,h=n/2,v=new T.Vector3(),d=new T.Vector3();
 for(let i=0;i<n;i++){const c=i<h?B:A,a=i<h?(i/(h-1))*Math.PI-Math.PI/2:((i-h)/(h-1))*Math.PI+Math.PI/2;
  d.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w,Math.sin(a));v.copy(c).addScaledVector(d,r);
  for(let k=0;k<2;k++){const q=v.clone().addScaledVector(ax,(k?.5:-.5)*bw);pos.setXYZ(i*2+k,q.x,q.y,q.z);nor.setXYZ(i*2+k,d.x,d.y,d.z)}}
 pos.needsUpdate=true;nor.needsUpdate=true;m.visible=true}
const PKM={cuisses:['quad','psoas'],ischios:['isch'],dos:['dos','trap'],pecs:['pec'],abdos:['abs','obl'],fessiers:['glu'],lombaires:['lomb'],mollets:['calf'],biceps:['bic'],triceps:['tri'],epaules:['delt']};
const ok=()=>{if(ST)return true;if(FAIL)return false;try{const t=document.createElement('canvas');if(!(t.getContext('webgl2')||t.getContext('webgl'))){FAIL=true;return false}ST=Stage();return true}catch(e){FAIL=true;window.console&&console.warn('3D indisponible',e);return false}};
window.R3={ok,st:()=>ST,
 // un lecteur d'exercice : pose du moteur r, vue V
 draw(p,V,r){const st=ST,X=p.X;speed(st,p);const inf=info(st,X);const s=blit(st,V,p);if(!s)return;
  if(st.props!==inf.props){if(st.props)st.props.visible=false;inf.props.visible=true;st.props=inf.props}
  st.name=p.name;applyPose(st,X,r);bulge(st);bandPose(st,X);setMask(U.uP,X.m);setMask(U.uS,X.m2);setMask(U.uF,[]);U.uGlow.value=r.ef;U.uShow.value=p.ang?1:0;U.uTime.value=performance.now()/1000;
  scene(st,!!p.tr3);place(st,inf.c);aim(st,V,inf.c,inf.rad,s.asp,V.pitch>50?0:inf.hy,inf.hw);inf.props.children.forEach(o=>{if(o.name=='wall'){const w=(st.cam.position.z-o.position.z)*(inf.c.z-o.position.z)<0,m=o.material;m.transparent=w;m.depthWrite=!w;m.opacity=w?.13:1;o.castShadow=!w}});st.R.render(st.S,st.cam);out(st,V,s,p.mir);
  const n=AN.vname?AN.vname(V.yaw,V.pitch):'';if(V.cap&&V.cn!==n){V.cn=n;V.cap.textContent=n}V.dirty=false},
 // mannequin de choix des muscles
 drawPk(p,V,k,has){const st=ST,s=blit(st,V,p);if(!s)return;if(st.props){st.props.visible=false;st.props=null}
  st.name='';applyPose(st,k.X,{Q:k.Q,P:k.P,ef:0});st.band.visible=false;bulge(st);const sel=Object.keys(PKM).filter(has);
  setMask(U.uP,sel,PKM);setMask(U.uS,[]);setMask(U.uF,Object.keys(PKM),PKM);U.uGlow.value=.55;U.uShow.value=1;U.uTime.value=0;
  const c=V3(0,87,0);scene(st,false);place(st,c);aim(st,V,c,96,s.asp,90,40);st.R.render(st.S,st.cam);out(st,V,s,false);
  V.pk={pos:st.cam.position.clone(),q:st.cam.quaternion.clone(),asp:s.asp};V.dirty=false},
 pick(p,V,k,x,y){const st=ST;if(!V.pk)return null;const r=V.svg.getBoundingClientRect(),cam=st.cam;
  st.name='';applyPose(st,k.X,{Q:k.Q,P:k.P,ef:0});st.B.mesh.updateMatrixWorld(true);
  cam.position.copy(V.pk.pos);cam.quaternion.copy(V.pk.q);cam.aspect=V.pk.asp;cam.updateProjectionMatrix();cam.updateMatrixWorld();
  st.ray.setFromCamera(new T.Vector2((x-r.left)/r.width*2-1,-(y-r.top)/r.height*2+1),cam);
  const h=st.ray.intersectObjects([st.B.mesh,st.B.shorts],false)[0];if(!h||!h.face)return null;
  const m=h.object.geometry.attributes,sc={};let best=null,bv=.12;
  [h.face.a,h.face.b,h.face.c].forEach(vi=>{for(let q=0;q<4;q++){const a=m['mA'+q];for(let c=0;c<4;c++){const v=a.array[vi*4+c]/255,nm=META.masks[q*4+c];if(!nm)continue;for(const g in PKM)if(PKM[g].indexOf(nm)>=0)sc[g]=(sc[g]||0)+v/3}}});
  for(const g in sc)if(sc[g]>bv){bv=sc[g];best=g}if(!best&&/lowerleg/.test(META.bones[m.skinIndex.array[h.face.a*4]].n))best='mollets';return best}};
})();

