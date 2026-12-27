/* Source of the Sylf app icon: a small path tracer over voxel boxes. Output is raw RGB (mode 1: RGBA).
   cc -O3 -ffast-math app-icon-render.c -o render -lm
   ./render SIZE SAMPLES out.raw SPAN X Y MODE GRADIENT_SPAN   (mode 0 scene, 1 foreground with alpha, 2 sky only)
   App icon: 1024 120 out.raw 18.4 0 0 0 18.4    Android layers: 1024 90 out.raw 34 0 -1 1|2 24 */
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
typedef struct{double x,y,z;}V;
static V v(double x,double y,double z){V a={x,y,z};return a;}
static V add(V a,V b){return v(a.x+b.x,a.y+b.y,a.z+b.z);} static V mul(V a,double s){return v(a.x*s,a.y*s,a.z*s);}
static V had(V a,V b){return v(a.x*b.x,a.y*b.y,a.z*b.z);} static double dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static V nrm(V a){return mul(a,1/sqrt(dot(a,a)));} static V mix(V a,V b,double t){return add(mul(a,1-t),mul(b,t));}
static V hex(int h){return v(pow((h>>16&255)/255.,2.2),pow((h>>8&255)/255.,2.2),pow((h&255)/255.,2.2));}
typedef struct{V lo,hi,c;int g,id;}B; static B b[200];static int n;
static double R[12][9];
static void rot(double*m,double yaw,double pitch,double roll){double a=cos(yaw),s=sin(yaw),c=cos(pitch),d=sin(pitch),e=cos(roll),f=sin(roll);
 double Y[9]={a,0,s,0,1,0,-s,0,a},X[9]={1,0,0,0,c,-d,0,d,c},Z[9]={e,-f,0,f,e,0,0,0,1},T[9];
 for(int i=0;i<3;i++)for(int j=0;j<3;j++){T[i*3+j]=0;for(int k=0;k<3;k++)T[i*3+j]+=X[i*3+k]*Y[k*3+j];}
 for(int i=0;i<3;i++)for(int j=0;j<3;j++){m[i*3+j]=0;for(int k=0;k<3;k++)m[i*3+j]+=Z[i*3+k]*T[k*3+j];}}
static V M(double*m,V a){return v(m[0]*a.x+m[1]*a.y+m[2]*a.z,m[3]*a.x+m[4]*a.y+m[5]*a.z,m[6]*a.x+m[7]*a.y+m[8]*a.z);}
static V Mt(double*m,V a){return v(m[0]*a.x+m[3]*a.y+m[6]*a.z,m[1]*a.x+m[4]*a.y+m[7]*a.z,m[2]*a.x+m[5]*a.y+m[8]*a.z);}
static V P[12];
static void box(int g,int id,int c,double x0,double x1,double y0,double y1,double z0,double z1){B q={v(x0,y0,z0),v(x1,y1,z1),hex(c),g,id};b[n++]=q;}
typedef struct{double t;int i;V p,nn;}H;
static int hit(V o,V d,H*h,int any){V lo[12],ld[12],iv[12];for(int g=0;g<11;g++){lo[g]=Mt(R[g],add(o,mul(P[g],-1)));ld[g]=Mt(R[g],d);iv[g]=v(1/ld[g].x,1/ld[g].y,1/ld[g].z);}
 h->t=1e9;h->i=-1;for(int i=0;i<n;i++){B*q=b+i;V O=lo[q->g],I=iv[q->g];
  double a0=(q->lo.x-O.x)*I.x,a1=(q->hi.x-O.x)*I.x,b0=(q->lo.y-O.y)*I.y,b1=(q->hi.y-O.y)*I.y,c0=(q->lo.z-O.z)*I.z,c1=(q->hi.z-O.z)*I.z;
  double t0=fmax(fmax(fmin(a0,a1),fmin(b0,b1)),fmin(c0,c1)),t1=fmin(fmin(fmax(a0,a1),fmax(b0,b1)),fmax(c0,c1));
  if(t0<=t1&&t0>1e-4&&t0<h->t){h->t=t0;h->i=i;if(any)return 1;}}
 if(h->i<0)return 0;B*q=b+h->i;h->p=add(lo[q->g],mul(ld[q->g],h->t));return 1;}
