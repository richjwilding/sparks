"""Native visual-dependency fingerprints for the browser PPTX renderer."""
import hashlib,json,posixpath,zipfile
from pathlib import Path
from urllib.parse import unquote
import xml.etree.ElementTree as ET

REL='{http://schemas.openxmlformats.org/package/2006/relationships}'
P='{http://schemas.openxmlformats.org/presentationml/2006/main}'
NONVISUAL={'notesSlide','notesMaster','comments','commentAuthors','tags'}

def fingerprints(path,slide_count):
    with zipfile.ZipFile(path) as z:
        names=set(z.namelist());types=ET.fromstring(z.read('[Content_Types].xml'))
        overrides={x.get('PartName').lstrip('/'):x.get('ContentType') for x in types if x.tag.endswith('Override')}
        defaults={x.get('Extension'):x.get('ContentType') for x in types if x.tag.endswith('Default')}
        def relationships(part):
            file=posixpath.join(posixpath.dirname(part),'_rels',posixpath.basename(part)+'.rels')
            if file not in names:return []
            rows=[]
            for r in ET.fromstring(z.read(file)):
                kind=r.get('Type','').rsplit('/',1)[-1]
                if kind in NONVISUAL:continue
                if r.get('TargetMode')=='External':raise ValueError('External preview relationships are unsupported')
                target=r.get('Target','')
                target=posixpath.normpath(target.lstrip('/') if target.startswith('/') else posixpath.join(posixpath.dirname(part),target))
                if target not in names:target=unquote(target)
                if target not in names or target.startswith('../'):raise ValueError('Preview relationship target missing')
                rows.append((r.get('Id'),r.get('Type'),target))
            return sorted(rows)
        memo={}
        def graph(start):
            seen=set();pending=list(start)
            while pending:
                part=pending.pop()
                if part in seen:continue
                seen.add(part);pending.extend(r[2] for r in relationships(part))
            h=hashlib.sha256()
            for part in sorted(seen):
                if part not in memo:
                    data=z.read(part);kind=overrides.get(part,defaults.get(part.rsplit('.',1)[-1],''))
                    if kind.endswith('xml'):data=ET.canonicalize(data).encode()
                    memo[part]=hashlib.sha256(data).hexdigest()
                h.update(json.dumps([part,memo[part],overrides.get(part,defaults.get(part.rsplit('.',1)[-1])),relationships(part)],sort_keys=True).encode())
            return h.hexdigest()
        presentation=ET.fromstring(z.read('ppt/presentation.xml'))
        slides=presentation.find(P+'sldIdLst');by_id={r[0]:r[2] for r in relationships('ppt/presentation.xml')}
        ordered=[by_id[s.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')] for s in slides]
        presentation.remove(slides)
        for tag in ['notesMasterIdLst','notesSz']:
            node=presentation.find(P+tag)
            if node is not None:presentation.remove(node)
        global_parts=[r[2] for r in relationships('ppt/presentation.xml') if not r[1].endswith('/slide')]
        properties=b''.join(z.read(n) for n in ['docProps/core.xml','docProps/app.xml'] if n in names)
        context=hashlib.sha256(ET.tostring(presentation)+graph(global_parts).encode()+properties).hexdigest()
        if len(ordered)!=slide_count:raise ValueError('Native slide order mismatch')
        return [hashlib.sha256(json.dumps([context,i,graph([part])]).encode()).hexdigest() for i,part in enumerate(ordered)]
