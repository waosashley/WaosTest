import os,sys,json,warnings,torch,numpy as np
warnings.filterwarnings('ignore')
R=os.environ['TETO_IA_DIR'];sys.path.insert(0,R+'/src/knn-vc')
from wavlm.WavLM import WavLM,WavLMConfig
from hifigan.models import Generator
from hifigan.utils import AttrDict
def codificador():
    c=torch.load(R+'/modelos/wavlm6.pt',map_location='cpu',weights_only=True)
    m=WavLM(WavLMConfig(c['cfg']));m.load_state_dict({k:v.float() if v.is_floating_point() else v for k,v in c['model'].items()});return m.eval()
def vocoder():
    h=AttrDict(json.load(open(R+'/src/knn-vc/hifigan/config_v1_wavlm.json')));g=Generator(h)
    g.load_state_dict(torch.load(R+'/modelos/hifigan.pt',map_location='cpu',weights_only=True)['generator']);g.eval();g.remove_weight_norm();return g
def rasgos(m,x):
    with torch.inference_mode(): return m.extract_features(x[None],output_layer=6)[0][0]
