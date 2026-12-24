# Lee PCM s16 mono 16 kHz por stdin y devuelve PCM s16 16 kHz con el timbre de Teto.
import os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from nucleo import *
import torch.nn.functional as F
from melodia import entonar
torch.set_num_threads(3)
class Conv:
    def __init__(s):
        s.m,s.g=codificador(),vocoder()
        s.p=torch.load(R+'/modelos/teto.pt',map_location='cpu',weights_only=True).float();s.n=F.normalize(s.p,dim=1)
    def __call__(s,x,k=4,**mel):
        with torch.inference_mode():
            q=rasgos(s.m,F.pad(x,(160,160)));i=(F.normalize(q,dim=1)@s.n.T).topk(k,dim=1).indices
            y=s.g(s.p[i].mean(1)[None]).flatten()
        y=torch.from_numpy(entonar(y.numpy(),x.numpy(),**mel))
        r=y[y.abs()>.01].pow(2).mean().sqrt() if (y.abs()>.01).any() else 1
        return y*min(.17/float(r),.95/float(y.abs().max()))
if __name__=='__main__':
    x=torch.from_numpy(np.frombuffer(sys.stdin.buffer.read(),'<i2').astype('f4')/32768);c=Conv();mel=dict(zip(('tono','viveza'),map(float,sys.argv[1:])));S=16000*20
    # Tramos de 20 s cortados en el punto más silencioso, para no gastar memoria sin límite.
    while len(x):
        n=len(x)
        if n>S:
            e=x[S-48000:S].abs().unfold(0,1600,800).mean(1);n=S-48000+int(e.argmin())*800+800
        if n>=1600: sys.stdout.buffer.write((c(x[:n],**mel).clamp(-1,1)*32000).short().numpy().tobytes());sys.stdout.flush()
        x=x[n:]
