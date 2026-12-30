// Static diffuse transfer. Input quads come from the same generator as the live level.
// Build with a C++17 compiler and OpenMP. See bake.js for the binary interchange.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <cstring>
using namespace std;
struct V {
  float x,y,z;
  float& operator[](int a){return (&x)[a];}
  V operator+(V a) const{return {x+a.x,y+a.y,z+a.z};}
  V operator-(V a) const{return {x-a.x,y-a.y,z-a.z};}
  V operator*(V a) const{return {x*a.x,y*a.y,z*a.z};}
  V operator*(float a) const{return {x*a,y*a,z*a};}
  float dot(V b) const{return x*b.x+y*b.y+z*b.z;}
  V cross(V b) const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
  V unit() const{return *this*(1.f/sqrtf(max(1.e-16f,dot(*this))));}
};
struct Face {
  V corner[4],normal,albedo;
  float x,y,w,h,opening[4];
  int pix(int i,int j)const;
  V uv(float a,float b)const{
    return (corner[0]*(1-a)+corner[1]*a)*(1-b)+(corner[3]*(1-a)+corner[2]*a)*b;
  }
};
struct Light{V c,u,v,n,color;};
struct Tri {V p,e,f,c;int face,side;};
struct Node{V lo,hi;int start,end,l=-1,r=-1;};
vector<Face> faces;
vector<Light> lights;
vector<Tri> ts;
vector<Node> tree;
int W,H,samples;
V sky,sun,axis;
int Face::pix(int i,int j)const{return (int(y)+j)*W+int(x)+i;}
int build(int s,int e){
  Node b={{1e6,1e6,1e6},{-1e6,-1e6,-1e6},s,e};
  for(int j=s;j<e;j++){
    Tri t=ts[j];
    for(V p:{t.p,t.p+t.e,t.p+t.f})for(int i=0;i<3;i++){
      b.lo[i]=min(b.lo[i],p[i]-.0001f);b.hi[i]=max(b.hi[i],p[i]+.0001f);
    }
  }
  int id=int(tree.size());tree.push_back(b);
  if(e-s>5){
    V d=b.hi-b.lo;int a=d.y>d.x?1:0;if(d.z>d[a])a=2;
    int m=(s+e)/2;
    nth_element(ts.begin()+s,ts.begin()+m,ts.begin()+e,[a](Tri t,Tri u){return t.c[a]<u.c[a];});
    int left=build(s,m),right=build(m,e);
    tree[id].l=left;tree[id].r=right;
  }
  return id;
}
int hit(V o,V d,float limit,bool any){
  V inv={1/(d.x+1e-18f),1/(d.y+1e-18f),1/(d.z+1e-18f)};
  int stack[64]={0}, n=1, res=-1;
  while(n){
    auto &b=tree[stack[--n]];
    V a=(b.lo-o)*inv,h=(b.hi-o)*inv;
    float nearD=max(0.f,max(min(a.x,h.x),max(min(a.y,h.y),min(a.z,h.z))));
    float farD=min(limit,min(max(a.x,h.x),min(max(a.y,h.y),max(a.z,h.z))));
    if(nearD>farD)continue;
    if(b.l>=0){stack[n++]=b.l;stack[n++]=b.r;continue;}
    for(int k=b.start;k<b.end;k++){
      auto &t=ts[k];V r=d.cross(t.f);float det=t.e.dot(r);if(fabsf(det)<1.e-7f)continue;
      V v=o-t.p;float u=v.dot(r)/det;if(u<0||u>1)continue;
      V q=v.cross(t.e);float w=d.dot(q)/det;if(w<0||w+u>1)continue;
      float farT=t.f.dot(q)/det;if(farT<.001f || farT>=limit)continue;
      if(any)return 0;
      auto &f=faces[t.face];
      if(t.side){float old=u;u=old;w+=old;}else u+=w;
      res=f.pix(min(int(u*f.w),int(f.w)-1),min(int(w*f.h),int(f.h)-1));
      limit=farT;
    }
  }
  return res;
}
struct RNG{
  unsigned s;
  float next(){s^=s<<13;s^=s>>17;s^=s<<5;return (s>>8)*5.96046448e-8f;}
};
// A lat-long radiance probe per room. Trace at eye height after the last bounce,
// including ceiling emitters that are represented by lights rather than faces.
// Store sqrt(radiance / 8) so a fluorescent diffuser can exceed display white.
const int pw=96,ph=48;
void probes(FILE *out,const vector<V> &rad){
  vector<unsigned char> map(7*pw*7*ph*3);
  #pragma omp parallel for schedule(dynamic)
  for(int cell=0;cell<49;cell++){
    V eye={6.4f*(cell%7),1.42f,6.4f*(cell/7)};
    vector<Light> local;
    for(const Light& lamp:lights){
      V offset=eye-lamp.c;
      if(offset.dot(offset)<128.f&&offset.dot(lamp.n)>0) local.push_back(lamp);
    }
    for(int y=0;y<ph;y++) for(int x=0;x<pw;x++){
      V value={};
      for(int j=0;j<3;j++)for(int i=0;i<3;i++){
        float a=((x+(i+.5f)/3)/pw-.5f)*6.283185f;
        float b=((y+(j+.5f)/3)/ph-.5f)*3.141593f;
        V d={cosf(a)*cosf(b),sinf(b),sinf(a)*cosf(b)};
        int id=hit(eye,d,65,false);
        V sample=id<0?sky*1.72f:rad[id];
        for(const Light& l:local){
          float den=d.dot(l.n);
          if(den>=-.001f)continue;
          float dist=(l.c-eye).dot(l.n)/den;
          V offset=eye+d*dist-l.c;
          if(fabsf(offset.dot(l.u))>l.u.dot(l.u)||fabsf(offset.dot(l.v))>l.v.dot(l.v))continue;
          if(hit(eye,d,dist-.008f,true)<0)sample=l.color*.27f;
        }
        value=value+sample*(1.f/9);
      }
      int at=((cell/7*ph+y)*7*pw+cell%7*pw+x)*3;
      for(int k=0;k<3;k++)map[at+k]=(unsigned char)min(255.f,255.f*sqrtf(max(0.f,value[k])*.125f)+.5f);
    }
  }
  fwrite(map.data(),1,map.size(),out);
}
int main(int argc,char** argv){
  if(argc!=4)return 1;
  samples=atoi(argv[3]);
  FILE *in=fopen(argv[1],"rb");if(!in)return 2;
  float head[4];fread(head,4,4,in);W=int(head[0]);H=int(head[1]);
  faces.resize(int(head[2])); lights.resize(int(head[3]));
  fread(&sky,12,1,in);fread(&axis,12,1,in);fread(&sun,12,1,in);
  axis=axis.unit();
  fread(faces.data(),sizeof(Face),faces.size(),in);
  fread(lights.data(),sizeof(Light),lights.size(),in);fclose(in);
  for(int i=0;i<(int)faces.size();i++){
    V* p=faces[i].corner;
    for(int j=0;j<2;j++)ts.push_back({p[0],p[j+1]-p[0],p[j+2]-p[0],(p[0]+p[j+1]+p[j+2])*(1.f/3),i,j});
  }
  build(0,int(ts.size()));
  vector<V> direct(W*H),rad(W*H),buf(W*H);
  const int passes=samples>10?3:2;
  for(int pass=0;pass<passes;pass++){
    #pragma omp parallel for schedule(dynamic,2)
    for(int k=0;k<int(faces.size());k++){
      auto &f=faces[k];V n=f.normal;
      V tx=n.cross(fabsf(n.y)>.9f?V{1,0,0}:V{0,1,0}).unit(),ty=n.cross(tx);
      vector<int> nearLights;
      if(!pass)for(int m=0;m<int(lights.size());m++){
        V offset=lights[m].c-f.uv(.5f,.5f);
        if(offset.dot(offset)<240 && n.dot(offset)>-.1f && lights[m].n.dot(offset)<.01f)nearLights.push_back(m);
      }
      for(int j=0;j<f.h;j++)for(int i=0;i<f.w;i++){
        int id=f.pix(i,j);RNG rng{unsigned(id+1)*357721u+unsigned(pass)*291715u};
        V p=f.uv((i+.5f)/f.w,(j+.5f)/f.h)+n*.012f, value={};
        // The floor chart spans the grid edge, 14 cm beyond the visible
        // wall. Sample the inner contact surface there rather than open sky.
        // Leave the full chart intact at actual passageways.
        if(f.opening[0]>=0){
          V lo=f.corner[0],hi=f.corner[2],m=(lo+hi)*.5f;
          float dx=fabsf(p.x-m.x),dz=fabsf(p.z-m.z);
          if(dx>=f.opening[0])p.z=max(p.z,lo.z+.163f);
          if(dz>=f.opening[1])p.x=min(p.x,hi.x-.163f);
          if(dx>=f.opening[2])p.z=min(p.z,hi.z-.163f);
          if(dz>=f.opening[3])p.x=max(p.x,lo.x+.163f);
        }
        if(!pass){
          for(int l:nearLights){
            auto &a=lights[l];V to=a.c-p;float d2=to.dot(to);
            if(d2>190||n.dot(to)<-.01f||a.n.dot(to)>0)continue;
            int count=max(1,int(sqrtf(samples*(d2<30?1.f:.25f))));
            V light={};
            for(int y=0;y<count;y++)for(int x=0;x<count;x++){
              V r=to+a.u*((x+rng.next())*2/count-1)+a.v*((y+rng.next())*2/count-1);
              float s=r.dot(r);
              float cosA=max(0.f,n.dot(r)),cosB=max(0.f,-a.n.dot(r));
              if(cosA*cosB>0&&hit(p,r,.998f,true)<0)light=light+a.color*(cosA*cosB/((s+.4f)*(s+.4f)));
            }
            value=value+light*(1.f/(count*count));
          }
          if(sun.x>0&&n.dot(axis)>0){
            int visible=0,count=max(4,samples/2);
            for(int s=0;s<count;s++){
              V d=axis+V{rng.next()-.5f,0,rng.next()-.5f}*.038f;
              if(hit(p,d,110,true)<0)visible++;
            }
            value=value+sun*(visible*n.dot(axis)/count);
          }
          direct[id]=value;
        }else{
          int count=pass==1?samples:samples/2;
          float off=rng.next()*6.283185f;
          for(int s=0;s<count;s++){
            float r=(s+rng.next())/count,a=s*2.39996323f+off;
            V d=n*sqrtf(1-r)+(tx*cosf(a)+ty*sinf(a))*sqrtf(r);
            int t=hit(p,d,65,false);
            if(t<0)value=value+sky*(.55f+.45f*max(0.f,d.y));
            else value=value+rad[t];
          }
          value=value*(1.f/count);
        }
        buf[id]=value;
      }
    }
    #pragma omp parallel for schedule(dynamic,4)
    for(int k=0;k<int(faces.size());k++){
      auto &f=faces[k];
      for(int j=0;j<f.h;j++)for(int i=0;i<f.w;i++){
        V sum={};float total=0;
        int range=pass?2:1;
        for(int y=max(0,j-range);y<=min(int(f.h-1),j+range);y++)
          for(int x=max(0,i-range);x<=min(int(f.w-1),i+range);x++){
            float weight=pass?float((3-abs(y-j))*(3-abs(x-i))):((x==i&&y==j)?15.f:1.f);
            sum=sum+buf[f.pix(x,y)]*weight;total+=weight;
          }
        int id=f.pix(i,j); V v=sum*(1.f/total);
        if(!pass)direct[id]=v;
        else v=v+direct[id];
        rad[id]=v*f.albedo;
        if(pass==passes-1)direct[id]=v;
      }
    }
    fprintf(stderr,"  transfer %d/%d\n",pass+1,passes);
  }
  vector<unsigned char> data(3*W*H);
  for(auto &f:faces)for(int y=-1;y<=f.h;y++)for(int x=-1;x<=f.w;x++){
    int id=f.pix(clamp(x,0,int(f.w)-1),clamp(y,0,int(f.h)-1));
    for(int c=0;c<3;c++)data[3*f.pix(x,y)+c]=(unsigned char)min(255.f,127.5f*sqrtf(max(0.f,direct[id][c]))+.5f);
  }
  FILE* out=fopen(argv[2],"wb");if(!out)return 3;
  fwrite(data.data(),1,data.size(),out);probes(out,rad);fclose(out);
}