static double rnd(){return drand48();}
/* normal with a small fake bevel at box edges, plus painted face */
static V surf(H*h,V*col){B*q=b+h->i;double p[3]={h->p.x,h->p.y,h->p.z},l[3]={q->lo.x,q->lo.y,q->lo.z},u[3]={q->hi.x,q->hi.y,q->hi.z},m[3];int ax=0;double best=1e9;
 for(int i=0;i<3;i++){double a=fabs(p[i]-l[i]),c=fabs(p[i]-u[i]);if(a<best){best=a;ax=i;}if(c<best){best=c;ax=i;}}
 double w=.13;for(int i=0;i<3;i++){if(i==ax)m[i]=fabs(p[i]-l[i])<fabs(p[i]-u[i])?-1:1;else if(i==0&&(q->id==2||q->id==4)){double f=(p[0]-l[0])/(u[0]-l[0])-.5;m[0]=f*.175;}else{double a=p[i]-l[i],c=u[i]-p[i];m[i]=a<w?-(1-a/w)*.75:c<w?(1-c/w)*.75:0;}}
 V c=q->c;V L=h->p;
 if(q->id==1){ if(L.y<2.35&&(L.z>.6||ax==1&&m[1]<0))c=hex(0xFFF1D8);
  if(ax==2&&m[2]>0){double e=fabs(L.x);
   if(e>1.95&&e<3.2&&L.y>2.0&&L.y<3.9){c=hex(0x2E2338);double s=L.x>0?L.x-1.95:L.x+3.2; if(s<.55&&L.y>3.25)c=hex(0xFFFFFF);}
   if(e>2.75&&e<3.7&&L.y>1.05&&L.y<1.65)c=hex(0xF79CB0);
   if(e<.62&&L.y>.5&&L.y<1.35)c=hex(0xC9485B);} }

 if(q->id==2&&ax==2&&m[2]>0){int rt=q->g<7;double E=fabs(L.x)+1.05*(rt?q->g-3:q->g-7),e=fabs(E-2.05);
  if(E<.62)c=hex(0x4A36B4);
  if(rt)for(int k=0;k<2;k++){double y=1.0-k*1.35-floor(e/.36)*.34;if(e<1.44&&L.y<y&&L.y>y-.74)c=hex(0xFFCB57);}
 }
 if(q->id==3&&ax==2&&m[2]>0){double x=(L.x-5.95)/.84,y=(L.y+.25)/.84;if(fabs(x)<.2&&y>-.2&&y<1.15||fabs(y)<.2&&x>-.2&&x<.85)c=hex(0x3A2B5C);}
 *col=c;return nrm(M(R[q->g],v(m[0],m[1],m[2])));}
static V sky(V d){double t=.5+.5*d.y;return mix(v(1.0,.62,.50),v(.72,.72,1.05),t);}
static V hemi(V nn){V d;do{d=v(rnd()*2-1,rnd()*2-1,rnd()*2-1);}while(dot(d,d)>1||dot(d,d)<1e-4);return nrm(add(nn,nrm(d)));}
static V S,SC;
static V shade(H*h,V o,V d,int dep){V c,nn=surf(h,&c);V p=add(add(o,mul(d,h->t)),mul(nn,2e-3));V L=nrm(add(S,mul(v(rnd()-.5,rnd()-.5,rnd()-.5),.13)));V r=v(0,0,0);H k;
 double z=dot(nn,L);if(z>0&&!hit(p,L,&k,1))r=mul(SC,z);
 V w=hemi(nn);if(!hit(p,w,&k,0))r=add(r,mul(sky(w),.74));else if(dep<2)r=add(r,mul(shade(&k,p,w,dep+1),.85));
 return had(c,r);}
