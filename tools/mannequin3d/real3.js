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

// ---------- cinématique 3D : appuis verrouillés, colonne articulée, omoplates, regard, transfert du poids ----------
const DG=Math.PI/180,YY=V3(0,1,0);
// réglages par exercice : st demi-écart des pieds, to ouverture des pieds (°), sp courbure du dos, ch haltère contre la poitrine,
// lean [penché °, recul du bassin] selon la descente, rest main libre posée sur la cuisse, bf haltère avancé, gz regard vers l'avant
const FX={'Squat gobelet':{st:15,to:17,ch:1},'Squat altères':{st:14,to:14},'Squat élastique':{st:16,to:14},'Squat sur chaise':{st:15,to:12},'Squat sumo':{st:30,to:36,bf:9},'Squat isométrique':{st:13,to:8},
 'Soulevé de terre altères':{st:13,to:10},'Soulevé de terre roumain':{st:11,to:6},'Good morning':{st:13,to:8,ch:1},'Fente latérale':{to:12,ch:1,lean:[30,15]},'Pas latéraux élastique':{to:4,lean:[20,8,.4]},
 'Crunch':{sp:'floor'},'Crunch lesté':{sp:'floor',ch:2},'Superman':{sp:'floor'},'Cobra':{sp:'floor',gz:.7},'Flexion latérale':{sp:'side',head:1},"Posture de l'enfant":{sp:42},'Genoux poitrine':{sp:26},'Figure 4':{sp:8},
 'Étirement ischios assis':{sp:26},'Curl concentré':{sp:20,rest:'A',st:21},'Kickback':{rest:'A'},'Développé Arnold':{sc:0},'Rotations externes':{sc:0},'Cuban press':{sc:0},'Étirement trapèzes':{sc:0},
 'Hip thrust':{st:14,to:12},'Pont fessier':{st:12,to:8},'Pont fessier élastique':{st:14,to:10},'Mollets debout':{st:10,to:5},'Écartés au sol':{bent:1,to:6},'Écartés altères':{bent:1,to:6},'Kickback élastique':{hh:1},'Mollets une jambe':{wall:1},'Étirement mollet au mur':{wall:1},'Étirement fléchisseurs de hanche':{hk:'L'}};
const rot=(ax,a)=>new T.Quaternion().setFromAxisAngle(ax,a);
function ik2(S,W,a,b,pole){const d=W.clone().sub(S),lim=a+b-1.3,d0=d.length(),D=Math.max(Math.abs(a-b)+2,d0<lim?d0:a+b-1.3*Math.exp(-(d0-lim)/1.3)-.01);d.normalize();const x=(a*a-b*b+D*D)/(2*D),h=Math.sqrt(Math.max(0,a*a-x*x));
 let q=perp(pole,d);if(q.length()<1e-3)q=perp(V3(0,0,1),d);q.normalize();return{E:S.clone().addScaledVector(d,x).addScaledVector(q,h),W:S.clone().addScaledVector(d,D)}}
// surfaces d'appui : [dessus, z min, z max, demi-largeur]
function tops(X){if(X.tp)return X.tp;const o=[];(X.pr||[]).forEach(q=>{if(q.c=='mat')o.push([2.5,q.x0,q.x1]);if(q.c=='matt')o.push([2.5,q.x0,q.x1]);if(q.c=='bed'||q.c=='bedt')o.push([q.h||48,q.x0,q.x1]);if(q.c=='chair')o.push([46,q.x,q.x+40]);if(q.c=='chairf')o.push([46,-12,28])});return X.tp=o}
const topAt=(X,z,m)=>tops(X).reduce((a,q)=>z>q[1]-(m||0)&&z<q[2]+(m||0)&&q[0]>a?q[0]:a,0);
const topS=(X,z)=>tops(X).reduce((a,q)=>Math.max(a,q[0]*ss(-5,3,Math.min(z-q[1],q[2]-z))),0);
// points de la peau du dos, du ventre, des fesses et de la tête : contact exact avec le tapis ou le banc
function skinPts(st){if(st.sk)return st.sk;const g=st.B.mesh.geometry,ix=g.attributes.skinIndex,o=[],ok={};['root','pelvis.L','pelvis.R','spine05','spine04','spine03','spine02','spine01','head','upperleg01.L','upperleg01.R'].forEach(n=>{ok[st.B.BY[n]]=1});
 for(let i=0;i<ix.count;i+=1){if(!ok[ix.getX(i)])continue;const nz=g.attributes.normal.getZ(i);if(Math.abs(nz)>.72&&(i*7919)%23==0)o.push(i)}return st.sk=o}
