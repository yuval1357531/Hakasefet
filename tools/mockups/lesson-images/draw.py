# Lesson image sketches, drawn in light: python draw.py [order ...]  -> <order>.jpg
import sys, math, numpy as np, cv2
from multiprocessing import Pool
S=900; C=S/2; pi=math.pi
BLUE=(.16,.45,1.); ICE=(.45,.75,1.); GOLD=(1.,.52,.12); FIRE=(1.,.28,.05); VIO=(.55,.25,1.); TEAL=(.1,.85,.75); RED=(1.,.12,.16); GREEN=(.15,.9,.4); ROSE=(1.,.3,.45)
Y,X=np.mgrid[0:S,0:S].astype(np.float32); XN=(X-C)/C; YN=(Y-C)/C; R=np.hypot(XN,YN); TH=np.arctan2(YN,XN)
WALL=cv2.imread('../../../assets/stone-wall-bg.jpg',0).astype(np.float32)/255
def G(m,s):
    k=max(1,int(s/5)); 
    if k>1: m=cv2.resize(m,(S//k,S//k),interpolation=cv2.INTER_AREA)
    m=cv2.GaussianBlur(m,(0,0),s/k); return cv2.resize(m,(S,S),interpolation=cv2.INTER_CUBIC) if k>1 else m
def fbm(rng,o=6,b=3):
    f=np.zeros((S,S),np.float32); a=1;t=0
    for i in range(o): f+=a*cv2.resize(rng.random((b*2**i+2,)*2).astype(np.float32),(S,S),interpolation=cv2.INTER_CUBIC); t+=a; a*=.55
    return f/t
def lin(a,b,n=200): return np.linspace(a,b,n)
def spline(p,n=24,closed=False):
    p=np.array(p,float); p=np.vstack([p[-1],p,p[:2]]) if closed else np.vstack([p[0],p,p[-1]]); o=[]
    for i in range(1,len(p)-2):
        t=np.linspace(0,1,n,endpoint=False)[:,None]; a,b,c,d=p[i-1:i+3]
        o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return np.vstack(o+[p[-2][None]])
class Art:
    def __init__(s,seed,wall=.9,fog=.5,dust=260,wy=.3):
        s.r=np.random.default_rng(seed); s.m={}; s.occ=np.ones((S,S),np.float32); s.add=np.zeros((S,S,3),np.float32)
        s.fog=fbm(s.r); h=WALL.shape[0]; w=min(WALL.shape[1],h); q=min(w,int(h*.8)); y=int(wy*(h-q)); s.w=cv2.resize(WALL[y:y+q,:q],(S,S)); s.w=s.w/max(.02,np.percentile(s.w,92)); s.kw,s.kf,s.nd=wall,fog,dust
    def L(s,c): return s.m.setdefault(c,np.zeros((S,S),np.float32))
    def line(s,p,c=BLUE,w=3,a=1.,closed=False):
        t=np.zeros((S,S),np.uint8); q=np.round((np.array(p)*C+C)*16).astype(np.int32); cv2.polylines(t,[q.reshape(-1,1,2)],closed,255,max(1,int(w)),cv2.LINE_AA,4); m=s.L(c); np.maximum(m,t/255.*a,out=m)
    def grad(s,p,c,w,a0,a1,k=40):
        p=np.array(p); n=len(p)
        for i in range(k):
            i0,i1=int(i*(n-1)/k),int((i+1)*(n-1)/k)+1; t=i/(k-1); s.line(p[i0:i1+0 if i1>i0+1 else i0+2],c,w(t) if callable(w) else w,a0+(a1-a0)*t)
    def fill(s,p,c,a=1.,soft=0):
        t=np.zeros((S,S),np.uint8); cv2.fillPoly(t,[np.round((np.array(p)*C+C)*16).astype(np.int32)],255,cv2.LINE_AA,4); t=t/255.*a
        if soft: t=G(t.astype(np.float32),soft)
        m=s.L(c); np.maximum(m,t,out=m)
    def solid(s,p,keep=.0):
        t=np.zeros((S,S),np.uint8); cv2.fillPoly(t,[np.round((np.array(p)*C+C)*16).astype(np.int32)],255,cv2.LINE_AA,4); t=t/255.
        for k in s.m: s.m[k]*=1-t*(1-keep)
        s.occ*=1-t*.93; s.add*=(1-t*(1-keep))[...,None]
    def circ(s,x,y,r,c=BLUE,w=3,a=1.,ry=None,a0=0,a1=2*pi): t=lin(a0,a1,260); s.line(np.c_[x+r*np.cos(t),y+(ry or r)*np.sin(t)],c,w,a)
    def dot(s,x,y,r,c=ICE,a=1.): d=np.hypot(XN-x,YN-y); m=s.L(c); np.maximum(m,np.clip((r-d)*C/1.5+.5,0,1)*a,out=m)
    def field(s,f,c): m=s.L(c); np.maximum(m,f.astype(np.float32),out=m)
    def dots(s,p,c,rng=(1,2.5),a=(.3,1)):
        m=s.L(c)
        for x,y in p:
            i,j=int(x*C+C),int(y*C+C)
            if 2<i<S-3 and 2<j<S-3: cv2.circle(m,(i,j),int(s.r.integers(1,max(2,int(rng[1])+1))),float(s.r.uniform(*a)),-1,cv2.LINE_AA)
    def save(s,name,ex=1.25,core=.75,halo=1.):
        b=s.add.copy(); wide=np.zeros((S,S,3),np.float32)
        for c,m in s.m.items():
            c=np.array(c,np.float32); g=m*.9+halo*(G(m,3)*.7+G(m,9)*.75+G(m,26)*.8); w=G(m,70)*1.5+G(m,170)*1.6
            b+=g[...,None]*c+(np.clip(m,0,1)**1.4*core)[...,None]; wide+=w[...,None]*c
        amb=np.array([.010,.020,.045],np.float32)
        b+=s.occ[...,None]*(wide*(.16+s.kw*s.w[...,None]*.62+s.kf*(np.clip(s.fog-.38,0,1)*2.2)[...,None])+amb*(1+2*s.w[...,None]*s.kw))
        d=np.zeros((S,S),np.float32)
        for _ in range(s.nd): cv2.circle(d,(int(s.r.integers(S)),int(s.r.integers(S))),int(s.r.integers(1,3)),float(s.r.uniform(.15,1)),-1,cv2.LINE_AA)
        b+=(d+G(d,3))[...,None]*(wide*1.1+.02)
        b*=(1-np.clip(R-.62,0,1)**1.5*.95)[...,None]; b=1-np.exp(-b*ex); b+=s.r.normal(0,.008,(S,S,1))
        o=cv2.resize((np.clip(b,0,1)*255).astype(np.uint8)[...,::-1],(600,600),interpolation=cv2.INTER_AREA); cv2.imwrite(f'{name}.jpg',o,[1,90])
HEAD=spline([(-.30,1.1),(-.28,.66),(-.37,.38),(-.52,.10),(-.57,-.20),(-.47,-.52),(-.22,-.72),(.08,-.74),(.31,-.61),(.41,-.40),(.415,-.24),(.39,-.12),(.45,0),(.555,.13),(.54,.185),(.44,.205),(.45,.255),(.505,.305),(.45,.35),(.49,.405),(.44,.46),(.435,.52),(.46,.60),(.41,.685),(.28,.715),(.12,.70),(.07,.80),(.10,1.1)])
def scrib(r,cx,cy,rad,n=46): a=np.cumsum(r.uniform(1.2,2.9,n)); q=rad*r.uniform(.35,1,n); return spline(np.c_[cx+q*np.cos(a),cy+q*np.sin(a)],20)
def flame(x,y,h,w,k=0): 
    t=lin(0,1,90); L=-w*np.sin(pi*t**.62)*(1-t*.25); sway=.18*h*np.sin(t*3.2+k)*t**2
    return np.vstack([np.c_[x+L+sway,y-t*h],np.c_[x-L+sway,y-t*h][::-1]])
D={}
def art(n): 
    def f(g): D[n]=g; return g
    return f
@art(0)
def _():
    a=Art(1); p=scrib(a.r,-.42,-.08,.36,40); a.line(p,GOLD,3,.9); x=lin(-.2,1.05,300); a.grad(np.c_[x,-.08+.16*np.exp(-(x+.2)*2.1)*np.sin((x+.2)*17)],BLUE,5,.9,1); a.save(0)
@art(7)
def _():
    a=Art(7); 
    for r,w,q in((.74,5,1),(.67,2,.6),(.30,2,.5)): a.circ(0,0,r,BLUE,w,q)
    for i in range(72):
        t=i*pi/36; l=.60 if i%6 else .54; a.line([(l*math.cos(t),l*math.sin(t)),(.65*math.cos(t),.65*math.sin(t))],BLUE,2 if i%6 else 4,.55 if i%6 else 1)
    u=np.array([math.cos(-pi/2+.55),math.sin(-pi/2+.55)]); v=np.array([-u[1],u[0]])
    a.line([-u*.5,v*.07,-v*.07],BLUE,3,.8,True); t=lin(0,1,80); w=.085*np.sin(pi*t**.6); sw=.02*np.sin(t*9)*t
    f=np.vstack([u*(t[:,None]*.62)+v*(w+sw)[:,None],(u*(t[:,None]*.62)+v*(-w+sw)[:,None])[::-1]]); a.fill(f,GOLD,.55); a.line(f,FIRE,3,.9); a.fill(f*.62,GOLD,1); a.dot(0,0,.035,ICE); a.save(7)
def chl(n,m,s=1): return np.cos(n*pi*XN/1.7)*np.cos(m*pi*YN/1.7)+s*np.cos(m*pi*XN/1.7)*np.cos(n*pi*YN/1.7)
def plate(name,f,inner,outer,w,seed):
    a=Art(seed,wall=.25,fog=.25,dust=60); e=np.clip((.82-R)*14,0,1); gy,gx=np.gradient(f); g=np.hypot(gx,gy)*C+1.2; d=np.exp(-(f/g/w)**2)*e; n=cv2.GaussianBlur(a.r.random((S,S)).astype(np.float32),(0,0),.8); d=d*np.clip((n-.38)*6,0,1); mix=1/(1+np.exp((R-.40)*14)); a.field(d*mix,inner); a.field(d*(1-mix)*.9,outer); a.circ(0,0,.85,BLUE,5,1); a.circ(0,0,.90,BLUE,1,.5); a.field(np.exp(-(R/.04)**2),ICE); a.save(name,core=.5,halo=.6)
@art(8)
def _(): plate(8,np.sin(R*13+.4)+1.15*np.cos(6*TH)*np.sin(R*8.5),ICE,BLUE,.018,8)
@art(9)
def _(): plate(9,np.sin(R*22)+1.0*np.cos(12*TH)*np.sin(R*15)+.7*np.cos(6*TH)*np.cos(R*9),GOLD,BLUE,.013,9)
@art(11)
def _():
    a=Art(11,wall=.9); cs=[RED,(1.,.42,.08),(1.,.75,.12),GOLD,GREEN,(.2,.65,1.),VIO]
    for k in(1,2,3): t=lin(0,pi,120); r=.22*k; a.line(np.c_[r*np.cos(t),-.16+r*np.sin(t)*1.0],GOLD,6,1)
    a.line([(0,-.16),(0,.72)],GOLD,7,1); a.line([(-.26,.74),(.26,.74)],GOLD,6,1); a.line([(-.16,.66),(.16,.66)],GOLD,4,.8)
    for i in range(7): x=(i-3)*.22; a.line([(x-.045,-.17),(x+.045,-.17)],GOLD,5,1); f=flame(x,-.21,.25 if i!=3 else .34,.05,i); a.fill(f,cs[i],.7); a.line(f,cs[i],3,1)
    a.save(11)
@art(10)
def _():
    a=Art(10); y=lin(-.72,.72,400)
    for k in range(0,400,11):
        q=.24*math.sin(y[k]*8.5); z=abs(math.cos(y[k]*8.5)); a.line([(-q,y[k]),(q,y[k])],BLUE,2,.25+.3*z)
    a.line(np.c_[.24*np.sin(y*8.5),y],GOLD,6,1); a.line(np.c_[-.24*np.sin(y*8.5),y],BLUE,6,1)
    for i,q in((.78,.9),(.82,.35)): a.circ(0,0,i,BLUE,3,q,ry=i); 
    a.field(np.exp(-(R/.13)**2)*.7,GOLD); a.save(10)
@art(12)
def _():
    a=Art(12); pr=spline([(.20,-.18),(.30,-.02),(.40,.18),(.36,.42),(.20,.58),(.15,.66),(.25,.72)]); v=np.vstack([pr,pr[::-1]*[-1,1]])
    yy=np.clip((YN+.18)/.8,0,1); a.fill(v,GOLD,.5); a.m[GOLD]*=1.25-yy*.75
    a.field(np.exp(-(XN/(.045+.05*np.clip(-YN,0,1)))**2)*(YN<-.1)*.95,GOLD); a.circ(0,-.18,.20,GOLD,4,1,ry=.05); a.line(pr,BLUE,5,1); a.line(pr*[-1,1],BLUE,5,1); a.line([(-.25,.72),(.25,.72)],BLUE,5,1)
    for k in range(7):
        x0=(k-3)*.05; t=lin(0,1,60); sx=1 if k>3 else -1 if k<3 else 0
        if sx: a.grad(np.c_[x0+sx*(.12+.05*abs(k-3))*np.sqrt(t),-.2-.13*np.sin(pi*np.minimum(t*1.2,1))+t**2*(.55+.1*abs(k-3))],GOLD,2,.8,.05,20)
    a.save(12)
@art(14)
def _():
    a=Art(14,wall=.5,dust=120); p,q=(-.38,0),(.38,0)
    for i in range(30):
        t0=(i+.5)*2*pi/30; x,y=p[0]+.085*math.cos(t0),.085*math.sin(t0); L=[(x,y)]
        for _ in range(1500):
            r1=math.hypot(x-p[0],y)**2+1e-6; r2=math.hypot(x-q[0],y)**2+1e-6; ex=(x-p[0])/r1-(x-q[0])/r2; ey=y/r1-y/r2; n=math.hypot(ex,ey); x+=ex/n*.006; y+=ey/n*.006; L.append((x,y))
            if r2<.0075 or abs(x)>1.6 or abs(y)>1.6: break
        L=np.array(L); l=len(L); xs=L[:,0]
        for c,w in((BLUE,np.clip(.5-xs/.7,0,1)),(GOLD,np.clip(.5+xs/.7,0,1))):
            for j in range(0,l-1,12): 
                if w[j]>.03: a.line(L[j:j+14],c,3,float(w[j])*.85)
    a.dot(*p,.085,BLUE,1); a.dot(*q,.085,GOLD,1); a.save(14)
@art(17)
def _():
    a=Art(17); rr=lambda x,y,w,h,r:np.vstack([np.c_[x+sx*(w-r)+r*np.cos(t),y+sy*(h-r)+r*np.sin(t)] for sx,sy,t in((1,1,lin(0,pi/2,20)),(-1,1,lin(pi/2,pi,20)),(-1,-1,lin(pi,1.5*pi,20)),(1,-1,lin(1.5*pi,2*pi,20)))])
    a.line(rr(0,.02,.40,.64,.10),BLUE,5,1,True); a.line(rr(0,.02,.17,.34,.06),BLUE,3,.7,True); a.fill(rr(0,-.15,.135,.14,.04),ROSE,.85); a.line(rr(0,-.15,.135,.14,.04),ROSE,4,1,True)
    t=lin(0,2*pi,200); h=np.c_[16*np.sin(t)**3,-(13*np.cos(t)-5*np.cos(2*t)-2*np.cos(3*t)-np.cos(4*t))]/16*.055; a.fill(h+[0,-.15],ICE,1)
    for k in range(14):
        an=-pi/2+(k-6.5)*.19; p=[(.20*math.cos(an),-.20+.18*math.sin(an))]; 
        for j in range(7): d=p[-1]; an2=an+a.r.normal(0,.55); p.append((d[0]+.085*math.cos(an2),d[1]+.085*math.sin(an2)))
        a.line(p,ROSE,2,.65)
    a.save(17)
@art(20)
def _():
    a=Art(20,wall=.5)
    for k in range(58):
        r0=a.r.uniform(.66,1.25); t=a.r.uniform(0,2*pi)+lin(0,a.r.uniform(.5,1.5),80); w=r0*(1+.06*np.sin(t*6+k)); a.line(np.c_[w*np.cos(t),w*np.sin(t)],BLUE,a.r.integers(1,4),a.r.uniform(.12,.6))
    q=.43; f=[(-q,-q),(q,-q),(q,q),(-q,q)]; a.solid(f); a.line(f,GOLD,9,1,True); g=.37; a.line([(-g,-g),(g,-g),(g,g),(-g,g)],GOLD,2,.6,True); a.dot(0,0,.03,ICE); a.field(np.exp(-(R/.10)**2)*.5,GOLD); a.save(20)
@art(21)
def _():
    a=Art(21,wall=.3)
    def warp(x,y): d=np.hypot(x,y-.0); k=.62*np.exp(-(d/.55)**2); return np.c_[x*(1-k*.55),y*(1-k*.55)]
    for v in np.linspace(-1.3,1.3,19): u=lin(-1.3,1.3,200); a.line(warp(u,np.full(200,v)),BLUE,2,.5); a.line(warp(np.full(200,v),u),BLUE,2,.5)
    q=.25; f=[(-q,-q),(q,-q),(q,q),(-q,q)]; a.solid(f); a.line(f,GOLD,10,1,True); a.fill(np.array(f)*.55,GOLD,.5,18); a.save(21)
@art(24)
def _():
    a=Art(24); a.line(HEAD,BLUE,5,1); x=lin(-.40,.30,500); e=np.exp(-((x+.05)/.2)**2); a.line(np.c_[x,-.28+e*.20*np.sin(x*95)*np.sin(x*13+1)],GOLD,4,1)
    for i in range(3): a.circ(-.05,-.28,.28+.035*i,GOLD,1,.35-.1*i)
    a.save(24)
@art(25)
def _():
    a=Art(25,wall=.2,fog=.9); 
    for i in range(90): t=i*2*pi/90+a.r.normal(0,.01); l=a.r.uniform(.45,1.25); a.grad(np.c_[lin(.16,l,40)*math.cos(t),lin(.16,l,40)*math.sin(t)],GOLD,1,.5,0,10)
    a.dot(0,0,.13,GOLD,1); a.field(np.exp(-(R/.2)**2),GOLD); a.circ(0,0,.36,ICE,4,.9); a.circ(0,0,.60,BLUE,4,.8)
    t=lin(0,2*pi,500); w=.78+.022*np.sin(t*24)+.012*np.sin(t*41); a.line(np.c_[w*np.cos(t),w*np.sin(t)],BLUE,3,.7); a.save(25)
@art(26)
def _():
    a=Art(26,wall=.25,fog=.5)
    for i in range(9):
        y=.78-i*.145; w=.62*.84**i; h=.055*.9**i; q=max(.05,1-(i/3.2)**1.3) if i<4 else .07; c=GOLD if i<3 else BLUE; x=.10*math.sin(i*.7); a.line([(x-w,y),(x+w,y),(x+w*.93,y-h*1.3),(x-w*.93,y-h*1.3)],c,4 if i<3 else 2,q if i<3 else .22,True)
        if i==2: a.fill([(x-w,y),(x+w,y),(x+w*.93,y-h*1.3),(x-w*.93,y-h*1.3)],GOLD,.75)
    a.field(np.exp(-((XN-.1)/.22)**2-((YN-.44)/.20)**2)*.4,GOLD); a.dot(.05,-.62,.012,ICE,1); a.field(np.exp(-(np.hypot(XN-.05,YN+.62)/.03)**2)*.8,ICE); a.save(26)
@art(27)
def _():
    a=Art(27); 
    for k in range(5): a.line(flame(0,.78,.5+.07*k,.30-.05*k,k),FIRE,3,.75)
    a.fill(flame(0,.78,.42,.17),GOLD,.75); y=lin(.35,-.80,600)
    for k in range(3): u=(.35-y)/1.15; a.grad(np.c_[(.20*(1-u)+.03)*np.sin(y*13+k*2.1),y],GOLD if k else ICE,3,.95,.9,60)
    a.line([(0,.3),(0,-.95)],ICE,3,.6); a.field(np.exp(-(np.hypot(XN,YN+.72)/.07)**2),ICE); a.save(27)
@art(28)
def _():
    a=Art(28,wall=.5); cs=[RED,(1.,.42,.08),(1.,.75,.12),GREEN,(.2,.65,1.),(.3,.3,1.),VIO]; a.line([(0,.92),(0,-.92)],ICE,2,.5)
    for i,c in enumerate(cs):
        y=.72-i*.24; n=[4,6,8,10,12,14,18][i]; t=lin(0,2*pi,400); r=.095+.022*np.cos(n*t); a.line(np.c_[r*np.cos(t),y+r*np.sin(t)],c,3,1); a.circ(0,y,.052,c,2,.8); a.dot(0,y,.022,c,1)
    y=lin(.72,-.72,500)
    for sg in(1,-1): a.line(np.c_[sg*.20*np.sin((y-.72)/.24*pi/1),y],BLUE,2,.55)
    a.save(28)
@art(29)
def _():
    a=Art(29); x=lin(-1.05,1.05,900); n=np.interp(x,lin(-1.05,1.05,95),a.r.uniform(-1,1,95)); a.line(np.c_[x,n*.62*np.clip(-x*1.15+.02,0,1)**.8],RED,3,.85); 
    a.L(RED)[:,int(C*.98):]=0; e=x>-.03; a.line(np.c_[x[e],0*x[e]],ICE,6,1); a.dot(0,0,.04,ICE); a.field(np.exp(-(R/.12)**2)*.8,BLUE); a.circ(.52,0,.26,BLUE,2,.5); a.circ(.52,0,.36,BLUE,1,.3); a.save(29)
@art(36)
def _():
    a=Art(36); x=lin(-1.05,.02,500)
    for k in range(6): a.grad(np.c_[x,(.26-.03*k)*np.sin(x*8+k*.45)*np.clip((.05-x)*1.3,0,1)**.6],BLUE,3,.3+.1*k,1,30)
    c=np.array([.45,0]); s=.27; v=[np.array([math.cos(t),math.sin(t)])*s*1.15+c for t in(np.arange(6)*pi/3+pi/6)]; a.line(v,GOLD,6,1,True)
    for i in(1,3,5): a.line([c,v[i]],GOLD,6,1)
    a.fill(v,GOLD,.18); a.line([(.02,0),(.19,0)],ICE,4,1); a.save(36)
@art(37)
def _():
    a=Art(37); t=lin(-pi/2,1.5*pi,600); f=lambda t,k:np.c_[k*np.cos(t)/(1+np.sin(t)**2),k*.95*np.sin(t)*np.cos(t)/(1+np.sin(t)**2)]
    for i in range(5): k=.80-.05*i; a.line(f(lin(-pi/2,pi/2,300),k),GOLD,5 if not i else 2,1 if not i else .55-.1*i); a.line(f(lin(pi/2,1.5*pi,300),k),BLUE,5 if not i else 2,1 if not i else .55-.1*i)
    a.field(np.exp(-(R/.10)**2),ICE); a.save(37)
@art(40)
def _():
    a=Art(40); g=lambda p:np.array(p)+[0,-.16]; T=[(-.38,-.10),(-.20,-.30),(.20,-.30),(.38,-.10)]; B=(0,.40); a.fill(g(T+[B]),BLUE,.20); a.line(g(T+[B]),ICE,5,1,True)
    M=[(-.38,-.10),(-.14,-.06),(.14,-.06),(.38,-.10)]; a.line(g(M),ICE,3,.9)
    for p,q in((( -.20,-.30),(-.14,-.06)),((.20,-.30),(.14,-.06)),((0,-.30),(-.14,-.06)),((0,-.30),(.14,-.06)),((-.14,-.06),B),((.14,-.06),B)): a.line(g([p,q]),BLUE,3,.8)
    for i in range(5): a.circ(0,.72,.14+.15*i,BLUE,3,.6-.11*i,ry=(.14+.15*i)*.20)
    a.field(np.exp(-(np.hypot(XN,YN+.18)/.14)**2)*.55,ICE); a.save(40)
@art(42)
def _():
    a=Art(42,wall=1.5,wy=.7); r=a.r; t=np.sort(r.uniform(0,2*pi,17)); q=r.uniform(.60,.76,17); ro=np.c_[q*np.cos(t),q*np.sin(t)*.9]; a.line(ro,BLUE,3,.5,True)
    for i in range(17):
        p=ro[i]; L=[p]
        for k in(.72,.48,.30): L.append(p*k+r.normal(0,.035,2))
        a.grad(spline(L,12),GOLD,2,.1,.95,12)
    g=np.array([(-.24,-.07),(-.13,-.20),(.13,-.20),(.24,-.07),(0,.26)]); a.fill(g,GOLD,.7); a.line(g,ICE,4,1,True); a.line([g[0],g[3]],ICE,3,.9)
    for p in((-.08,-.07),(.08,-.07)): a.line([(0,-.20),p,(0,.26)],ICE,2,.8)
    a.save(42)
@art(43)
def _():
    a=Art(43,wall=0,fog=.3,dust=0); k=8; t=np.abs(((TH/(2*pi)*k)%1)-.5)*2*pi/k; l=np.log(R+.02); u=np.exp(l)*np.cos(t)*3; v=np.exp(l)*np.sin(t)*3; f=np.zeros((S,S)); z=u+1j*v
    for i in range(9): z=np.abs(z.real)+1j*np.abs(z.imag); z=z/(np.abs(z)**2+1e-3)-(.62+.36j); f+=np.exp(-7*np.abs(z))
    f=f/np.percentile(f,99); e=np.clip((.93-R)*6,0,1); h=(np.sin(l*5)+1)/2; f=np.clip(f,0,1.4)**2.4; a.field(f*e*h,VIO); a.field(f*e*(1-h),TEAL); a.field(np.exp(-(R/.09)**2),GOLD); a.save(43,core=.35,halo=.5)
@art(44)
def _():
    a=Art(44,wall=0,fog=.35,dust=420); r=a.r; n=5200; d=r.exponential(.30,n); k=r.integers(0,2,n)*pi; t=k+np.log(d+.05)*2.7+r.normal(0,.20,n); x=d*np.cos(t)*1.05; y=d*np.sin(t)*.50; g=-.35; px=x*math.cos(g)-y*math.sin(g)+.08; py=x*math.sin(g)+y*math.cos(g)-.28; i=d<.3; a.dots(np.c_[px,py][~i],BLUE,(1,1.5),(.2,.9)); a.dots(np.c_[px,py][i],GOLD,(1,1.5),(.25,.9)); a.field(np.exp(-(np.hypot(XN-.08,YN+.28)/.085)**2),GOLD)
    t=lin(0,1,120); a.grad(np.c_[-.42+.5*t**1.4,.82-1.05*t],ICE,3,1,.15,40); a.dot(-.42,.82,.028,ICE)
    for i in range(4): a.circ(-.42,.82,.08+.07*i,BLUE,2,.7-.15*i)
    a.save(44)
@art(46)
def _():
    a=Art(46); t=lin(0,2*pi,400); h=lambda s:np.c_[16*np.sin(t)**3,-(13*np.cos(t)-5*np.cos(2*t)-2*np.cos(3*t)-np.cos(4*t))]/16*s
    for i in range(6): a.line(h(.34+.11*i)+[0,-.02],GOLD if i<2 else BLUE,5 if not i else 2,1 if not i else .62-.09*i)
    a.fill(h(.30)+[0,-.02],GOLD,.35,14); a.field(np.exp(-(np.hypot(XN,YN+.03)/.10)**2)*.9,GOLD); a.save(46)
@art(48)
def _():
    a=Art(48,wall=.15,fog=.6,dust=300)
    for k in range(120): r0=a.r.uniform(.24,1.3); t0=a.r.uniform(0,2*pi); u=lin(0,a.r.uniform(.5,1.9),90); q=r0*np.exp(u*.16); a.line(np.c_[q*np.cos(t0+u),q*np.sin(t0+u)*.92],BLUE if k%7 else ICE,a.r.integers(1,4),a.r.uniform(.12,.65)*min(1,.3+r0))
    a.circ(0,0,.20,ICE,3,.6); a.dot(0,0,.045,GOLD); a.field(np.exp(-(R/.11)**2)*.8,GOLD); a.save(48)
@art(49)
def _():
    a=Art(49); a.line(HEAD*[.92,1]+[-.18,.02],BLUE,5,1); p=scrib(a.r,-.25,-.26,.27,44); e=p[-1]; a.line(p,GOLD,3,.85); q=spline([p[-6],e,(.10,-.42),(.32,-.50),(.60,-.50),(1.1,-.50)],40); a.line(q,GOLD,4,1); a.save(49)
@art(50)
def _():
    a=Art(50,wall=.4,fog=.9); w=.018+.10*np.clip(-YN+.25,0,2); a.field(np.exp(-(XN/w)**2)*np.clip(.9-.3*np.abs(YN),0,1)*(YN<.45)*.75,ICE); 
    for i in range(8): a.circ(0,-.92+.17*i,.52-.055*i,BLUE,2,.25+.08*i,ry=(.52-.055*i)*.22)
    a.dot(0,.45,.05,GOLD); a.field(np.exp(-(np.hypot(XN,YN-.45)/.10)**2),GOLD)
    for i in range(4): a.circ(0,.62,.18+.17*i,GOLD,3,.6-.14*i,ry=(.18+.17*i)*.20)
    a.save(50)
@art(51)
def _():
    a=Art(51,wall=.3); t=lin(.62*pi,2.38*pi,200); b=np.c_[.36*np.cos(t),-.24+.36*np.sin(t)]; n=np.vstack([[(-.13,.24)],b[:1],b,b[-1:],[(.13,.24)]]); a.line(b,GOLD,5,1); a.line([b[0],(-.12,.22)],GOLD,5,1); a.line([b[-1],(.12,.22)],GOLD,5,1)
    for i in range(3): a.line([(-.12+.015*i,.25+.055*i),(.12-.015*i,.25+.055*i)],ICE,4,.9)
    a.line([(-.05,.2),(-.08,-.12),(0,-.22),(.08,-.12),(.05,.2)],GOLD,3,1); r=a.r
    for x,y,w,h in((-.80,.62,.30,.24),(-.43,.52,.34,.34),(-.02,.62,.26,.24),(.31,.46,.22,.40),(.58,.60,.28,.26)):
        a.line([(x,y),(x+w,y),(x+w,y+h),(x,y+h)],BLUE,3,.9,True)
        for k in range(3): a.line([(x+.04,y+.07+k*.055),(x+w*r.uniform(.45,.85),y+.07+k*.055)],BLUE,2,.5)
        a.line([(x+w/2,y),(x+w/2,y-.07),(0,y-.07) if False else (x+w/2,y-.07)],BLUE,2,.5)
    a.line([(-.65,.45),(.72,.45)],BLUE,1,.4); a.save(51)
def gear(x,y,r,n,ph=0):
    o=[]; 
    for i in range(n):
        for d,q in((0,.84),(.22,.84),(.30,1),(.68,1),(.76,.84)): t=ph+(i+d)*2*pi/n; o.append((x+r*q*math.cos(t),y+r*q*math.sin(t)))
    return o
@art(53)
def _():
    a=Art(53,wy=.6); 
    for g in((-.62,-.58,.34,12,.1),(.66,-.50,.30,11,.3),(-.60,.62,.30,11,0),(.62,.64,.35,12,.2)): a.line(gear(*g),BLUE,3,.45,True); a.circ(g[0],g[1],g[2]*.45,BLUE,2,.35)
    G0=np.array(gear(0,0,.50,16)); a.line(G0[:58],BLUE,5,1); 
    for k in range(5): P=G0[58+k*4:63+k*4]; a.line(P*(1.06+.09*k)+[.02*k,-.02*k*k],BLUE,4,.8-.12*k)
    f=flame(0,.27,.52,.155,.5); a.fill(f,GOLD,.55); a.line(f,FIRE,4,1); a.fill(flame(0,.24,.28,.08),GOLD,1); a.save(53)
@art(55)
def _():
    a=Art(55,wall=0,fog=.15,dust=0); r=a.r; m=np.zeros((S,S),np.uint8)
    for c in range(0,S,22):
        y=int(r.integers(-300,0)); 
        while y<S+40:
            n=int(r.integers(8,26))
            for k in range(n): cv2.putText(m,str(r.integers(0,2)),(c,y+k*23),cv2.FONT_HERSHEY_SIMPLEX,.55,int(35+200*(k/n)**2.5),1,cv2.LINE_AA)
            y+=n*23+int(r.integers(20,180))
    a.field(m/255.*.85,BLUE); d=[(-.20,.72),(-.20,-.44),(.20,-.44),(.20,.72)]; a.solid(d); a.fill(d,GOLD,.55); a.field(np.exp(-(XN/.11)**2-((YN-.1)/.42)**2),GOLD); a.line(d,ICE,5,1); a.fill([(-.20,.72),(.20,.72),(.62,1.1),(-.62,1.1)],GOLD,.35,10); a.save(55,core=.5,halo=.8)
@art(56)
def _():
    a=Art(56,wall=.3,fog=.6); x=lin(-1.1,1.1,500)
    for k in range(13): a.line(np.c_[x,.26+k*.062+(.07+.009*k)*np.sin(x*4.2+k*.55)*np.cos(x*1.3)],BLUE,3,.95-.065*k)
    b=np.array([(-.30,.06),(.30,.06),(.17,.24),(-.17,.24)])+[0,.0]; a.solid(b); a.fill(b,GOLD,.25); a.line(b,GOLD,5,1,True); a.line([(0,.06),(0,-.34)],GOLD,4,1); a.fill([(.0,-.34),(.0,0),(.23,0)],GOLD,.45); a.line([(0,-.34),(0,.0),(.23,.0)],GOLD,4,1,True); a.line([(-.0,.06),(-.17,.24)],GOLD,2,.5); a.save(56)
@art(57)
def _():
    a=Art(57,wall=.25,fog=.5); 
    for i in range(9): q=.07+.115*i+.006*i*i; a.circ(0,.34,q,BLUE,5 if i<3 else 3,1-.095*i,ry=q*.27)
    f=flame(0,-.18,.30,.085); f[:,1]=-.33-(f[:,1]+.33)*-1; a.line(f,ICE,4,1,True); a.fill(f,ICE,.5); a.field(np.exp(-(XN/.008)**2)*np.clip((.34-YN)*2,0,1)*(YN>-.15)*.5,ICE); a.field(np.exp(-(XN/.06)**2-((YN-.34)/.025)**2),ICE); a.save(57)
@art(58)
def _():
    a=Art(58,wall=.5); t=lin(0,2*pi,300); 
    for i in range(34): an=pi/2+(i+.5)*pi/34; l=a.r.uniform(.60,.95); p=np.c_[lin(.50,l,8),np.zeros(8)]; p[1:,1]+=a.r.normal(0,.022,7); ro=np.array([[math.cos(an),math.sin(an)],[-math.sin(an),math.cos(an)]]); a.line(p@ro,RED,2,.6)
    for i in range(26): an=-pi/2+(i+.5)*pi/26; l=.72 if i%2 else .92; a.line([(.50*math.cos(an),.50*math.sin(an)),(l*math.cos(an),l*math.sin(an))],GOLD,4,.9)
    a.circ(0,0,.45,RED,5,.9,a0=pi/2,a1=1.5*pi); a.circ(0,0,.45,GOLD,6,1,a0=-pi/2,a1=pi/2); h=(R<.44)&(XN>0); a.field(h*(.28+.3*np.exp(-(R/.3)**2)),GOLD); a.line([(0,-.96),(0,.96)],ICE,2,.5); a.save(58)
@art(59)
def _():
    a=Art(59,wall=.2,fog=.7); m=[(-1.1,.75),(-.62,.18),(-.45,.34),(0,-.42),(.28,.02),(.42,-.10),(1.1,.75)]; a.line(m,BLUE,5,1); 
    for p in(((0,-.42),(-.06,-.10),(.05,.12),(-.04,.40)),((-.62,.18),(-.56,.42)),((.42,-.10),(.40,.20))): a.line(p,BLUE,2,.5)
    q=spline([(-.30,1.0),(.25,.72),(-.22,.50),(.14,.28),(-.06,.05),(.03,-.15),(0,-.42)],40); a.grad(q,GOLD,lambda t:max(2,9-7*t),.9,1,60); a.field(np.exp(-(np.hypot(XN,YN+.47)/.07)**2),GOLD)
    for an in np.arange(8)*pi/4: a.grad(np.c_[lin(.05,.26 if an%(pi/2)<.1 else .15,30)*math.cos(an),-.47+lin(.05,.26 if an%(pi/2)<.1 else .15,30)*math.sin(an)],ICE,3,1,.1,8)
    a.save(59)
@art(63)
def _():
    a=Art(63); r=a.r; a.grad([(0,-.85+.5*t) for t in lin(0,1,40)],ICE,7,.7,1,10)
    def br(x,y,an,l,d,s):
        if d==0: a.dots([(x,y)],GOLD,(1,3),(.6,1)); return
        x2,y2=x+l*math.cos(an),y+l*math.sin(an); a.line([(x,y),(x2,y2)],BLUE if d<5 else ICE,max(1,d-1),.45+.09*d)
        e=((abs(x2)-.37)/.36)**2+((y2-.12)/.64)**2
        for q in(-1,1): 
            if e<1.15 and abs(x2)>.03: br(x2,y2,an+q*r.uniform(.28,.62)+(.10 if y2<.2 else -.05)*s*0,l*r.uniform(.74,.88),d-1,s)
    for s in(-1,1): br(0,-.35,pi/2-s*.95,.23,8,s)
    for s in(-1,1): a.line(spline([(s*.10,-.36),(s*.26,-.56),(s*.46,-.44),(s*.64,-.05),(s*.72,.40),(s*.60,.66),(s*.34,.54),(s*.13,.40),(s*.11,0),(s*.10,-.2)]),BLUE,4,.8)
    a.save(63)
def run(n): D[n](); return n
if __name__=='__main__':
    ns=[int(x) for x in sys.argv[1:]] or sorted(D)
    with Pool(4) as p: print(len(p.map(run,ns,1)))
