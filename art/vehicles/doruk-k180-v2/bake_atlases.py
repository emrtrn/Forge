"""Deterministic object-space albedo, roughness, metalness and tangent relief bake.
Invoked by build_v2.py in host Python (numpy, numba, opencv, Pillow).
"""
import math
import sys
from pathlib import Path
import cv2
import numpy as np
from numba import njit
from PIL import Image

HERE=Path(__file__).resolve().parent

@njit
def saturate(x):
    return min(1.,max(0.,x))

@njit
def ramp(lo,hi,x):
    t=saturate((x-lo)/(hi-lo))
    return t*t*(3-2*t)

@njit
def noise(x,y,z):
    # Interpolated lattice hash. Inputs are metres multiplied by a spatial frequency.
    ix,iy,iz=math.floor(x),math.floor(y),math.floor(z)
    fx,fy,fz=x-ix,y-iy,z-iz
    fx,fy,fz=fx*fx*(3-2*fx),fy*fy*(3-2*fy),fz*fz*(3-2*fz)
    value=0.
    for dx in range(2):
        for dy in range(2):
            for dz in range(2):
                n=((ix+dx)*1597334677)^((iy+dy)*3812015801)^((iz+dz)*958282617)
                n=(n^(n>>16))*2246822519
                v=((n^(n>>13))&65535)/65535.
                value+=v*(fx if dx else 1-fx)*(fy if dy else 1-fy)*(fz if dz else 1-fz)
    return value

@njit
def mix(a,b,t):
    return a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t

@njit
def wood(x,y,h,cross,edge,fine):
    floor=h<1.287
    along=x if cross else y
    across=x if floor else h
    pitch=.195 if floor else .1875
    origin=-1.17 if floor else 1.30
    board=math.floor((across-origin)/pitch)
    local=(across-origin)/pitch-board
    seed=board*3.67+(9.2 if cross else (1.5 if x>0 else 2.88))
    # Elliptical knots displace surrounding growth lines; every board has a different phase.
    knotpos=(noise(seed,3.,4.)-.5)*1.35
    kx=(along-knotpos)/.14
    ky=(local-.48)/.32
    knot=math.exp(-kx*kx-ky*ky)
    warped=across+.009*math.sin(along*3.7+seed)+.024*knot+.004*noise(along*7,seed,1.)
    grain=noise(along*2.8,warped*198,seed)*.60+noise(along*12,warped*510,seed)*.40
    ring=.5+.5*math.sin(warped*645+1.8*noise(along*2,across*27,seed))
    raw=mix((62.,45.,32.),(173.,142.,102.),saturate(.14+.54*grain+.22*ring+.15*fine-.55*knot))
    raw=mix(raw,(155.,142.,119.),.26*noise(along*3,across*21,seed))
    # Grain-length splits near the arrises, islands of old blue on the less abraded fibres.
    long=noise(along*2.3,warped*41,seed+7)
    islands=noise(along*1.3,across*15,seed-2)
    threshold=.42+.13*math.cos(board*2.5+seed*.28)+(.15 if floor else 0.)
    wear=.20*(1-ramp(0,.075,min(local,1-local)))+.20*(1-ramp(0,.005,edge))
    chips=noise(along*42,warped*110,seed+12)
    flakes=noise(along*19,across*59,seed-8)
    paint=ramp(threshold-.023,threshold+.023,.31*long+.33*islands+.16*grain+.12*chips+.08*flakes-wear)
    paint*=1-.80*ramp(.76,.95,.42*grain+.32*chips+.26*fine)
    color=mix(raw,mix((39.,66.,83.),(83.,110.,126.),.36*long+.40*fine+.24*flakes),paint*.94)
    crack=ramp(.70,.85,noise(along*4,warped*382,seed))*(1-paint)
    return mix(color,(54.,45.,36.),crack*.74),.83-.21*paint+.08*(fine-.5),0.,.21*grain+.09*ring+.11*paint-.25*crack

@njit
def sample(x,y,h,kind,cross,edge):
    broad=noise(x*2+11,y*2,h*2)
    patch=noise(x*13,y*13+5.2,h*13)
    fine=noise(x*155+4.6,y*155,h*155)
    if kind==4:
        return wood(x,y,h,cross,edge,fine)
    if kind==0:
        color=mix((43.,72.,98.),(61.,96.,126.),.30*broad+.34*patch+.36*fine)
        rough=.325+.065*patch
        metal=.07
    elif kind==1:
        color=mix((115.,115.,109.),(170.,167.,154.),.59+.22*patch+.19*(fine-.5))
        rough=.32+.15*patch
        metal=.81
    elif kind==3:
        color=mix((73.,74.,70.),(139.,139.,127.),.39+.31*broad+.23*patch)
        rough=.41+.15*patch
        metal=.72
    elif kind==5:
        return mix((48.,48.,43.),(87.,82.,70.),.45*broad+.55*fine),.79,0.,.11*fine
    else:
        color=mix((43.,46.,46.),(90.,89.,82.),.50*broad+.30*patch+.20*fine)
        rough=.49+.15*patch
        metal=.55
    # Edge exposure breaks into flakes. Runoff starts at actual rail/rocker joints.
    lip=1-ramp(.001,.017,edge)
    sill=(1-ramp(.0,.044,abs(h-.965)))*ramp(.75,1.01,abs(x))*(1 if -1.32<y<-.06 else 0)
    rail=(1-ramp(0,.044,abs(h-1.306)))*(1 if y>.09 else 0)
    shoulder=ramp(.85,1.12,abs(x))*(1-ramp(0,.025,abs(h-1.665)))*(1 if y<-1.45 else 0)
    joint=max(.77*lip,sill,rail,.65*shoulder)
    broken=.46*noise(x*47,y*47,h*47)+.34*fine+.20*patch
    wear=ramp(.83,.94,broken+.35*joint)
    oxidation=ramp(.86,1.00,.30*patch+.44*broken+.11*broad+.15*fine+.40*joint)
    color=mix(color,(151.,147.,132.),wear)
    color=mix(color,mix((83.,52.,39.),(151.,88.,47.),fine),oxidation)
    rough=rough+( .86-rough)*oxidation
    metal=metal+(.82-metal)*wear
    metal*=1-oxidation
    # Dried wheel spray has a spatial envelope. Axle-centred rims remain rotation-neutral.
    if kind==3:
        dust=.18+.27*patch
    else:
        near=max(0.,1-min(abs(y+2.1),abs(y-2.1))/1.15)
        low=ramp(1.45+.16*near,.52,h)
        dust=low*(.12+.50*ramp(.32,.78,patch*.66+broad*.34))*(.60+.40*near)
    color=mix(color,mix((75.,63.,50.),(136.,114.,85.),fine),dust)
    return color,rough+(.90-rough)*dust,metal*(1-dust),.052*fine+.19*oxidation-.10*wear+.15*dust*patch