// posture constante sur tout le cycle : debout, sur le dos ou sur le ventre ; genoux et mains qui portent le corps
function kind(X,name){if(X.kd)return X.kd;const kd={lie:false,sup:false,kn:{},hd:{}};if(!X.p)return kd;let mn=1,fy=0;const N=24,pr=(X.pr||[]).some(q=>/^(mat|matt|bed|bedt)$/.test(q.c));
 for(let i=0;i<N;i++){const Q=AN.pose3(X,X.T*i/N).Q,h=cv(Q.p.hp),u=cv(Q.p.nb).sub(h).normalize(),f=cv(Q.lat).cross(u);mn=Math.min(mn,Math.abs(u.y));fy+=f.y/N;
  for(const k of'lL'){const q=cv(Q.p[k+'k']),a=cv(Q.p[k+'a']),t=topAt(X,q.z,12);if(f.y<-.45&&Math.abs(q.y-t-4)<6&&Math.abs(a.y-q.y)<16&&h.y>t+25)kd.kn[k]=t}
  for(const k of'aA'){const w=cv(Q.p[k+'w']),e=cv(Q.p[k+'e']),t=topAt(X,w.z,10);if(f.y<-.45&&w.clone().sub(e).normalize().y<-.8&&Math.abs(w.y-t)<11&&h.y>t+25)kd.hd[k]=t}}
 kd.lie=pr&&mn<.35&&!/ischios assis/.test(name||'');kd.sup=kd.lie&&fy>.2;kd.pro=kd.lie&&fy<-.2;return X.kd=kd}