int main(int a,char**A){int N=atoi(A[1]),spp=atoi(A[2]);
 rot(R[0],-.38,.24,.07);P[0]=v(-.35,-1.55,0);          /* companion */
 rot(R[1],-.38,.24,0);P[1]=v(0,-7.6,0);             /* clouds */
 rot(R[2],-.24,.10,.05);P[2]=v(-1.75,-5.5,7.2);
 int T=0x9BEBDD,D=0x5CC4B6,C=0xFFF1D8;
 box(0,1,T,-4,4,0,6.5,-3.6,3.6); box(0,0,0x74D3C6,-1.15,1.15,1.35,2.45,3.6,4.75);
 for(int s=-1;s<=1;s+=2){
#define X(p,q) (s>0?(p):-(q)),(s>0?(q):-(p))
  box(0,0,D,X(2.35,3.75),6.5,8.0,-1.0,.5); box(0,0,D,X(2.75,4.15),7.6,9.5,-1.9,-.5);
  box(0,0,D,X(4,5.15),3.9,5.7,-1.7,.2); box(0,0,D,X(4,4.7),3.1,4.3,-2.3,-.9);
  box(0,0,T,X(2.9,4.1),-3,-.0,-1,1.5);}
 box(0,0,C,-2.9,2.9,-4,0,-2.4,2.4);

 int K=0x6F5AE0,G=0xFFC24D;
 {double BR[9];rot(BR,-.06,.30,.04);double an[4]={.40,.44,.56,.70},ph[4]={2.1,2.5,2.5,2.25};
 for(int h=0;h<2;h++){double sg=h?-1:1;V at=v(0,0,.45);for(int k=0;k<4;k++){int g=3+h*4+k;double t=an[k]*sg,Q[9]={cos(t),0,sin(t),0,1,0,-sin(t),0,cos(t)};
  for(int r=0;r<3;r++)for(int c=0;c<3;c++){R[g][r*3+c]=0;for(int z=0;z<3;z++)R[g][r*3+c]+=BR[r*3+z]*Q[z*3+c];}
  P[g]=add(v(-1.55,-5.35,7.3),M(BR,at));double x0=h?-1.05:-.02,x1=h?.02:1.05;
  box(g,2,K,x0,x1,-3.4,1.95,-.32,0);
  double e0=x0,e1=x1;if(k==3){if(h)e0+=.28;else e1-=.28;}
  box(g,4,0xFFF6E4,e0,e1,-3.2,ph[k],-1.35,-.32);
  if(k==3){if(h)box(g,0,T,-1.75,-.35,-1.35,.1,-1.5,.65);else box(g,0,T,.35,1.75,-1.35,.1,-1.5,.65);}
  at=add(at,v(1.05*cos(t)*sg,0,-1.05*fabs(sin(t))));}}
 }
 {double x=5.95,y=-.25;box(2,0,G,x-1.638,x+1.638,y-0.924,y+0.924,-.6,.4);box(2,0,G,x-0.924,x+0.924,y-1.638,y+1.638,-.6,.4);box(2,0,G,x-1.302,x+1.302,y-1.302,y+1.302,-.6,.4);
  box(2,3,0xFFF8EA,x-1.218,x+1.218,y-0.714,y+0.714,.3,.5);box(2,3,0xFFF8EA,x-0.714,x+0.714,y-1.218,y+1.218,.3,.5);box(2,3,0xFFF8EA,x-0.966,x+0.966,y-0.966,y+0.966,.3,.5);
  box(2,0,0xE59A3A,x-0.294,x+0.294,y+1.638,y+2.016,-.4,.2);box(2,0,G,x-0.588,x+0.588,y+2.016,y+2.394,-.5,.3);}
 int W=0xFFFBFA;
 {double f[][3]={{-4.4,-2.35,1.15},{-2.2,-2.75,.9},{.1,-2.95,.9},{2.5,-2.6,1.05},{5.2,-2.75,1.2},{8.0,-2.2,1.4},{-6.8,-1.9,1.4}};
 for(int i=0;i<7;i++){double x=f[i][0],y=f[i][1],r=f[i][2];box(2,0,W,x-r*1.25,x+r*1.25,y-1.6,y+r*.35,1.0,3.0);box(2,0,W,x-r*.75,x+r*.6,y,y+r*.8,1.2,2.6);}}
 double c[][4]={{-7.6,.1,3.2,2.5},{-4.3,-.5,5.6,2.1},{-1.2,-.9,6.6,1.9},{1.7,-.6,6.2,2.2},{4.9,-.2,4.8,2.4},{8.0,.5,2.4,2.7},{-9.6,1.4,-3,2.8},{10.6,1.7,-3.5,3},{-6,-2.6,8,2.4},{-2.6,-3,9,2.4},{.8,-3,9,2.4},{4,-2.9,8.4,2.4},{7.6,-2.4,6.6,2.6}};
 for(unsigned i=0;i<sizeof c/sizeof*c;i++){double X0=c[i][0],Y=c[i][1],Z=c[i][2],r=c[i][3];
  box(1,0,W,X0-r,X0+r,Y-r*.55,Y+r*.45,Z-r*.75,Z+r*.75);box(1,0,W,X0-r*.75,X0+r*.75,Y-r*.55,Y+r*.45,Z-r,Z+r);
  box(1,0,W,X0-r*.62,X0+r*.55,Y,Y+r*.85,Z-r*.6,Z+r*.6);}
 box(1,0,W,-16,16,-9,-2.2,-8,8);
 S=nrm(v(-.42,.72,1.0));SC=mul(v(1.0,.88,.74),1.08);
 unsigned char*o=malloc(N*N*3);double span=atof(A[4]),dist=70,ox=atof(A[5]),oy=atof(A[6]);int mode=atoi(A[7]);double gs=atof(A[8]);unsigned char*al=calloc(N*N,1);
 for(int y=0;y<N;y++)for(int x=0;x<N;x++){V s=v(0,0,0);int hc=0;for(int k=0;k<spp;k++){double u=((x+rnd())/N-.5)*span+ox,w=(.5-(y+rnd())/N)*span+oy;V O=v(0,0,dist),d=nrm(v(u,w,-dist));H h;
   if(mode!=2&&hit(O,d,&h,0)){hc++;s=add(s,shade(&h,O,d,0));}
   else if(mode!=1){double t=fmin(1,fmax(0,.5+(w-oy)/gs));V g=t>.5?mix(hex(0xF2A3BE),hex(0x7C6BD0),(t-.5)*2):mix(hex(0xFFC18E),hex(0xF2A3BE),t*2);double r=hypot(u,w-.6)/7.5;s=add(s,mix(g,hex(0xFFD9B0),.55*exp(-r*r*1.6)));}}
  int dv=mode==1?(hc?hc:1):spp;al[y*N+x]=255*hc/spp;double q[3]={s.x/dv,s.y/dv,s.z/dv};for(int i=0;i<3;i++){double e=q[i];e=e>.7?.7+.3*(1-exp(-(e-.7)/.3)):e;o[(y*N+x)*3+i]=255*pow(e,1/2.2)+.5;}}
 FILE*f=fopen(A[3],"wb");if(mode==1)for(int i=0;i<N*N;i++){fwrite(o+i*3,1,3,f);fwrite(al+i,1,1,f);}else fwrite(o,1,N*N*3,f);fclose(f);}