@njit
def raster(uv,pos,edge,kind,cross,chart,size):
    albedo=np.zeros((size,size,3),np.uint8)
    orm=np.zeros_like(albedo)
    heights=np.zeros((size,size),np.float32)
    ids=np.full((size,size),-1,np.int32)
    overlaps=0
    for t in range(len(uv)):
        px=uv[t,:,0]*size-.5
        py=(1-uv[t,:,1])*size-.5
        ax,ay=px[0],py[0]
        bx,by=px[1]-ax,py[1]-ay
        cx,cy=px[2]-ax,py[2]-ay
        denom=bx*cy-by*cx
        if abs(denom)<1e-9:
            continue
        pp=pos[t]
        area=np.linalg.norm(np.cross(pp[1]-pp[0],pp[2]-pp[0]))
        alt=np.array([area/max(1e-12,np.linalg.norm(pp[(j+1)%3]-pp[(j+2)%3])) for j in range(3)])
        for iy in range(max(0,math.ceil(py.min())),min(size,math.floor(py.max())+1)):
            for ix in range(max(0,math.ceil(px.min())),min(size,math.floor(px.max())+1)):
                b=((ix-ax)*cy-(iy-ay)*cx)/denom
                c=(bx*(iy-ay)-by*(ix-ax))/denom
                a=1-b-c
                if min(a,b,c)<-1e-7:
                    continue
                if ids[iy,ix]>=0 and min(a,b,c)>1e-5:
                    overlaps+=1
                ids[iy,ix]=chart[t]
                distance=min(a*alt[0] if edge[t,0] else 9.,b*alt[1] if edge[t,1] else 9.,c*alt[2] if edge[t,2] else 9.)
                x=a*pp[0,0]+b*pp[1,0]+c*pp[2,0]
                y=a*pp[0,1]+b*pp[1,1]+c*pp[2,1]
                h=a*pp[0,2]+b*pp[1,2]+c*pp[2,2]
                color,rough,metal,height=sample(x,y,h,kind[t],cross[t],distance)
                for k in range(3):
                    albedo[iy,ix,k]=int(color[k]+.5)
                orm[iy,ix,0]=255
                orm[iy,ix,1]=int(255*saturate(rough))
                orm[iy,ix,2]=int(255*saturate(metal))
                heights[iy,ix]=height
    return albedo,orm,heights,ids,overlaps

def bake(atlas,directory):
    data=np.load(directory/(atlas+".npz"))
    size=4096 if atlas=="Exterior" else 2048
    color,orm,height,ids,overlaps=raster(data['uv'],data['pos'],data['edge'],data['kind'],data['crosswise'],data['chart'],size)
    mask=ids>=0
    # Do not differentiate heights across chart cuts. Normal Y points towards increasing V.
    dx=np.where(ids==np.roll(ids,1,1),height-np.roll(height,1,1),0.)
    dy=np.where(ids==np.roll(ids,1,0),height-np.roll(height,1,0),0.)
    normal=np.stack((-dx,dy,np.ones_like(dx)),axis=2)
    normal/=np.linalg.norm(normal,axis=2,keepdims=True)
    normal=np.uint8(np.round((normal*.5+.5)*255))
    dist,nearest=cv2.distanceTransformWithLabels(np.uint8(~mask),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
    margin=(~mask)&(dist<=6.5)
    labels=nearest[margin]-1
    for name,img,base in (("BaseColor",color,(74,102,120) if atlas=="Exterior" else (113,99,78)),
                          ("MetalRough",orm,(255,160,5)),("Normal",normal,(128,128,255))):
        img[margin]=img[mask][labels]
        img[(~mask)&(~margin)]=base
        Image.fromarray(img).save(HERE/"textures"/f"{atlas}_{name}.png",compress_level=5)
    print(atlas,"covered",int(mask.sum()),"overdraw",overlaps,flush=True)

if __name__=="__main__":
    directory=Path(sys.argv[1]).resolve()
    if directory.parent!=HERE:
        raise ValueError("The bake staging directory must be inside the V2 art folder")
    for atlas in ("Exterior","Cargo"):
        bake(atlas,directory)

