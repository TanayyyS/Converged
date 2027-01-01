#version 300 es
precision highp float;
in vec3 coords;
uniform float clockTime;
uniform float pitch;
uniform float pull;
uniform float flow;
out vec4 color;
float seed(vec2 v) {
 vec3 h=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
 h+=dot(h,h.yzx+33.33);
 return fract((h.x+h.y)*h.z);
}
void main() {
 float a=coords.x, lane=coords.y, power=coords.z;
 float core=1.-abs(lane);
 float strand=sin(lane*19.+sin(a*3.+lane*2.)*1.2);
 float speed=clockTime*.66;
 float flame=sin(4.*a+speed*4.+lane*2.)*.53+sin(11.*a+speed*11.+lane*7.)*.29;
 float swirl=1.+flow*(.26*flame+.19*strand+.13*sin(lane*53.+a*7.+speed));
 float energy=power*core*swirl*(1.+pull*.25);
 vec2 grid=gl_FragCoord.xy/pitch;
 float dotInk=cos(grid.x*6.283185)*cos(grid.y*6.283185);
 float grain=seed(floor(gl_FragCoord.xy))-.5;
 float dots=smoothstep(2.25,4.1,pitch);
 float ink=max(.04,1.+.44*grain+dots*.94*dotInk);
 float screen=smoothstep(.61,.97,dotInk+.15*grain);
 float light=energy*ink+screen*dots*.14*smoothstep(.01,.07,energy);
 vec3 copper=mix(vec3(.63,.205,.117),vec3(.94,.402,.145),smoothstep(.05,.54,energy));
 copper+=vec3(0.,.21,.22)*smoothstep(.55,1.,energy);
 color=vec4(copper*light,1.);
}
