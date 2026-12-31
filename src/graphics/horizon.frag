#version 300 es
precision highp float;
uniform sampler2D plate;
uniform vec2 size;
uniform vec2 centre;
uniform float scale;
uniform float clockTime;
uniform float intro;
uniform float pull;
uniform float pitch;
out vec4 color;

float seed(vec2 v){
 vec3 h=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
 h+=dot(h,h.yzx+33.33);
 return fract((h.x+h.y)*h.z);
}
float band(float x,float width){return 1./(1.+x*x/(width*width));}
vec3 copper(float t){
 vec3 c=mix(vec3(16),vec3(61,29,21),smoothstep(0.,.28,t));
 c=mix(c,vec3(141,57,26),smoothstep(.22,.57,t));
 c=mix(c,vec3(218,103,44),smoothstep(.5,.81,t));
 c=mix(c,vec3(255,173,97),smoothstep(.77,1.04,t));
 return mix(c,vec3(255,226,180),smoothstep(1.,1.24,t));
}
void main(){
 vec2 pixel=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);
 vec2 p=(pixel-centre)/scale;
 vec2 uv=p/vec2(2200.,1060.)+.5;
 float noise=seed(floor(pixel));
 float fan=smoothstep(1.22,1.85,intro);
 float cold=1.-smoothstep(1.79,2.36,intro);
 float density=texture(plate,uv).r;
 density*=1.-smoothstep(.46,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
 float theta=atan(p.y,p.x);
 float flow=theta*9.-clockTime*.56;
 float streak=sin(flow+sin(theta*5.+clockTime*.38)+length(p)*.142);
 density*=1.+.085*streak+.055*sin(17.*theta+clockTime*.37+p.y*.45);
 density+=.21*pow(max(0.,cos(3.*theta-clockTime*.42)),74.)*smoothstep(.24,.72,density);
 vec2 q=p-vec2(-351.,-71.);
 float cusp=band(length(q),87.);
 density*=.93+cusp*(.49+pull*.42)+.17*smoothstep(110.,345.,p.x);
 float edge=length(p)-367.;
 float veil=band(edge-28.,57.)*smoothstep(-38.,4.,edge);
 float wings=band(p.y-p.x*.083,116.)*smoothstep(302.,570.,abs(p.x));
 float dust=(veil+wings)*(1.-smoothstep(700.,1080.,abs(p.x)))*(1.-smoothstep(395.,470.,abs(p.y)));
 density+=dust*.05;
 density*=1.-smoothstep(415.,491.,abs(p.y));
 density+=.19*band(length(p-vec2(-353.,-89.)),32.);
 float blue=cold*band(length(q),129.);
 float ray=0.;
 if(intro<2.5){
   float approach=1.-pow(1.-smoothstep(.43,1.42,intro),1.45);
   float warm=q.y+q.x*.095+23.*exp(min(q.x,0.)*.061)-23.;
   float cool=q.x-.0013*q.y*q.y;
   float core=.36+1.15*approach+fan*1.3;
   float left=(1.-smoothstep(-2.,1.,q.x+(size.x*.51/scale+31.)*(1.-approach)))*band(warm,core);
   float bottom=smoothstep(-1.,2.,q.y-size.y*.5/scale*(1.-approach))*band(cool,core*.8);
   float upper=(1.-smoothstep(0.,2.,q.y))*band(q.x+.23*q.y-.002*q.y*q.y,core)*smoothstep(1.21,1.55,intro);
   ray=(left+bottom+upper)*(1.-smoothstep(1.4,1.9,intro));
   // The tightly focused strands spread out in the foreground.
   float v=max(0.,q.y);
   float fibre=band(q.x-v*1.18,1.+v*.68)+band(q.x+v*.85,1.+v*.29)+.4*band(q.x+v*1.42,1.+v*.079);
   density=density*fan*(1.-.67*cold*smoothstep(0.,50.,v))+fibre*smoothstep(0.,12.,v)*fan*cold*.78;
   blue=max(blue*smoothstep(1.07,1.47,intro),(bottom+upper)*2.)*cold;
 }
 float light=density+ray;
 // A fixed diagonal screen. The derivative attenuates the highest
 // frequencies as the pixel budget drops. No time-dependent noise.
 vec2 grid=pixel/pitch;
 float dots=cos(grid.x*6.283185)*cos(grid.y*6.283185);
 float contrast=smoothstep(2.1,4.4,1./fwidth(grid.x));
 float grain=(noise-.5)*.23+contrast*dots*.28;
 float t=min(1.01,light*(1.05+.2*noise))+grain*smoothstep(.006,.15,light);
 t=max(t,smoothstep(.63,.99,dots+noise*.14)*smoothstep(.003,.066,density)*.45*contrast);
 vec3 ink=copper(t);
 ink=mix(ink,mix(vec3(46.,70.,124.),vec3(226.,243.,255.),smoothstep(.26,1.01,t)),smoothstep(.07,.62,blue)*smoothstep(.12,.46,t));
 color=vec4(ink/255.,1.);
}
