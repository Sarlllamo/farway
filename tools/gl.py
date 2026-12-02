import json,struct,numpy as np
def load(path):
    d=open(path,'rb').read()
    L=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+L])
    off=20+L; L2=struct.unpack('<I',d[off:off+4])[0]; binc=d[off+8:off+8+L2]
    return j,binc
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def acc(j,b,i):
    a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
    dt=np.dtype(CT[a['componentType']]); n=NC[a['type']]
    start=bv.get('byteOffset',0)+a.get('byteOffset',0)
    stride=bv.get('byteStride',0) or dt.itemsize*n
    raw=np.frombuffer(b,dtype=np.uint8,count=stride*(a['count']-1)+dt.itemsize*n,offset=start)
    if stride==dt.itemsize*n: arr=np.frombuffer(raw.tobytes(),dtype=dt).reshape(a['count'],n)
    else:
        arr=np.lib.stride_tricks.as_strided(np.frombuffer(raw.tobytes(),dtype=dt),shape=(a['count'],n),strides=(stride,dt.itemsize)).copy()
    if a.get('normalized'): arr=arr.astype(np.float32)/np.iinfo(dt).max
    return arr
def qmat(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),0],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),0],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y),0],[0,0,0,1]])
def local(n):
    if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
    M=np.eye(4)
    if 'scale' in n: M=np.diag(list(n['scale'])+[1])@M
    if 'rotation' in n: M=qmat(n['rotation'])@M
    if 'translation' in n: T=np.eye(4); T[:3,3]=n['translation']; M=T@M
    return M
def instances(j):
    out=[]
    def walk(i,P):
        n=j['nodes'][i]; M=P@local(n)
        if 'mesh' in n: out.append((i,n['mesh'],M))
        for c in n.get('children',[]): walk(c,M)
    for r in j['scenes'][j.get('scene',0)]['nodes']: walk(r,np.eye(4))
    return out