const top0=X=>(X.pr||[]).some(q=>q.c=='mat'||q.c=='matt');
function applyPose(st,X,r){const Q=r.Q,p={},I=st.I,B=st.B,F=FX[st.name]||{},P=r.P,Bd=X.db||{};for(const k in Q.p)p[k]=cv(Q.p[k]);
 if(!st.len){const H=n=>{const b=META.bones[B.BY[n]].h;return V3(b[0],b[1],b[2])},d=(a,b)=>H(a).distanceTo(H(b));st.len={ua:d('upperarm01.L','lowerarm01.L'),fa:d('lowerarm01.L','wrist.L'),th:d('upperleg01.L','lowerleg01.L'),sh:d('lowerleg01.L','foot.L'),ft:d('foot.L','toe1-1.L')};
  for(const s of'LR'){const i=I[s],e=i.hd.clone().cross(i.kn).dot(i.pn);i.e=e<0?-1:1;i.g=i.grip.clone().sub(i.wr)}}
 const LN=st.len,wp=n=>B.bones[B.BY[n]].getWorldPosition(new T.Vector3());
 B.bones.forEach(b=>b.quaternion.identity());
 let up=p.nb.clone().sub(p.hp).normalize();const lat=cv(Q.lat).normalize(),face=X.md=='f';
 const hip=p.hp.clone();
 // bassin qui recule et buste qui s'incline pendant la descente (mouvements dessinés de face)
 if(F.lean){const d=Math.max(F.lean[2]||0,Math.min(1,(91-hip.y)/30));up.applyAxisAngle(V3(1,0,0),F.lean[0]*DG*d);hip.z-=F.lean[1]*d}
 let fwd=lat.clone().cross(up).normalize();
 const kd=kind(X,st.name),lying=kd.lie,supine=kd.sup,prone=kd.pro,hold=Bd.h=='aA'?'aA':Bd.h=='a'?'a':Bd.h=='A'?'A':Bd.h=='c'||Bd.h=='hip'?'aA':'';
 // bras d'appui
 const sup={};let top=topAt(X,p.nb.z,12);
 for(const k of'aA'){const w=p[k+'w'],e=p[k+'e'],fd=w.clone().sub(e).normalize(),tw=topAt(X,w.z,10);if(hold.indexOf(k)>=0&&Bd.h!='hip')continue;
  if(kd.hd[k]!=null&&!/^Cobra|enfant/.test(st.name||''))sup[k]=['h',kd.hd[k],1-ss(5,24,w.y-kd.hd[k]-2.5)];else if(/^Planche/.test(st.name||'')&&e.y<topAt(X,e.z,10)+10)sup[k]=['e',topAt(X,e.z,10)];
  else if(/^Dips/.test(st.name||''))sup[k]=['d',46];else if(/^Cobra|enfant/.test(st.name||''))sup[k]=['p',2.5]}
 const sk=Object.keys(sup)[0],quad=sk&&(sup[sk][0]=='h'||sup[sk][0]=='e')&&prone;
 const knee=k=>kd.kn[k]!=null?kd.kn[k]:null;
 if(quad){const kt=knee('l')!=null?knee('l'):knee('L');hip.y=kt!=null?kt+5.2+LN.th*.985:hip.y+3;const sT=sup[sk][1]+(sup[sk][0]=='h'?4.4+(LN.ua+LN.fa)*.982:3.9+LN.ua*.985),n=Math.max(-.5,Math.min(.5,(sT+1.5-hip.y)/45)),z=Math.sign(up.z)||1;up=V3(up.x,n,z*Math.sqrt(1-n*n)).normalize();fwd=lat.clone().cross(up).normalize()}
 else if(!lying)hip.y+=3.1;
 // colonne : la courbure est répartie du bassin aux épaules
 const qT=frameQ(I.trunkUp,V3(1,0,0),up,lat);let cs=0,cl=0;
 if(F.sp=='floor'){const a=Math.asin(Math.max(-1,Math.min(1,up.y)));cs=Math.max(-78*DG,Math.min(78*DG,(fwd.y>0?2:-2)*Math.max(0,a)))}else if(F.sp=='side')cl=2.3*Math.atan2(up.x,up.y);else if(F.sp)cs=F.sp*DG*(lying||st.name=='Curl concentré'||/ischios assis/.test(st.name)?1:0);
 const qA=t=>rot(lat,cs*(t-.5)).multiply(rot(fwd,-cl*(t-.5))).multiply(qT);
 const root=B.bones[0],q0=qA(0);root.quaternion.copy(q0);const put=()=>{root.position.copy(hip).sub(I.hipc.clone().sub(I.rootH).applyQuaternion(q0));root.updateMatrixWorld(true)};put();
 ['spine05','spine04','spine03','spine02','spine01'].forEach((n,i)=>setWorld(st,n,qA((i+1)/5)));const qC=qA(1),cUp=I.trunkUp.clone().applyQuaternion(qC),cF=V3(0,0,1).applyQuaternion(qC),cL=V3(1,0,0).applyQuaternion(qC);
 // tête : le regard compense l'inclinaison du buste
 {const dq=qC.clone().multiply(qT.clone().invert()),hu=cv(Q.hu).normalize().applyQuaternion(dq),fc=cv(Q.face).normalize().applyQuaternion(dq);let qH=frameQ(YY,V3(0,0,1),hu,fc);
  const g=F.gz!=null?F.gz:lying?(prone&&quad?.22:0):.55;if(g){const yaw=V3(fc.x,0,fc.z).length()>.1?V3(fc.x,0,fc.z):V3(up.x,0,up.z);if(yaw.length()>.05)qH.slerp(frameQ(YY,V3(0,0,1),YY,yaw.normalize()),g)}
  setWorld(st,'neck01',qC.clone().slerp(qH,.35));setWorld(st,'neck03',qC.clone().slerp(qH,.75));setWorld(st,'head',qH)}
 root.updateMatrixWorld(true);
 // corps posé sur le tapis ou le banc
 if((supine||prone||F.sp=='floor')&&!quad&&(supine||p.hp.y<topAt(X,p.hp.z,5)+22)){let c=1e9;skinPts(st).forEach(i=>{B.mesh.getVertexPosition(i,tmpV);c=Math.min(c,tmpV.y-topS(X,tmpV.z))});hip.y-=c+.5;put()}
 // jambes
 const L=LN.th+LN.sh,legs=[],to=(F.to!=null?F.to:9)*DG;
 for(const[s,k,sg]of[['L','l',1],['R','L',-1]]){const a=p[k+'a'],t=p[k+'t'],kn=p[k+'k'],h=p[k+'h'],fE=t.clone().sub(a).normalize(),pf=k=='l'?P.f:P.F;
  const steep=pf!=null&&pf>0&&pf<=90&&!lying;let w=0,tp=0;[[0,-1e4,1e4]].concat(tops(X)).forEach(q=>{const d=steep?t.y-q[0]:a.y-4-q[0],v=(steep?1-ss(3.5,10,Math.abs(d)):prone?0:1-ss(2.2,9,Math.abs(d)))*ss(-4,5,Math.min(a.z-q[1],q[2]-a.z));if(v>w+(q[0]<5&&q[0]>0?-.02:0)){w=v;tp=q[0]}});if(supine)w*=ss(5,16,kn.y-a.y);
  legs.push({s,k,sg,a,t,kn,h,tp,fE,steep,w,x:face?a.x+sg*1.3:sg*Math.max(X.z&&X.z.a?X.z.a:0,F.st||10.6)+(X.z&&(X.z[k+'a']!=null)?X.z[k+'a']-sg*10.6:0)})}
 const pl=legs.map(l=>l.w);
 // le poids passe sur la jambe d'appui
 if(!lying&&!face&&Math.abs(pl[0]-pl[1])>.02&&!tops(X).some(q=>q[0]==46&&q[1]<p.hp.z&&q[2]>p.hp.z-5))hip.x+=(pl[0]-pl[1])*5.2;
 put();
 const target=l=>{const H=wp('upperleg01.'+l.s);
  if(F.bent){const z=Math.sign(up.z)*-1,ft=V3(Math.sin(to)*l.sg,-.27,z*Math.cos(to)).normalize();return{H,A:V3(l.sg*13,topAt(X,H.z+z*40,30)+7.1,H.z+z*44),ft,bend:0}}
  const fr=H.clone().add(l.a.clone().sub(l.h));let ft=l.fE.clone(),A=fr,bend=0;
  if(l.w>0){const od=V3(Math.sin(to)*l.sg,0,Math.cos(to));if(l.steep){const y=Math.min(-.25,l.fE.y),f=od.clone().multiplyScalar(Math.sqrt(1-y*y)).add(V3(0,y,0)).normalize(),g=V3(l.x,l.tp+2.9,l.t.z-1.2).addScaledVector(f,-LN.ft);A=fr.lerp(g,l.w);ft=ft.lerp(f,l.w).normalize();bend=l.w>.5?1:0}
   else{const f=V3(od.x,-.27,od.z).normalize(),g=V3(l.x,l.tp+7.1,l.a.z);A=fr.lerp(g,l.w);ft=ft.lerp(f,l.w).normalize()}}
  return{H,A,ft,bend}};
 // bassin abaissé si une jambe d'appui serait trop courte
 if(!lying||supine)for(let n=0;n<1;n++){let d=0;legs.forEach(l=>{if(l.w<.05)return;const t=target(l),v=t.A.clone().sub(t.H),hz=Math.hypot(v.x,v.z),need=Math.sqrt(Math.max(0,(L-.9)*(L-.9)-hz*hz)),x=(t.H.y-t.A.y)-need;d=Math.max(d,(x>18?x:.8*Math.log(1+Math.exp(x/.8)))*ss(.1,.85,l.w))});if(d>0&&!supine){hip.y-=d;put()}}
 for(const l of legs){const i=I[l.s],kt=quad||prone?knee(l.k):null;let H=wp('upperleg01.'+l.s),K,A,ft;
  if(kt!=null){K=V3(l.sg*(X.z&&X.z.k||9.5),kt+5.2,l.kn.z);const w=1-ss(0,15,Math.abs(l.kn.y-kt-6));const dk=l.kn.clone().sub(l.h).normalize();K=H.clone().addScaledVector(dk.lerp(K.sub(H).normalize(),w).normalize(),LN.th);
   const sd=l.a.clone().sub(l.kn).normalize();sd.y=(kt+4.6-K.y)/LN.sh*w+sd.y*(1-w);sd.normalize();A=K.clone().addScaledVector(sd,LN.sh);ft=l.fE}
  else{const t=target(l);let kf=l.kn.clone().sub(l.h.clone().lerp(l.a,.5));const ax=t.A.clone().sub(t.H).normalize();kf=perp(kf,ax);const b=ss(1.2,6,kf.length()),fb=ax.clone().cross(lat).normalize();
   if(F.bent)kf=YY.clone();else if(face)kf=fb.clone().addScaledVector(lat,l.sg*Math.tan(Math.min(.9,to+.05)));else{kf.normalize();kf=kf.multiplyScalar(b).add(fb.multiplyScalar(1-b)).addScaledVector(lat,l.sg*(.08+(Math.tan(Math.min(.8,to))-.08)*ss(0,.6,l.w))*(X.z&&X.z.lk&&l.k=='l'?0:1));if(X.z&&X.z.lk&&l.k=='l')kf=l.kn.clone().sub(l.h.clone().lerp(l.a,.5))}
   const q=ik2(t.H,t.A,LN.th,LN.sh,kf);K=q.E;A=q.W;ft=t.ft;l.bend=t.bend;l.kf=kf}
  const th=K.clone().sub(H).normalize(),sh=A.clone().sub(K).normalize(),fk=perp(th.clone().cross(lat),th).normalize(),kf=l.kf?perp(l.kf,th).normalize():fk;
  const hin=kf.clone().cross(th).normalize();setWorld(st,'upperleg01.'+l.s,frameQ(i.thA,V3(1,0,0),th,hin));setWorld(st,'lowerleg01.'+l.s,frameQ(i.sh_,V3(1,0,0),sh,perp(hin,sh)));
  const fw=ss(.05,.6,l.w),fh=perp(hin,ft).normalize().multiplyScalar(1-fw).add(YY.clone().cross(V3(ft.x,0,ft.z)).normalize().multiplyScalar(fw)).normalize();setWorld(st,'foot.'+l.s,frameQ(i.ft,V3(1,0,0),ft,fh));
  if(l.steep&&l.w>.05){const od=V3(ft.x,-.2,ft.z).normalize();setWorld(st,'toe1-1.'+l.s,frameQ(i.ft,V3(1,0,0),od,fh))}}
 root.updateMatrixWorld(true);
 // omoplates : montent avec le bras (rythme scapulaire), se serrent au tirage, s'écartent en poussant
 const arms=[];
 for(const[s,k,sg]of[['L','a',1],['R','A',-1]]){const ua=p[k+'e'].clone().sub(p[k+'s']).normalize(),fa=p[k+'w'].clone().sub(p[k+'e']).normalize();
  const dq=qC.clone().multiply(qT.clone().invert());if(!sup[k]){ua.applyQuaternion(dq);fa.applyQuaternion(dq)}
  if(face&&F.sc!==0&&!X.nf){const q=.24*Math.abs(ua.dot(cL));ua.addScaledVector(cF,q).normalize();fa.addScaledVector(cF,.2*Math.abs(fa.dot(cL))*ss(.3,.8,Math.abs(fa.dot(cL)))).normalize()}
  const el=Math.acos(Math.max(-1,Math.min(1,-ua.dot(cUp))))/DG,ff=ua.dot(cF),e=(P.e||0);
  const upA=Math.max(0,el-35)/145*.62+Math.max(-.1,Math.min(.55,e/15)),pro=(ff>0?.16*ff*ss(40,95,el):.42*ff)*ss(8,30,el);
  setWorld(st,'clavicle.'+s,rot(cF,sg*upA).multiply(rot(cUp,-sg*pro)).multiply(qC));arms.push({s,k,sg,ua,fa,holds:hold.indexOf(k)>=0&&Bd.h!='hip'})}
 root.updateMatrixWorld(true);
 const supi=/^Curl(?! marteau| Zottman| croisé)/.test(st.name||''),dr=x=>[Math.sin(x*DG),Math.cos(x*DG)],ktFor=(i,pn,hd)=>pn.clone().cross(hd).multiplyScalar(i.e).normalize();
 arms.forEach(a=>{a.S=wp('upperarm01.'+a.s);a.E=a.S.clone().addScaledVector(a.ua,LN.ua);a.W=a.E.clone().addScaledVector(a.fa,LN.fa);a.hd=p[a.k+'h'].clone().sub(p[a.k+'w']).normalize();if(!sup[a.k])a.hd.applyQuaternion(qC.clone().multiply(qT.clone().invert()))});
 // haltère tenue à deux mains
 let bell=null;
 if(Bd.h=='c'||Bd.h=='hip'){const nk=wp('neck01');let ax,C;
  if(Bd.h=='hip'){ax=lat.clone();C=hip.clone().addScaledVector(V3(0,0,1).applyQuaternion(q0),17).addScaledVector(V3(0,1,0).applyQuaternion(q0),4)}
  else{const fan=Q.J.af,w=Bd.w!=null?Bd.w:1;ax=Bd.o=='a'?cv(Q.mv(dr(fan))):Bd.o=='t'?cUp.clone():cv(Q.ax).multiplyScalar(1-w).add(cv(Q.mv(dr(fan+90))).multiplyScalar(w));ax.normalize();
   C=arms[0].W.clone().add(arms[1].W).multiplyScalar(.5).addScaledVector(arms[0].fa.clone().add(arms[1].fa).normalize(),7);
   if(F.ch==1)C=nk.clone().addScaledVector(cUp,-20).addScaledVector(cF,17.5);if(F.ch==2){C=nk.clone().addScaledVector(cUp,-21).addScaledVector(cF,19);ax=cL.clone()}
   if(F.bf){C.addScaledVector(V3(0,0,1),F.bf);ax=YY.clone()}}
  bell={C,ax};
  arms.forEach(a=>{const i=I[a.s];let hd,kt,G;
   if(F.ch==1){hd=cUp.clone().multiplyScalar(.9).addScaledVector(cL,-a.sg*.32).addScaledVector(cF,.12).normalize();kt=ktFor(i,perp(cL.clone().multiplyScalar(-a.sg),hd).normalize(),hd);G=C.clone().addScaledVector(ax,3.4).addScaledVector(cL,a.sg*4.6)}
   else{G=C.clone().addScaledVector(Bd.o=='t'||Bd.o=='a'?cL:ax,a.sg*(Bd.o=='t'||Bd.o=='a'?2.6:4.6));hd=G.clone().sub(a.S).normalize().lerp(a.fa,.5).normalize();const pn=perp(Bd.o?cL.clone().multiplyScalar(-a.sg):Bd.h=='hip'||F.ch==2?cF.clone().negate():a.fa.clone().cross(cL),hd).normalize();kt=perp(ax,hd);kt=kt.length()>.4?kt.normalize():ktFor(i,pn,hd);const pt=ktFor(i,pn,hd);if(Bd.o=='a')kt=pt;else if(kt.dot(pt)<0)kt.negate()}
   const qH=frameQ(i.hd,i.kn,hd,kt);a.W=G.clone().sub(i.g.clone().applyQuaternion(qH));a.hd=hd;a.kt=kt;a.ik=perp(a.E.clone().sub(a.S.clone().lerp(a.W,.5)),a.W.clone().sub(a.S).normalize()).addScaledVector(cL,a.sg*(F.ch?3:2));if(F.ch==1)a.ik=cUp.clone().multiplyScalar(-1).addScaledVector(cL,a.sg*.35).addScaledVector(cF,.1);a.grip=1})}
 const nat=a=>{const d=a.W.clone().sub(a.S).normalize(),v=perp(a.E.clone().sub(a.S.clone().lerp(a.W,.5)),d);return v.length()>.4?v.normalize():perp(a.ua.clone().cross(cL).negate(),d).normalize()};
 arms.forEach(a=>{const i=I[a.s],z=sup[a.k],fl=V3(up.x,0,up.z).normalize();
  if(z){a.sup=1;const t=z[1];
   if(z[0]=='h'){a.W.lerp(V3(a.sg*20.5,t+4.4,a.S.z+3*Math.sign(up.z)),z[2]);a.ik=fl.clone().multiplyScalar(-1).addScaledVector(lat,a.sg*.6);a.h2=fl.clone().addScaledVector(lat,a.sg*.08);a.flat=z[2]}
   else if(z[0]=='p'){a.W=V3(a.sg*(/enfant/.test(st.name)?17:23),t+4.2,p[a.k+'w'].z);a.ik=YY.clone().multiplyScalar(.4).addScaledVector(lat,a.sg);a.hd=V3(0,0,1);a.flat=1}
   else if(z[0]=='d'){a.W=V3(a.sg*21,t+4.4,p[a.k+'w'].z+1);a.ik=V3(0,.1,-1);a.hd=V3(0,0,1);a.flat=1}
   else{if(prone){a.E=V3(a.sg*18.5,t+3.9,a.S.z+1);a.W=a.E.clone().add(V3(-a.sg*7,.3,Math.sign(up.z)*24));a.hd=V3(-a.sg*.25,0,1).normalize();a.flat=1}else{a.E=a.S.clone().add(V3(0,-LN.ua,0));a.W=a.E.clone().add(V3(0,.2,24));a.hd=V3(0,0,1);a.flat=1}}}
  // main libre posée : au sol quand on est allongé, sur la cuisse sinon
  else if(F.rest==a.k){const K=wp('lowerleg01.'+a.s),H=wp('upperleg01.'+a.s),d=K.clone().sub(H).normalize(),n=perp(st.name=='Kickback'?V3(0,.3,1):YY,d).normalize();a.W=K.clone().addScaledVector(d,-13).addScaledVector(n,10.5);a.ik=lat.clone().multiplyScalar(a.sg).addScaledVector(V3(0,0,1),-.6);a.hd=d.clone().addScaledVector(lat,-a.sg*.35).normalize();a.pn=n.clone().negate()}
  else if(supine&&!a.holds&&!a.grip&&a.ua.dot(cUp)<.2){const t=topAt(X,a.W.z,20)||2.5,w=(1-ss(9,30,a.W.y-t))*ss(.2,.55,-a.ua.dot(cUp));if(w>0){a.W.y+=(t+4-a.W.y)*w;a.W.x+=(a.sg*Math.max(27,Math.abs(a.W.x))-a.W.x)*w;a.ik=nat(a).multiplyScalar(1-w).addScaledVector(lat.clone().multiplyScalar(a.sg).addScaledVector(YY,.25),w*w);a.h2=perp(a.fa,YY).normalize();a.flat=w}}
  else if(top0(X)&&lying&&!a.grip&&!a.holds){const m=topAt(X,a.W.z,60)+4.2;if(a.E.y<m||a.W.y<m){a.W.y=Math.max(a.W.y,m);a.ik=YY.clone().addScaledVector(lat,a.sg*.8);if(prone){a.flat=1;a.hd=perp(a.fa,YY).normalize()}}}
  if(F.wall&&!a.holds&&a.W.z>a.S.z+14){a.hd=YY.clone().addScaledVector(lat,-a.sg*.12).normalize();a.pn=V3(0,0,1);a.W.z-=2;a.ik=YY.clone().multiplyScalar(-1).addScaledVector(lat,a.sg*.5)}
  if(F.hk){const K=wp('lowerleg01.'+F.hk);a.W=K.clone().add(V3(a.sg*5.5,10.5,-9));a.ik=lat.clone().multiplyScalar(a.sg).add(V3(0,0,-.8));a.hd=V3(-a.sg*.35,-.25,1).normalize();a.pn=V3(0,-1,0)}
  if(F.hh){a.W=hip.clone().addScaledVector(lat,a.sg*20).addScaledVector(up,9).addScaledVector(fwd,1);a.ik=lat.clone().multiplyScalar(a.sg).addScaledVector(fwd,-.9);a.hd=fwd.clone().addScaledVector(lat,-a.sg*.55).addScaledVector(up,-.35).normalize();a.pn=lat.clone().multiplyScalar(-a.sg)}
  if(F.head&&a.k=='A'){const hdp=wp('head');a.W=hdp.clone().addScaledVector(cL,a.sg*8.5).addScaledVector(cUp,5).addScaledVector(cF,-7);a.ik=cL.clone().multiplyScalar(a.sg).addScaledVector(cUp,.35);a.hd=cUp.clone().multiplyScalar(.75).addScaledVector(cL,-a.sg*.6).addScaledVector(cF,-.25).normalize();a.pn=cL.clone().multiplyScalar(-a.sg)}
  if(a.ik){const q=ik2(a.S,a.W,LN.ua,LN.fa,a.ik);a.E=q.E;a.W=q.W}
  if(a.ik||a.sup){a.ua=a.E.clone().sub(a.S).normalize();a.fa=a.W.clone().sub(a.E).normalize()}
  const ua=a.ua,fa=a.fa;let bd=perp(fa,ua);const bl=bd.length();const fb=perp(ua.clone().cross(cL).addScaledVector(cF,ss(.55,.95,Math.abs(ua.dot(cL)))),ua).normalize();
  bd=bl>.02?bd.normalize():fb.clone();const wb=ss(.05,.2,bl),bend=bd.multiplyScalar(wb).add(fb.clone().multiplyScalar(1-wb)).normalize(),hin=ua.clone().cross(bend).normalize();
  setWorld(st,'upperarm01.'+a.s,frameQ(i.ua,i.hin0,ua,hin));const qFa=frameQ(i.fa,i.hin0,fa,perp(hin,fa).length()>.05?perp(hin,fa):perp(fb,fa));
  let hdir=a.hd.clone(),kn0=i.kn.clone().applyQuaternion(qFa),kt=perp(kn0,hdir).normalize();
  let q2=null;if(a.flat){const h2=(a.h2||hdir).clone();h2.y=-.10;h2.normalize();q2=frameQ(i.hd,i.kn,h2,ktFor(i,perp(V3(0,-1,0),h2).normalize(),h2))}
  if(a.kt)kt=a.kt;else if(a.pn)kt=ktFor(i,perp(a.pn,hdir).normalize(),hdir);
  else if(a.holds){const w=(a.k=='A'?P.W:P.w)!=null?(a.k=='A'?P.W:P.w):Bd.w!=null?Bd.w:0,fan=Q.J[a.k+'f'];let ax;const L0=cL.clone().multiplyScalar(a.sg*(supi?1:-1));
   if(X.nf)ax=cUp.clone();else if(face)ax=L0.multiplyScalar(w).addScaledVector(cF,1-w);else ax=L0.multiplyScalar(Bd.o=='a'?0:1-w).add(cv(Q.mv(dr(fan+90))).applyQuaternion(qC.clone().multiply(qT.clone().invert())).multiplyScalar(Bd.o=='a'?1:w));
   ax.normalize();const at=perp(ax,hdir),aw=ss(.12,.45,at.length());kt=kt.multiplyScalar(1-aw).addScaledVector(at.normalize(),aw);if(kt.length()<.05)kt=at;kt=perp(kt,hdir).normalize();
   const turn=st.name=='Curl Zottman'?(r.i==0?1-ss(0,.25,r.u)*1:r.i==1&&X.p.length>2?ss(0,1,r.u):1)*0+(X.p.length>2?(r.i==0?ss(.25,0,r.u):r.i==1?ss(0,1,r.u):1):(r.i==0?1-ss(0,.3,r.u):ss(0,.3,r.u))):st.name=='Développé Arnold'?ss(.15,.75,ua.dot(cL)*a.sg):null;
   if(turn!=null)kt.applyAxisAngle(hdir,-a.sg*Math.PI*(1-turn))}
  let qw=frameQ(i.hd,i.kn,hdir,kt);if(q2)qw=qw.slerp(q2,a.flat);const kw=perp(i.kn.clone().applyQuaternion(qw),fa).normalize(),kz=perp(kn0,fa).normalize(),tw=Math.atan2(kz.clone().cross(kw).dot(fa),kz.dot(kw));setWorld(st,'lowerarm01.'+a.s,rot(fa,tw*.3).multiply(qFa));setWorld(st,'lowerarm02.'+a.s,rot(fa,tw*.7).multiply(qFa));setWorld(st,'wrist.'+a.s,qw);
  const g=a.holds||a.grip,cl=F.ch==1?[.55,.75,.5]:g?[1.05,1.25,.85]:a.flat?[.28-.34*a.flat,.4-.36*a.flat,.25-.23*a.flat]:a.pn?[.18,.22,.15]:[.28,.4,.25];
  for(let f=2;f<=5;f++){const b0=META.bones[B.BY['finger'+f+'-1.'+a.s]],fd=V3(b0.t[0]-b0.h[0],b0.t[1]-b0.h[1],b0.t[2]-b0.h[2]).normalize(),ax=fd.clone().cross(i.pn).normalize();for(let j=1;j<=3;j++)local(st,'finger'+f+'-'+j+'.'+a.s,rot(ax,cl[j-1]*(1+(f-3)*.07)))}
  {const b0=META.bones[B.BY['finger1-2.'+a.s]],fd=V3(b0.t[0]-b0.h[0],b0.t[1]-b0.h[1],b0.t[2]-b0.h[2]).normalize(),ax=fd.clone().cross(i.pn).normalize();local(st,'finger1-2.'+a.s,rot(ax,g?.55:.15));local(st,'finger1-3.'+a.s,rot(ax,g?.6:.15))}});
 root.updateMatrixWorld(true);
 // haltères
 st.db[0].visible=st.db[1].visible=false;const put2=(d,c,a)=>{d.visible=true;d.position.copy(c);d.quaternion.setFromUnitVectors(YY,a)};
 if(bell)put2(st.db[0],bell.C,bell.ax);
 else if(Bd.h=='ft'){const a=wp('foot.L').add(wp('foot.R')).multiplyScalar(.5),t=wp('toe1-1.L').add(wp('toe1-1.R')).multiplyScalar(.5),sd=wp('lowerleg01.L').add(wp('lowerleg01.R')).multiplyScalar(.5).sub(a).normalize();put2(st.db[0],a.lerp(t,.55).addScaledVector(sd,2),sd)}
 else arms.forEach((a,n)=>{if(!a.holds)return;const i=I[a.s],b=B.bones[B.BY['wrist.'+a.s]];b.getWorldQuaternion(tmpQ);put2(st.db[n],i.g.clone().applyMatrix4(b.matrixWorld),i.kn.clone().applyQuaternion(tmpQ).normalize())})}


