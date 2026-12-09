// the sky, the supercell, the tornado, the murk inside it and the ground: one pass over the solid picture
import * as THREE from 'three';
import { Pass, NOISE } from './lib.js';
import { COMMON, G } from './common.js';

const FRAG = /* glsl */`
uniform sampler2D tSolid; uniform mat4 uInvVP; uniform float uPix; uniform float uSeed;
in vec2 vUv; layout(location=0) out vec4 O;
${NOISE}
${COMMON}

float sunAz(vec3 d){ vec2 h=d.xz/max(length(d.xz),1e-4); return dot(h,SUNH.xz)*.5+.5; }
vec3 hazeCol(vec3 d){ float a=sunAz(d); a=a*a*a; return mix(vec3(.165,.200,.275), vec3(1.12,.585,.215), a)*mix(.62,1.,uSun); }

// ------------------------------------------------------------------ open sky
vec3 skyBase(vec3 d){
  float h=max(d.y,0.), a=sunAz(d), s=a*a;
  vec3 hor=mix(vec3(.245,.315,.455), vec3(2.05,1.02,.325), s*a);
  vec3 mid=mix(vec3(.140,.225,.405), vec3(.98,.70,.43), s*a);
  vec3 zen=vec3(.052,.112,.260);
  vec3 c=mix(hor,mid,smoothstep(.0,.17,h)); c=mix(c,zen,smoothstep(.12,.66,h));
  float mu=max(dot(d,SUND),0.);
  c+=SUNCOL*(pow(mu,7.)*.085+pow(mu,48.)*.30+pow(mu,420.)*.9+smoothstep(.99988,.99995,mu)*26.);
  return c;
}
// towers and ragged cloud far off along the horizon
// how deep inside the line of far towers a direction (az in turns, elevation y) is
float farDens(float az, float y, float lod){
  float n=textureLod(uN2,vec2(az*1.7+uT*.0006,.31),lod).r, n2=textureLod(uN2,vec2(az*4.9,.77),lod).r;
  float h=.004+.115*smoothstep(.43,.80,n)+.040*smoothstep(.48,.80,n2);
  float b1=textureLod(uN2,vec2(az*12.,y*1.93)+.17,lod).g, b2=textureLod(uN2,vec2(az*31.,y*5.0)+.43,lod).r, b3=textureLod(uN2,vec2(az*73.,y*11.7),lod).g;
  return h-y+((b1-.5)*.115+(b2-.5)*.052+(b3-.5)*.022)*smoothstep(.004,.050,h);
}
vec3 farClouds(vec3 d, vec3 col){
  if(d.y>.26||d.y<-.02) return col;
  float az=atan(d.x,-d.z)/(2.*PI);
  float lod=log2(max(uPix*1024.*1.3,1.));
  float in0=farDens(az,d.y,lod);
  float k=smoothstep(-.004,.007,in0);
  if(k<=0.) return col;
  float a=sunAz(d);
  // lit where the billow turns its face up and toward the sun
  float side=(d.x*SUND.z-d.z*SUND.x)>0.? -1.:1.;
  float rim=1.-smoothstep(-.012,.030,farDens(az+side*.0022,d.y+.016,lod));
  float soft=textureLod(uN2,vec2(az*23.,d.y*3.7),lod+1.).g;
  vec3 base=mix(vec3(.105,.125,.195), vec3(.55,.27,.145), a*a*a);
  vec3 lit=mix(vec3(.34,.31,.37), vec3(2.3,1.22,.50), a*a);
  vec3 c=mix(base*(.85+.35*soft), lit, rim*(.45+.65*soft));
  c=mix(c, hazeCol(d), smoothstep(.080,-.010,d.y)*.80);
  return mix(col,c,k*.90);
}
// ------------------------------------------------------------------ the supercell overhead
float deckBottom(vec2 p, float fp, out float mam){
  vec2 rel=p-uC; float R=length(rel)+1.;
  float an=uSpin*.13*exp(-R/1300.); float cs=cos(an), sn=sin(an); vec2 pr=mat2(cs,sn,-sn,cs)*rel;
  #define DL(tile,bias) (max(log2(fp*1024./(tile)),0.)+(bias))
  float n=textureLod(uN2,pr/2900.,DL(2900.,2.2)).r, m=textureLod(uN2,pr/910.+.31,DL(910.,2.6)).g, f=textureLod(uN2,pr/370.+.13,DL(370.,2.6)).r;
  float th=atan(pr.y,pr.x);
  float arms=.5+.5*sin(th*5.+log(R)*9.5-uSpin*.35+n*5.);
  float lump=n*72.+m*25.+f*9.+arms*46.*exp(-R/1350.)+58.*smoothstep(900.,260.,R);
  mam=smoothstep(.52,.74,textureLod(uN2,p/5200.+.71,0.).r)*smoothstep(600.,1300.,R);
  vec2 warp=vec2(textureLod(uN2,p/1700.+.2,3.).r, textureLod(uN2,p/1700.+.63,3.).r)-.5;
  float pouch=textureLod(uN2,(p+warp*260.)/2300.,DL(2300.,2.)).b;
  float pp=pouch*pouch; pp*=pp;
  return 660.-lump*mix(1.,.62,mam)-mix(pouch*pouch,pp,.55)*mam*58.*(.45+1.1*m);
}
float deckCover(vec2 p){
  vec2 rel=p-uC;
  vec4 a=textureLod(uN2,p/5300.,1.), b=textureLod(uN2,p/1500.+.5,1.);
  float u=dot(rel,SUNH.xz)-(a.r-.5)*1700.-(b.g-.5)*620.;
  float c=smoothstep(1650.,880.,u);
  // gaps far from the core
  c*=1.-smoothstep(.66,.88,b.r*.55+a.g*.45)*smoothstep(1100.,2600.,length(rel))*.80;
  // once it has gone by, the sky behind it opens
  float clr=smoothstep(30.2,34.4,uT);
  c*=1.-clr*smoothstep(-120.,-640.,rel.y+(b.r-.5)*620.+(a.g-.5)*500.);
  if(uInEye>0.){ float hd=length(p-axisAt(600.))+(b.g-.5)*90.+(textureLod(uN2,p/290.+uT*.006,1.5).g-.5)*70.; c*=mix(1.,smoothstep(138.,236.,hd),uInEye); }
  return clamp(c,0.,1.);
}
vec4 deck(vec3 ro, vec3 rd){
  if(rd.y<.012) return vec4(0.);
  float t0=(470.-ro.y)/rd.y, t1=(660.-ro.y)/rd.y;
  if(t0>11000.) return vec4(0.);
  float t=t0, dt=(t1-t0)/26., pt=t0; float mam=0.;
  float fp=min(t0*uPix/(rd.y+.10),60.);
  float lod=clamp(log2(fp/1.4)+1.,1.,5.);
  bool hit=false;
  for(int i=0;i<=26;i++){
    vec3 p=ro+rd*t; if(p.y>=deckBottom(p.xz,fp,mam)){hit=true;break;}
    pt=t; t+=dt;
  }
  if(!hit) t=t1;
  for(int i=0;i<5;i++){ float md=.5*(pt+t); vec3 p=ro+rd*md; if(p.y>=deckBottom(p.xz,fp,mam)) t=md; else pt=md; }
  vec3 p=ro+rd*t; float m0,mx,mz; float b=deckBottom(p.xz,fp,m0);
  float e=24.+t*.012;
  float bx=deckBottom(p.xz+vec2(e,0.),fp,mx), bz=deckBottom(p.xz+vec2(0.,e),fp,mz);
  vec3 N=normalize(vec3((bx-b)/e,-1.,(bz-b)/e));
  float cov=deckCover(p.xz); if(cov<=.001) return vec4(0.);
  vec2 rel=p.xz-uC;
  float u=dot(rel,SUNH.xz);
  float edge=smoothstep(-1300.,1250.,u);
  vec2 sw=p.xz-uC; float sa=uSpin*.13*exp(-length(sw)/1300.); sw=mat2(cos(sa),sin(sa),-sin(sa),cos(sa))*sw;
  float n=textureLod(uN2,vec2(atan(sw.y,sw.x)*.955+log(length(sw)+60.)*.8, length(sw)/2100.),lod+.8).r*.6+textureLod(uN2,p.xz/1150.,lod+.8).g*.4, n2=textureLod(uN2,p.xz/2300.+.2,lod*.5).r;
  float low=clamp((660.-b)/150.,0.,1.);
  vec3 col=mix(vec3(.036,.049,.080), vec3(.100,.126,.190), smoothstep(.25,.75,n2))*(.72+.58*n)*(1.12-.52*low);
  // low sun coming in under the edge
  float face=max(dot(N,SUND)+.20,0.);
  col+=SUNCOL*uSun*(edge*edge*(.010+.17*face*face+.045*face) + m0*max(dot(N,SUNH)+.05,0.)*.105*(.35+.65*sunAz(rd)));
  // light thrown back up from the gold country
  col+=vec3(.150,.092,.045)*max(-N.y,0.)*(.12+.88*edge)*.55 + vec3(.050,.068,.115)*m0*max(-dot(N.xz,SUNH.xz),0.)*2.2;
  col+=SUNCOL*uSun*(1.-cov)*smoothstep(0.,.5,cov)*sunAz(rd)*.34;
  col+=BOLTCOL*boltE(p,260.)*1.35*(.45+n);
  float fog=1.-exp(-t/7200.);
  col=mix(col,hazeCol(rd)*.88,fog);
  return vec4(col, cov*smoothstep(11000.,6200.,t));
}
vec3 rainShafts(vec3 d, vec3 col){
  if(d.y>.36||d.y<-.012) return col;
  float az=atan(d.x,-d.z)/(2.*PI);
  float lod=log2(max(uPix*700.,1.));
  float s=textureLod(uN2,vec2(az*2.+.17+uT*.0011, .62),lod).r;
  float st=textureLod(uN2,vec2(az*21.+d.y*2.4, d.y*.55+uT*.045),lod).g*.65+textureLod(uN2,vec2(az*57.+d.y*6., d.y*.8+uT*.12),lod).a*.35;
  float k=smoothstep(.50,.78,s)*smoothstep(.36,.06,d.y)*clamp(.25+1.5*(st-.32),0.,1.);
  float a=sunAz(d);
  vec3 c=mix(vec3(.095,.122,.180), vec3(1.30,.69,.275), a*a*a)*mix(.7,1.,uSun);
  return mix(col,c,k*.80);
}
vec3 spectrum(float x){ // 0 violet .. 1 red
  vec3 c=vec3(smoothstep(.42,.78,x)+.35*smoothstep(.2,0.,x), smoothstep(.12,.46,x)*smoothstep(.92,.6,x), smoothstep(.55,.2,x));
  return c*smoothstep(-.12,.14,x)*smoothstep(1.12,.84,x);
}
vec3 rainbow(vec3 d, vec3 col, float near){
  if(uRainbow<=0.||d.y<-.01) return col;
  float ang=degrees(acos(clamp(dot(d,-SUND),-1.,1.)));
  if(ang>56.) return col;
  float az=atan(d.x,-d.z)/(2.*PI);
  float m=textureLod(uN2,vec2(az*3.3+.4, d.y*.9+uT*.006),2.).r, m2=textureLod(uN2,vec2(az*13.+d.y*1.5, d.y*.6+uT*.03),2.).g;
  float wet=(.74+.75*(m-.5)+.32*(m2-.5))*uRainbow*near*smoothstep(-.008,.035,d.y);
  float x1=(ang-40.1)/2.6, x2=1.-(ang-50.2)/3.7;
  vec3 bow=spectrum(x1)*1.0+spectrum(x2)*.24; bow=mix(bow, vec3(dot(bow,vec3(.33))), .16);
  float inside=smoothstep(41.2,37.5,ang)*smoothstep(24.,38.,ang)*.55+smoothstep(41.2,22.,ang)*.18;
  float dark=smoothstep(42.6,44.2,ang)*smoothstep(50.8,48.8,ang);
  col*=1.-.15*dark*wet;
  col+=bow*wet*.33 + vec3(.24,.20,.17)*inside*wet*.40;
  return col;
}
vec3 treeline(vec3 ro, vec3 rd, float dist, vec3 col, float seed){
  float hl=length(rd.xz); if(hl<.2) return col;
  float y=ro.y+rd.y*dist/hl; if(y>30.||y<-1.) return col;
  float az=atan(rd.x,-rd.z)/(2.*PI);
  float lod=log2(max(uPix*dist/5.,1.));
  float run=smoothstep(.47,.56,textureLod(uN2,vec2(az*4.3+seed, seed*.7),0.).r);
  float h=run*(4.5+9.*max(textureLod(uN2,vec2(az*17.+seed,.2),max(lod*.5,1.)).g-.30,0.)+3.2*(textureLod(uN2,vec2(az*61.,.55+seed),max(lod,1.)).a-.5));
  float k=smoothstep(.6,-.6,(y-h)/max(1.,uPix*dist*.7))*step(.4,h);
  if(k<=0.) return col;
  vec3 c=vec3(.034,.038,.022)*(.75+.6*textureLod(uN2,vec2(az*140.,y*.045),lod).a)+SUNCOL*uSun*.015*smoothstep(h-4.,h,y)*sunAz(rd);
  c=mix(c,hazeCol(rd),1.-exp(-dist/1500.));
  return mix(col,c,k);
}
vec3 sky(vec3 ro, vec3 rd){
  vec3 c=skyBase(rd);
  c=farClouds(rd,c);
  if(uInEye>0.&&rd.y>.35){ vec2 q=rd.xz/rd.y;
    // high, thin anvil cloud, combed out in long streaks and caught by the sun
    vec2 sq=vec2(dot(q,vec2(.82,.57)), dot(q,vec2(-.57,.82)));
    float n=textureLod(uN2,sq*vec2(.17,.43)+uT*.0025,1.4).r, m=textureLod(uN2,sq*vec2(.36,1.25)-uT*.004,1.2).g, f=textureLod(uN2,sq*vec2(.21,.31)+.57,2.).r;
    float k=smoothstep(.40,.80,n*.58+m*.30+f*.18);
    vec3 hi=mix(vec3(.36,.40,.56), vec3(1.85,1.18,.66), smoothstep(.42,.74,f*.6+n*.4));
    c=mix(c, mix(vec3(.060,.150,.385),hi,k*.82), uInEye); }
  vec4 dk=deck(ro,rd); c=mix(c,dk.rgb,dk.a);
  c=rainShafts(rd,c);
  return c;
}
// ------------------------------------------------------------------ ground
vec3 groundCol(vec3 g, float tg, vec3 rd){
  vec2 xz=g.xz;
  float fp=tg*uPix/sqrt(max(-rd.y,.012));
  #define LD(s) log2(max(fp/((s)/1024.),1.))
  vec4 big=textureLod(uN2,xz/317.,LD(317.)), med=textureLod(uN2,xz/47.,LD(47.)), fine=textureLod(uN2,xz/5.3,LD(5.3)), vf=textureLod(uN2,xz/1.37,LD(1.37));
  float fade=exp(-tg/85.);
  vec3 alb=mix(vec3(.31,.185,.048), vec3(.70,.465,.135), smoothstep(.25,.75,med.r))*mix(.74,1.2,big.g);
  float farK=smoothstep(110.,260.,tg);
  if(farK>0.){ vec2 cell=floor((xz+vec2(big.r,big.g)*45.)/vec2(236.,187.)); float h=ihash(ivec2(cell));
    vec3 f= h<.52? alb : h<.70? vec3(.105,.150,.040) : h<.86? vec3(.215,.125,.062) : vec3(.60,.40,.13);
    alb=mix(alb,f*mix(.8,1.2,med.g),farK*smoothstep(20.,45.,abs(xz.x-ROADX))); }
  alb*=1.+(fine.g-.5)*.85*mix(.25,1.,fade)+(vf.a-.5)*.75*fade;
  vec3 L0=SUNCOL*uSun*funnelShadow(g+vec3(0.,.6,0.))*shadowAt(g+vec3(0.,.35,0.));
  float mu=max(dot(rd,SUND),0.);
  vec2 wd=uWind/max(length(uWind),1e-3);
  vec2 wp=xz-uAdv*.32; vec2 wq=vec2(dot(wp,wd), dot(wp,vec2(-wd.y,wd.x)));
  float gw=smoothstep(.36,.72,textureLod(uN2,wq/vec2(61.,33.),LD(33.)).r*.65+textureLod(uN2,wq/vec2(19.,9.)+.4,LD(9.)).g*.35);
  float inMud=smoothstep(0.,.72,min(uDust,1.));
  vec3 amb=mix(skyAmb(vec3(0.,1.,0.))*1.15+vec3(.03,.02,.012), DUSTAMB*1.25, inMud);
  float dk=1.-min(uDust,1.)*.7;
  vec3 L=L0*dk*(.045+.135*gw+.26*mu*mu*mu);
  vec3 col=alb*(L+amb*(.78+.35*gw));
  // under the standing crop: shade, soil and broken straw
  float nr=exp(-tg/19.);
  col=mix(col, alb*vec3(.42,.36,.30)*(L*.40+amb*.55), nr*.9);
  float fl=swath(xz);
  if(fl>0.){ float side=xz.x<pathX(xz.y)?1.:-1.; float an=.55*side+(big.r-.5)*1.7; float c=cos(an), s=sin(an);
    vec2 q=mat2(c,-s,s,c)*xz;
    float st=textureLod(uN2,q/vec2(8.5,.9),LD(2.2)).g*.6+textureLod(uN2,q/vec2(2.6,.21),LD(.6)).a*.4;
    float scour=smoothstep(.56,.75,med.g*.6+big.a*.4);
    vec3 fc=mix(vec3(.52,.37,.14)*(.40+1.25*st), vec3(.16,.088,.045)*(.7+.7*vf.g), scour)*(L*.85+amb*.85);
    col=mix(col,fc,fl*.88); }
  // the road
  float u=xz.x-ROADX;
  float road=smoothstep(3.22,2.80,abs(u+(med.g-.5)*.62+(fine.r-.5)*.3));
  float verge=smoothstep(5.0,3.5,abs(u+(fine.r-.5)*1.1))*(1.-road);
  col=mix(col, mix(vec3(.185,.185,.048), vec3(.225,.150,.062), inMud)*(.55+.95*fine.a)*(L0*dk*(.07+.20*mu*mu*mu)+amb*.75), verge*.85);
  if(road>0.){
    float peb=textureLod(uN2,xz/.93,LD(.93)).a, grit=textureLod(uN2,xz/2.9+.5,LD(2.9)).g;
    float e=.018; float px=textureLod(uN2,(xz+vec2(e,0.))/.93,LD(.93)).a, pz=textureLod(uN2,(xz+vec2(0.,e))/.93,LD(.93)).a;
    vec3 N=normalize(vec3(-(px-peb)*.017/e, 1., -(pz-peb)*.017/e));
    float patchy=textureLod(uN2,xz/11.3+.2,LD(11.3)).r;
    vec3 dirt=mix(vec3(.222,.138,.076), vec3(.375,.250,.140), smoothstep(.25,.78,grit*.55+patchy*.45))*(.86+.30*peb);
    float rut=smoothstep(.58,.20,abs(abs(u)-1.12+(med.r-.5)*.24+(fine.g-.5)*.08));
    dirt*=1.-.22*rut;
    float crown=smoothstep(.62,.18,abs(u+(fine.r-.5)*.4))*smoothstep(.40,.66,fine.r*.6+vf.g*.4);
    dirt=mix(dirt, mix(vec3(.178,.152,.052), vec3(.205,.128,.056), inMud)*(.6+.9*vf.a), crown*.88);
    float wetk=uWet*(.75+.25*rut);
    dirt*=mix(1.,.54,wetk);
    vec3 rc=dirt*(L0*dk*max(dot(N,SUND),0.)*.46+amb*(.8+.2*N.y));
    vec3 H=normalize(SUND-rd);
    rc+=L0*dk*pow(max(dot(N,H),0.),70.)*wetk*.55;
    // standing water in the ruts, broken by the drops
    float pn=textureLod(uN2,xz*vec2(.115,.043)+.21,LD(9.)).r*.8+textureLod(uN2,xz*vec2(.4,.19),LD(2.5)).g*.2+rut*.17-crown*.3;
    float pw=smoothstep(.655,.70,pn)*smoothstep(.30,.80,uWet);
    float wm=max(pw, wetk*.10);
    if(wm>.02){
      vec2 rip=vec2(0.);
      if(uRain>.01){ vec2 c=xz*7.; vec2 i=floor(c), f=fract(c)-.5;
        for(int k=0;k<2;k++){ vec2 h=hash22(i+float(k)*17.3); float ph=fract(uT*1.7+h.x); vec2 d=f-(h-.5)*.5; float r=length(d);
          rip+=d/max(r,.02)*sin((r-ph*.55)*55.)*smoothstep(.10,.0,abs(r-ph*.55))*(1.-ph)*uRain*.45; } }
      rip+=(vec2(textureLod(uN2,xz*.9+uT*.4,LD(1.1)).g, textureLod(uN2,xz*.9-uT*.35+.5,LD(1.1)).g)-.5)*.05*(.3+uWSpd*.04);
      vec3 nw=normalize(vec3(rip.x*fade,1.,rip.y*fade));
      vec3 R=reflect(rd,nw); R.y=abs(R.y);
      float F=.025+.975*pow(1.-max(-dot(rd,nw),0.),5.);
      vec3 refl=sky(g,R); refl=rainbow(R,refl,1.);
      refl=mix(refl,DUSTAMB*1.35,inMud);
      if(uInEye>0.){ vec3 wallC=mix(vec3(.030,.044,.085), vec3(.210,.105,.050), max(dot(R.xz,SUNH.xz),0.));
        refl=mix(refl, mix(wallC, refl*.8, smoothstep(.78,.93,R.y)), uInEye); }
      rc=mix(rc, rc*.35+refl*clamp(F*1.7+.07,0.,1.), clamp(pw+wetk*.06,0.,1.));
    }
    col=mix(col,rc,road);
  }
  col+=alb*BOLTCOL*boltE(g,75.)*1.7 + (mix(alb,vec3(dot(alb,vec3(.30,.58,.12))),.82)+.02)*arcWhite(g+vec3(0.,.2,0.))*3.4;
  return col;
}
// ------------------------------------------------------------------ the tornado
float gBand=.5, gNear=.5;
float storm(vec3 p, float ds, bool fine, out float dustW, out float surf){
  dustW=0.; surf=1.; gBand=.5; gNear=.5;
  float h=p.y; if(h>652.||h<-1.) return 0.;
  vec2 q=p.xz-axisAt(h); float r=length(q);
  float in_k=max(uInEye,uInWall);
  float Ro=Rf(h)*uRs+58.*in_k*(1.-smoothstep(330.,480.,h)), rin=Ri(h)*uRs*mix(.30,1.,in_k);
  float wcR=565.*mix(.62,1.,uRs);
  if(r>max(Ro*1.9+90., h>390.?wcR+130.:0.)) return 0.;
  if(h<420.&&r<rin-36.&&h>0.&&in_k>.5) return 0.;
  float ang=atan(q.y,q.x);
  float a=ang+uSpin+h*.0054;
  float cs=cos(a), sn=sin(a);
  vec3 nc=vec3(cs*r, h-uRise, sn*r);
  vec4 n1=textureLod(uN3,nc/vec3(238.,172.,238.), log2(max(ds/3.7,1.)));
  vec4 n2=textureLod(uN3,nc/vec3(83.,45.,83.)+vec3(.31,.67,.13), log2(max(ds/1.5,1.)));
  float groove=sin(a*3.+h*.052+(n1.a-.5)*7.);
  float disp=(n1.r-.46)*50.+(n2.r-.5)*23.+groove*5.5;
  float d=r-Ro-disp*(.72+h/520.)*mix(.65,1.,uRs);
  // inside, the wall is wound in climbing spiral ridges that stand out into the core
  if(in_k>0.){ float sp=fract((h-uRise)/37.+(ang+uSpin)*.47746+(n1.a-.5)*.34+(n2.g-.5)*.12);
    gBand=smoothstep(0.,.58,sp)*smoothstep(1.,.76,sp);
    rin-=uInEye*(gBand-.45)*17.*smoothstep(4.,40.,h)*smoothstep(520.,380.,h); }
  float w=4.5+h*.017;
  float outer=smoothstep(w,-w,d);
  float di=r-rin-(n1.g-.5)*27.-(n2.g-.5)*19.;
  float inner=smoothstep(-5.,6.,di);
  float topK=smoothstep(600.,515.,h);
  float lift=uRope*(1.-smoothstep(0.,85.,h-(n1.a-.5)*50.))*.7;
  float stri=n2.b*.52+n1.b*.48;
  float f=outer*inner*topK*(.62+.98*smoothstep(.32,.68,stri))*(1.+.22*groove*smoothstep(-40.,0.,d))*(1.+.45*smoothstep(230.,40.,h))*(1.-lift);
  // the skirt of torn earth
  float sk=exp(-h/(10.+34.*n1.r*n1.r+7.*uRs))*smoothstep(Ro*1.62+14.,Ro*.88, r+(n2.r-.5)*84.)*smoothstep(rin*.80,rin*1.18, r+(n1.g-.5)*34.);
  sk*=smoothstep(.35,.76,n2.r*.6+n1.a*.4)*.92*mix(.55,1.,uRs)*(1.-.5*uRope);
  // wall cloud and the base of the rotating updraught
  float wc=0.;
  if(h>392.){
    float wb=458.+(n1.r-.5)*92.+(r/540.)*(r/540.)*88.-34.*smoothstep(330.,150.,r);
    wc=smoothstep(wb-7.,wb+36.,h)*smoothstep(650.,598.,h)*smoothstep(wcR+30.,wcR-210., r+(n1.a-.5)*215.+(n2.r-.5)*70.);
    wc*=smoothstep(rin*.98,rin*1.38, r+(n2.g-.5)*30.);
    if(wc>0.){ float lay=textureLod(uN3,vec3(a*.47746, h/66.+r/410., r/330.), log2(max(ds/2.4,1.))).b; wc*=.30+1.32*smoothstep(.30,.74,lay);
      surf=exp(-max(h-wb,0.)/74.); }
  }
  float dens=f+sk*.82+wc*.62;
  if(dens<=0.) return 0.;
  if(fine){ vec4 n3=textureLod(uN3,nc/vec3(29.,18.,29.), log2(max(ds/.55,1.)));
    dens=max(dens-(1.-min(dens,1.))*(n3.g-.22)*.72,0.); dens*=.74+.55*n3.r;
    // close enough to see it tear
    if(ds<3.4&&in_k>0.){ vec4 n4=textureLod(uN3,nc/vec3(10.5,4.2,10.5)+.23, log2(max(ds/.3,1.)));
      gNear=n4.r*.62+n4.g*.38; dens=max(dens*(.45+1.1*n4.r)-(1.-min(dens,1.))*(n4.g-.4)*.35,0.); } }
  dustW=clamp((sk*.82+f*smoothstep(125.,2.,h-(n1.r-.5)*90.)*.86)/max(dens,1e-3),0.,1.);
  float sf=exp(-max(-d,0.)/34.); if(di<26.) sf=max(sf,exp(-max(di,0.)/17.));
  surf=f+sk>wc*.62? sf : surf;
  return dens;
}
const float SIG=.056;
vec4 marchStorm(vec3 ro, vec3 rd, float D, float jit){
  vec2 cc=axisAt(260.);
  float R=760.;
  vec2 o=ro.xz-cc, v=rd.xz; float A=dot(v,v), B=dot(o,v), C=dot(o,o)-R*R;
  float disc=B*B-A*C; if(disc<0.||A<1e-7) return vec4(0.,0.,0.,1.);
  float s=sqrt(disc); float t0=max((-B-s)/A,0.), t1=(-B+s)/A;
  if(rd.y>1e-4) t1=min(t1,(652.-ro.y)/rd.y); else if(rd.y<-1e-4) t1=min(t1,ro.y/(-rd.y));
  t1=min(t1,D); if(t1<=t0) return vec4(0.,0.,0.,1.);
  float mu=dot(rd,SUND);
  float ph=mix(hg(mu,.58),hg(mu,-.18),.42)*12.566;
  vec3 hz=hazeCol(rd);
  float T=1.; vec3 col=vec3(0.);
  float t=t0; float ds=clamp(t*.0085,2.4,9.); t+=ds*jit;
  float inWallNear=min(uDust,1.);
  for(int i=0;i<170;i++){
    if(t>t1||T<.012) break;
    vec3 p=ro+rd*t;
    ds=clamp(2.0+t*.0074,2.2,10.);
    vec2 q=p.xz-axisAt(p.y); float r=length(q);
    float lim=max(Rf(p.y)*uRs*1.9+150., p.y>385.?690.*mix(.7,1.,uRs):0.);
    if(r>lim){ float sk=r-lim; if(p.y<385.) sk=min(sk, abs(385.-p.y)/max(abs(rd.y),.03)+6.); t+=max(sk*.72,ds); continue; }
    float core=Ri(p.y)*uRs*mix(.30,1.,max(uInEye,uInWall))-44.;
    if(p.y<420.&&r<core){ t+=max((core-r)*.75,ds); continue; }
    float dw,sf; float d=storm(p,ds,t<1100.,dw,sf); float band=gBand, nearT=gNear;
    if(inWallNear>0.) d*=mix(1.,smoothstep(16.,118.,t),inWallNear*.92);
    if(d>.004){
      float od=0.; float prev=0.; float a1,b1;
      const float LS[5]=float[](7.,19.,39.,72.,128.);
      for(int k=0;k<5;k++){ float l=LS[k]; od+=storm(p+SUND*mix(prev,l,.62+.3*jit),(l-prev)*.7,false,a1,b1)*(l-prev); prev=l; if(od*SIG>7.) break; }
      float tau=od*SIG;
      vec3 Ls=SUNCOL*uSun*(exp(-tau*1.05)*ph*.47+exp(-tau*.24)*.038);
      float occ=.20+.80*sf;
      vec2 rad=q/max(r,1e-3);
      float sside=max(dot(rad,SUNH.xz),0.);
      vec3 amb=(vec3(.148,.193,.295)*(.32+.82*smoothstep(0.,520.,p.y)) + vec3(.58,.315,.135)*sside*sside*.34 + vec3(.155,.098,.044)*exp(-p.y/135.))*occ;
      amb+=vec3(.20,.125,.062)*smoothstep(.1,1.,-dot(rad,SUNH.xz))*exp(-p.y/260.)*occ*.35;
      float wallK=1.;
      if(uInEye>0.){
        float top=smoothstep(25.,520.,p.y);
        float an=atan(q.y,q.x);
        float sd=dot(rad,SUNH.xz);              // +: this wall stands between us and the sun
        float aw=an+uSpin;
        float rib=textureLod(uN3,vec3((aw+p.y*.0072)*.95493, p.y/66.-uRise/66., .3),1.).b;
        float rib2=textureLod(uN3,vec3((aw+p.y*.016)*2.5465, p.y/23.-uRise/23., .71),1.5).r;
        // the wall is wound in climbing spiral bands, each with a bright shoulder and a dark seam under it
        float st=(.34+1.46*band*band)*(.62+.80*smoothstep(.24,.78,rib))*(.80+.42*rib2);
        float lip=smoothstep(300.,520.,p.y);
        float back=max(sd,0.), face=max(-sd,0.);
        vec3 in_=vec3(.092,.140,.262)*(.66+1.55*top)
          + vec3(1.00,.455,.150)*back*back*(.22+.78*smoothstep(14.,230.,p.y))*(1.-.55*lip)
          + vec3(2.70,1.52,.60)*pow(face,1.4)*smoothstep(95.,400.,p.y)
          + vec3(1.05,.86,.70)*lip*lip*1.25
          + vec3(.400,.205,.088)*exp(-p.y/26.);
        wallK=mix(1.,st,uInEye);
        in_*=st*(.40+.60*sf);
        amb=mix(amb,in_,uInEye); Ls*=mix(1.,.12,uInEye);
      }
      vec3 albedo=mix(vec3(.555,.615,.725)*mix(.60,1.,smoothstep(40.,380.,p.y)), vec3(.405,.282,.182), dw);
      vec3 S=albedo*(Ls+amb);
      float be=boltE(p,48.+uInEye*6.); if(be>0.) S+=BOLTCOL*be*mix(1.9,1.25,uInEye)*(.16+.84*sf*sf)*(.5+albedo.b)*mix(1.,wallK*wallK,.8*uInEye);
      S+=arcLight(p)*1.4;
      if(t<70.) S*=mix(1.,.52+1.0*smoothstep(.25,.75,nearT),(1.-t/70.)*max(uInEye,uInWall));
      S=mix(S,hz*.78,1.-exp(-t/4600.));
      float sig=d*SIG*(1.+.7*uInEye); float tr=exp(-sig*ds);
      col+=T*S*(1.-tr); T*=tr;
    }
    else if(d<=0.) { t+=ds*.45; }
    t+=ds;
  }
  T=clamp((T-.012)/.988,0.,1.);
  return vec4(col,T);
}
// ------------------------------------------------------------------ inside: sheets of earth and water going past
vec4 murk(vec3 ro, vec3 rd, float D, float jit){
  if(uDust<.004) return vec4(0.,0.,0.,1.);
  float T=1.; vec3 col=vec3(0.); float s=.45;
  float mu=dot(rd,SUND); float ph=hg(mu,.56);
  for(int i=0;i<34;i++){
    float ds=.34+s*.148; float sm=s+ds*jit;
    if(sm>D||sm>118.||T<.014) break;
    vec3 p=ro+rd*sm; if(p.y<-.1) break;
    vec3 pa=p-vec3(uAdv.x,0.,uAdv.y); pa.y-=uT*3.1+sin(p.x*.07+uT*2.)*1.6;
    float lod=log2(max(ds/.85,1.));
    float n=textureLod(uN3,pa/vec3(71.,25.,33.),max(lod-1.,0.)).r;
    float n2=textureLod(uN3,pa/vec3(23.,7.6,11.)+.41,lod).g;
    float n3=textureLod(uN3,pa/vec3(7.3,2.3,3.6)+.17,lod+.3).b;
    float dens=smoothstep(.37,.86, n*.58+n2*.34+n3*.20+exp(-max(p.y,0.)*.55)*.17);
    float sig=uDust*(.0030+.076*dens*dens)*smoothstep(.5,5.5,sm);
    float shaft=smoothstep(.40,.69,textureLod(uN3,(pa+SUND*36.)/vec3(124.,60.,60.),1.).r);
    float high=smoothstep(4.,45.,p.y);
    vec3 alb=mix(vec3(.50,.325,.178), vec3(.33,.345,.37), high*.75+n3*.18);
    vec3 L=SUNCOL*uSun*(.014+.66*shaft*shaft*(1.-dens*.60))*(.40+ph*5.2) + DUSTAMB*(.66+1.10*high+.55*(1.-dens)) + vec3(.050,.064,.096)*high*(1.-dens);
    L+=BOLTCOL*boltE(p,52.)*2.3 + arcLight(p)*2.2;
    float tr=exp(-sig*ds); col+=T*alb*L*(1.-tr); T*=tr; s+=ds;
  }
  return vec4(col,T);
}

void main(){
  vec4 s=textureLod(tSolid,vUv,0.);
  vec4 h=uInvVP*vec4(vUv*2.-1.,1.,1.); vec3 rd=normalize(h.xyz/h.w-uCam);
  vec3 ro=uCam;
  float tg=rd.y<-2e-4? -ro.y/rd.y : 1e9; tg=min(tg,tg<1e9?14000.:1e9);
  float D; vec3 c;
  if(s.a<min(tg,9e4)){ D=s.a; c=mix(s.rgb, hazeCol(rd)*.8, 1.-exp(-D/2300.)); }
  else if(tg<1e8){
    D=tg; vec3 g=ro+rd*tg;
    c=groundCol(g,tg,rd);
    c=mix(c, hazeCol(rd)*.80, 1.-exp(-tg/2300.));
    if(tg>1180.) c=treeline(ro,rd,1180.,c,.43);
    if(tg>640.) c=treeline(ro,rd,640.,c,.11);
    if(tg>260.) c=rainbow(rd,c,smoothstep(260.,900.,tg)*.45);
  } else {
    D=1e9; c=sky(ro,rd);
    c=treeline(ro,rd,1180.,c,.43);
    c=treeline(ro,rd,640.,c,.11);
  }
  float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy+uSeed*vec2(5.588,3.171),vec2(.06711056,.00583715)))+uSeed*.61803);
  vec4 F=marchStorm(ro,rd,D,jit);
  c=c*F.a+F.rgb;
  if(D>9e8) c=rainbow(rd,c,1.);
  vec4 M=murk(ro,rd,D,fract(jit+.37));
  c=c*M.a+M.rgb;
  O=vec4(max(c,0.),D<9e4?D:9e4);
}`;

export function makeVolume() {
  const u = Object.assign({ tSolid: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uPix: { value: .001 }, uSeed: { value: 0 } }, G);
  return new Pass(FRAG, u);
}
