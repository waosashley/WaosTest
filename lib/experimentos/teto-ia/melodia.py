# Devuelve a la voz convertida la entonación de la voz de origen (PSOLA), sin tocar el timbre.
import numpy as np
SR,H=16000,160
def seguir(x):
    """Tono por cuadro de 10 ms; 0 donde no hay voz."""
    n=len(x)//H;p=np.pad(x,(400,800));o=np.zeros(n)
    if not n: return o
    w=np.stack([p[i*H:i*H+800] for i in range(n)]);w=w-w.mean(1,keepdims=True)
    a=np.fft.irfft(np.abs(np.fft.rfft(w,2048))**2)[:,:201]*(800/(800-np.arange(201)))
    e=a[:,0]/800;l=a[:,32:161];k=l.argmax(1)+32
    # Entre picos casi iguales se queda con el más agudo: evita caer una octava.
    for i in range(n):
        for d in (2,3):
            j=round(k[i]/d)
            if j>=32 and a[i,j]>.9*a[i,k[i]]: k[i]=j
    v=(a[np.arange(n),k]>.5*a[:,0])&(e>1e-4);o[v]=SR/k[v]
    s=np.pad(o,2,mode='edge');m=np.median(np.stack([s[i:i+n] for i in range(5)]),0)
    return np.where(o>0,m,0)
def entonar(y,x,base=290.,tono=0.,viveza=1.):
    fx,fy=seguir(x),seguir(y);n=min(len(fx),len(fy));fx,fy=fx[:n],fy[:n];v=fx>0
    if v.sum()<5: return y
    st=12*np.log2(fx[v]/np.median(fx[v]));t=np.arange(n)
    c=np.interp(t,t[v],np.clip(st,-7,9)*viveza)+tono
    c=np.convolve(np.pad(c,2,mode='edge'),np.ones(5)/5,'valid')
    meta=base*2**(c/12)
    # Marcas de periodo de la voz convertida, siempre en el mismo pico de la onda.
    s=np.convolve(y,np.ones(15)/15,'same');M=[];P=[];i=0;voz=False
    while i<len(y):
        f=fy[min(n-1,i//H)]
        if f>0:
            p=SR/f;a,b=(i-.2*p,i+.2*p) if voz else (i,i+p);a=max(0,int(a));q=s[a:int(b)+1]
            if not len(q): break
            m=a+int(q.argmax())
            if M and m<=M[-1]: m=int(M[-1]+p)
            M.append(m);P.append(p);i=int(m+p)
        else: M.append(i);P.append(0);i+=80
        voz=f>0
    M=np.array(M);o=np.zeros(len(y)+400);g=np.zeros_like(o);i=float(M[0])
    while i<len(y):
        a=int(np.abs(M[max(0,np.searchsorted(M,i)-1):][:2]-i).argmin())+max(0,np.searchsorted(M,i)-1)
        p=P[a];R=int(round(p or 80));m=int(M[a]) if p else int(i);d=int(round(i))
        j=np.arange(-R,R);j=j[(d+j>=0)&(m+j>=0)&(m+j<len(y))&(d+j<len(o))]
        w=.5+.5*np.cos(np.pi*j/R);o[d+j]+=y[m+j]*w;g[d+j]+=w
        i+=float(np.clip(SR/meta[min(n-1,d//H)],p*.6,p*1.5)) if p else 80
    return (o/np.maximum(g,.5))[:len(y)].astype('f4')