// ---------- cycle précalculé et lissé : aucun à-coup, lecture fluide à toutes les vitesses ----------
const BKF=30,BKB=()=>META.bones.map((b,i)=>i).filter(i=>!/^(finger|metacarpal)/.test(META.bones[i].n));
function bakeStep(st,X,ms){let b=X.bk;const nb=META.bones.length;if(!b)b=X.bk={n:Math.max(8,Math.round(X.T*BKF)),i:0,ok:false,nm:st.name};if(b.ok)return true;if(!b.q){b.q=new Float32Array(b.n*nb*4);b.p=new Float32Array(b.n*3);b.d=new Float32Array(b.n*14)}
 const t0=performance.now();while(b.i<b.n&&performance.now()-t0<ms){applyPose(st,X,AN.pose3(X,X.T*b.i/b.n));for(let k=0;k<nb;k++){const q=st.B.bones[k].quaternion,o=(b.i*nb+k)*4;let s=1;if(b.i){const w=o-nb*4;if(q.x*b.q[w]+q.y*b.q[w+1]+q.z*b.q[w+2]+q.w*b.q[w+3]<0)s=-1}b.q[o]=q.x*s;b.q[o+1]=q.y*s;b.q[o+2]=q.z*s;b.q[o+3]=q.w*s}
  st.B.bones[0].position.toArray(b.p,b.i*3);const c=X.db&&(X.db.h=='c'||X.db.h=='hip'||X.db.h=='ft');if(c){st.db[0].position.toArray(b.d,b.i*14);st.db[0].quaternion.toArray(b.d,b.i*14+3)}b.c=c;b.i++}
 if(b.i<b.n)return false;
 // lissage circulaire (~55 ms), bouclage compris
 const g=[-4,-3,-2,-1,0,1,2,3,4].map(x=>Math.exp(-x*x/(2*1.7*1.7))),sm=(A,w,quat)=>{const R=new Float32Array(A.length),W=A.length/b.n;for(let i=0;i<b.n;i++)for(let k=0;k<W;k+=w){let tw=0;const o=i*W+k,a=[0,0,0,0];for(let j=-4;j<=4;j++){const m=((i+j)%b.n+b.n)%b.n*W+k;let s=g[j+4],dt=0;if(quat){for(let e=0;e<4;e++)dt+=A[o+e]*A[m+e];if(dt<0)s=-s}for(let e=0;e<w;e++)a[e]+=A[m+e]*s;tw+=Math.abs(s)}let l=tw;if(quat)l=Math.hypot(a[0],a[1],a[2],a[3])||1;for(let e=0;e<w;e++)R[o+e]=a[e]/l}return R};
 b.q=sm(b.q,4,true);b.p=sm(b.p,3);if(b.c){const D=new Float32Array(b.n*3),E=new Float32Array(b.n*4);for(let i=0;i<b.n;i++){for(let e=0;e<3;e++)D[i*3+e]=b.d[i*14+e];for(let e=0;e<4;e++)E[i*4+e]=b.d[i*14+3+e]}b.dp=sm(D,3);b.dq=sm(E,4,true)}b.d=null;b.ok=true;return true}
