"""Dependency invalidation checks against a real synthetic OOXML package; no Office process needed."""
import sys,io,json,zipfile,tempfile,importlib.util,xml.etree.ElementTree as ET
from pathlib import Path
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('preview','src/worker/office/preview.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
base=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()));parts={n:base.read(n) for n in base.namelist()};results=[]
with tempfile.TemporaryDirectory() as tmp:
 def keys(changes=None):
  values={**parts,**(changes or {})};path=Path(tmp)/'test.pptx'
  with zipfile.ZipFile(path,'w') as z:
   for n,b in values.items():z.writestr(n,b)
  return module.fingerprints(path,3)
 original=keys()
 for prefix,label,expected in [('ppt/slides/slide1.xml','slide',[0]),('ppt/charts/chart1.xml','chart',[1]),('ppt/embeddings/','embedded workbook',[1]),('ppt/theme/','theme',[0,1,2]),('ppt/slideMasters/slideMaster1.xml','master',[0,1,2]),('ppt/slideLayouts/slideLayout','layout',[0,1,2]),('docProps/core.xml','properties',[0,1,2])]:
  name=next(n for n in parts if n.startswith(prefix) and not n.endswith('.rels'))
  payload=parts[name]+b' '
  if name.endswith('.xml'):
   root=ET.fromstring(parts[name]);root.set('cacheTest','changed');payload=ET.tostring(root)
  changed=keys({name:payload});actual=[i for i,(a,b) in enumerate(zip(original,changed)) if a!=b];assert actual==expected,(label,actual,expected);results.append(label)
 # XML serialization whitespace outside the root is not a visual change.
 name='ppt/slides/slide1.xml';assert keys({name:b'\n'+parts[name].split(b'?>',1)[-1]})==original;results.append('canonical XML')
print(json.dumps(results))