const qa=new T.Quaternion(),qb=new T.Quaternion();
function playPose(st,X,t){const b=X.bk,nb=META.bones.length,x=(((t%X.T)+X.T)%X.T)/X.T*b.n,i=Math.floor(x)%b.n,j=(i+1)%b.n,u=x-Math.floor(x),B=st.B.bones;
 for(let k=0;k<nb;k++){qa.fromArray(b.q,(i*nb+k)*4);qb.fromArray(b.q,(j*nb+k)*4);B[k].quaternion.copy(qa.slerp(qb,u))}
 for(let e=0;e<3;e++)B[0].position.setComponent(e,b.p[i*3+e]*(1-u)+b.p[j*3+e]*u);B[0].updateMatrixWorld(true);
 st.db[0].visible=st.db[1].visible=false;const Bd=X.db||{};
 if(b.c){st.db[0].visible=true;for(let e=0;e<3;e++)st.db[0].position.setComponent(e,b.dp[i*3+e]*(1-u)+b.dp[j*3+e]*u);st.db[0].quaternion.fromArray(b.dq,i*4).slerp(qb.fromArray(b.dq,j*4),u)}
 else['L','R'].forEach((s,n)=>{if((Bd.h||'').indexOf('aA'[n])<0)return;const w=B[st.B.BY['wrist.'+s]],I=st.I[s];w.getWorldQuaternion(tmpQ);st.db[n].visible=true;st.db[n].position.copy(I.g).applyMatrix4(w.matrixWorld);st.db[n].quaternion.setFromUnitVectors(YY,I.kn.clone().applyQuaternion(tmpQ).normalize())})}
function setPose(st,X,r,t){if(bakeStep(st,X,X.bk&&X.bk.i?7:12))playPose(st,X,t);else applyPose(st,X,r)}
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
window.R3={ok,st:()=>ST,pose:(X,t,raw)=>{if(raw)applyPose(ST,X,AN.pose3(X,t));else{while(!bakeStep(ST,X,1e4));playPose(ST,X,t)}},
 // un lecteur d'exercice : pose du moteur r, vue V
 draw(p,V,r){const st=ST,X=p.X;speed(st,p);const inf=info(st,X);const s=blit(st,V,p);if(!s)return;
  if(st.props!==inf.props){if(st.props)st.props.visible=false;inf.props.visible=true;st.props=inf.props}
  st.name=p.name;setPose(st,X,r,p.t);bulge(st);bandPose(st,X);setMask(U.uP,X.m);setMask(U.uS,X.m2);setMask(U.uF,[]);U.uGlow.value=r.ef;U.uShow.value=p.ang?1:0;U.uTime.value=performance.now()/1000;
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

