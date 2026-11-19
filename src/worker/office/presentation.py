"""Bounded native PPTX operations. No network, arbitrary scripts or file paths from Pi."""
import time
JOB_START=time.perf_counter()
import copy,hashlib,json,os,re,sys,zipfile,uuid
from pathlib import Path
import xml.etree.ElementTree as ET
from lxml import etree
from pptx import Presentation
sys.path.insert(0,'/opt/hermes-office/scripts');sys.path.insert(0,'/work')
from pptx_edit import replace_in_text_frame,update_chart,move_slide,remove_slide,duplicate_slide
from template_deck import build_template,fill
from canvas import create as create_canvas,paint as paint_canvas,RISK
from text_fit import fit_slide,LayoutFitError
from objects import inventory as object_inventory,patch as patch_objects
from semantics import load as load_definitions,palette as risk_palette,update as update_palette,frameworks,load_frameworks,framework_action,prune_links,guard_linked_edits

ROOT=Path('/work');OUT=ROOT/'output';OUT.mkdir(exist_ok=True);Path(os.environ['HOME']).mkdir(parents=True,exist_ok=True)
req=json.loads((ROOT/'request.json').read_text());op=req['operation'];changed=set();object_checks=[];fit_targets={}
def layout_exception(kind,error,tb):
    if isinstance(error,LayoutFitError):
        issues=error.issues
        (OUT/'layout-diagnostics.json').write_text(json.dumps({'version':1,'status':'needs_repair','totalIssues':len(issues),'issues':issues[:10000],'truncated':len(issues)>10000}))
    sys.__excepthook__(kind,error,tb)
sys.excepthook=layout_exception



def package_check(path):
    with zipfile.ZipFile(path) as z:
        entries=z.infolist()
        if len({e.filename for e in entries})!=len(entries):raise ValueError('Duplicate presentation package entries')
        if len(entries)>3000 or sum(x.file_size for x in entries)>64*1024*1024:raise ValueError('Presentation package exceeds supported limits')
        if 'ppt/presentation.xml' not in z.namelist():raise ValueError('Expected a native PowerPoint file')
        for e in entries:
            n=e.filename.lower()
            if n.startswith('/') or '..' in n.split('/') or e.flag_bits&1:raise ValueError('Invalid presentation package entry')
            if any(v in n for v in ['vbaproject','activex','externallink','oleobject']) or ('embeddings/' in n and not n.endswith('.xlsx')):raise ValueError('Macros and embedded objects are not supported')
            if n.endswith(('.xml','.rels')):
                raw=z.read(e)
                if b'<!DOCTYPE' in raw or b'<!ENTITY' in raw or b'macroenabled' in raw.lower():raise ValueError('XML entities are not supported')
                tree=ET.fromstring(raw)
                if any(x.get('TargetMode')=='External' for x in tree.iter()):raise ValueError('External links are not supported in this first presentation release')
                if any(x.tag.rsplit('}',1)[-1] in ['oleObj','control','timing','relIds','videoFile','audioFile'] for x in tree.iter()):raise ValueError('Animations, media and SmartArt are not supported in this release')


def inventory(p):
    items=[]
    for i,s in enumerate(p.slides):
        sid=s._element.cSld.get('name','')
        if not re.fullmatch(r'slide-[a-f0-9-]{36}',sid):sid='slide-'+str(uuid.uuid4());s._element.cSld.set('name',sid)
        blocks=[{'id':x.shape_id,'name':x.name,'text':x.text[:5000]} for x in s.shapes if x.has_text_frame and x.text.strip()]
        charts=[{'categories':[str(c.label) for c in x.chart.plots[0].categories],'series':{v.name:list(v.values) for v in x.chart.series}} for x in s.shapes if x.has_chart]
        title=next((b['text'] for b in blocks if 'title' in b['name'] or 'headline' in b['name']),blocks[0]['text'] if blocks else 'Slide '+str(i+1))
        items.append({'id':sid,'index':i,'width':round(p.slide_width/914400,5),'height':round(p.slide_height/914400,5),'title':title[:200],'text':blocks[:180],'objects':object_inventory(s),'objectCount':len(s.shapes),'charts':charts,'notes':s.notes_slide.notes_text_frame.text if s.has_notes_slide else '', 'tables':[[[c.text for c in row.cells] for row in x.table.rows] for x in s.shapes if x.has_table], 'ratings':[{'name':x.name,'score':int(x._element.nvSpPr.cNvPr.get('descr').split(':')[1]),'label':RISK[int(x._element.nvSpPr.cNvPr.get('descr').split(':')[1])][0],'fill':str(x.fill.fore_color.rgb)} for x in s.shapes if x.shape_type==1 and re.fullmatch(r'sparks-risk:[1-5]',x._element.nvSpPr.cNvPr.get('descr') or '')]})
    if len(items)>30 or len(json.dumps(items))>180000:raise ValueError('Presentation inventory exceeds the supported size')
    return items


base=ROOT/'base.pptx'
if op=='create':
    if req['plan'].get('mode')=='canvas':p=create_canvas(req['plan'])
    else:build_template(ROOT/'template.pptx');fill(ROOT/'template.pptx',req['plan'],OUT/'deck.pptx');p=Presentation(OUT/'deck.pptx')
elif op in ['edit','import','validate']:
    package_check(base);p=Presentation(base);load_definitions(p);load_frameworks(p)
    if not 1<=len(p.slides)<=30:raise ValueError('Presentations support 1–30 slides')
    old_inventory=inventory(p);before={s._element.cSld.get('name'):etree.tostring(s._element,method='c14n') for s in p.slides}
    if op=='edit':
        actions=req.get('actions',[])
        if not isinstance(actions,list) or not 1<=len(actions)<=30:raise ValueError('Supply 1–30 targeted edit actions')
        for action_index,a in enumerate(actions):
            if not isinstance(a,dict) or set(a)-{'op','slide','old','new','categories','series','to','content','footer','notes','changes','remove','add','definitions','framework','frameworkId','links','objectIds','minFontSize'}:raise ValueError('Invalid edit action')
            if a.get('op') in ['define_framework','update_framework','bind_framework','unbind_framework']:
                prior_text={native._element.cSld.get('name'):{x.shape_id:x.text for x in native.shapes if x.has_text_frame} for native in p.slides} if req.get('_fitChangedText') else {}
                affected,reports=framework_action(p,a);changed.update(affected);object_checks.extend(reports)
                if req.get('_fitChangedText'):
                    for native in p.slides:
                        sid=native._element.cSld.get('name');old=prior_text.get(sid,{})
                        fit_targets.setdefault(sid,set()).update(x.shape_id for x in native.shapes if x.has_text_frame and x.text!=old.get(x.shape_id,x.text))
                continue
            if a.get('op')=='update_risk_palette':
                fields_allowed={'op','definitions'}
                if set(a)-fields_allowed:raise ValueError('Invalid risk palette fields')
                affected,reports=update_palette(p,a.get('definitions'));changed.update(affected);object_checks.extend(reports);continue
            ids=[s._element.cSld.get('name') for s in p.slides]
            if a.get('slide') not in ids:raise ValueError('Unknown slide ID; inspect the current file first')
            i=ids.index(a['slide']);s=p.slides[i];changed.add(a['slide'])
            if a['op']=='fit_text':
                if set(a)-{'op','slide','objectIds','minFontSize'}:raise ValueError('Text fitting accepts slide and optional objectIds')
                ids=a.get('objectIds')
                if ids is not None and (not isinstance(ids,list) or not 1<=len(ids)<=160 or any(type(i) is not int for i in ids) or len(set(ids))!=len(ids)):raise ValueError('Choose 1–160 unique native IDs')
                object_checks.append(fit_slide(s,ids,a.get('minFontSize',9)))
            elif a['op']=='replace_text':
                old,new=a.get('old'),a.get('new')
                if not isinstance(old,str) or not old or not isinstance(new,str) or max(len(old),len(new))>5000:raise ValueError('Text replacements require bounded old/new text')
                risk_names={x.name+'.text' for x in s.shapes if x.shape_type==1 and re.fullmatch(r'sparks-risk:[1-5]',x._element.nvSpPr.cNvPr.get('descr') or '')}
                if any(x.has_text_frame and old in x.text and (x.name in risk_names or re.fullmatch(r'sparks-risk:[1-5]',x._element.nvSpPr.cNvPr.get('descr') or '')) for x in s.shapes):raise ValueError('Use update_objects on the semantic rating box so score, colour and level remain consistent')
                controlled={l['objectId'] for f in frameworks(p) for l in f['links'] if f['id']!='risk' and l['slide']==a['slide'] and l.get('labelMode','none')!='none'}
                from objects import companion
                if any(old in (companion(s,x) or x).text for x in s.shapes if x.shape_id in controlled):raise ValueError('Edit the linked framework label instead')
                if req.get('_fitChangedText'):
                    fit_targets.setdefault(a['slide'],set()).update(x.shape_id for x in s.shapes if (x.has_text_frame and old in x.text) or (x.has_table and any(old in c.text for row in x.table.rows for c in row.cells)))
                frames=[x.text_frame for x in s.shapes if x.has_text_frame]+[c.text_frame for x in s.shapes if x.has_table for row in x.table.rows for c in row.cells]
                if sum(t.text.count(old) for t in frames)!=1:raise ValueError('Replacement must match exactly once on the selected slide')
                # Avoid the helper's documented first-style fallback for mixed-format matches.
                for t in frames:
                    for paragraph in t.paragraphs:
                        if old in paragraph.text and not any(old in r.text for r in paragraph.runs):
                            styles={r._r.rPr.xml if r._r.rPr is not None else '' for r in paragraph.runs}
                            if len(styles)>1:raise ValueError('Select a smaller text span to preserve mixed formatting')
                    replace_in_text_frame(t,old,new)
            elif a['op']=='update_objects':
                guard_linked_edits(p,s,a.get('changes',[]))
                object_checks.append(patch_objects(s,a,p.slide_width/914400,p.slide_height/914400))
                if req.get('_fitChangedText'):fit_targets.setdefault(a['slide'],set()).update(c['id'] for c in a.get('changes',[]) if set(c.get('set',{}))&{'text','fontSize','bold','italic','x','y','w','h','rating'})
            elif a['op']=='compose_slide':
                prune_links(p,a['slide'])
                paint_canvas(s,a.get('content'),i,a.get('footer',''));object_checks.append(fit_slide(s,min_font_size=6,input_path='actions/'+str(action_index)+'/content'))
            elif a['op']=='set_notes':
                if not isinstance(a.get('notes'),str) or len(a['notes'])>16000:raise ValueError('Speaker notes require at most 16000 characters')
                s.notes_slide.notes_text_frame.text=a['notes']
            elif a['op']=='update_chart':
                cats,series=a.get('categories'),a.get('series')
                import math
                if not isinstance(cats,list) or not 1<=len(cats)<=100 or any(not isinstance(c,str) or len(c)>200 for c in cats) or not isinstance(series,dict) or not 1<=len(series)<=8:raise ValueError('Invalid chart data')
                if any(not isinstance(v,list) or len(v)!=len(cats) or any(type(n) not in [int,float] or not math.isfinite(n) for n in v) for v in series.values()):raise ValueError('Chart values must match categories')
                path=ROOT/'chart.json';path.write_text(json.dumps({'slide':i,'categories':cats,'series':series}));update_chart(p,path)
            elif a['op']=='move_slide':
                if type(a.get('to')) is not int or not 0<=a['to']<len(p.slides):raise ValueError('Invalid slide destination')
                move_slide(p,i,a['to'])
            elif a['op']=='remove_slide':
                if len(p.slides)==1:raise ValueError('Keep at least one slide')
                remove_slide(p,i)
            elif a['op']=='duplicate_slide':
                if len(p.slides)>=30:raise ValueError('Presentation slide limit reached')
                j=duplicate_slide(p,i);p.slides[j]._element.cSld.set('name','slide-'+str(uuid.uuid4()));prune_links(p,a['slide'],p.slides[j]._element.cSld.get('name'))
            else:raise ValueError('Unsupported native edit action')
    if req.get('_fitChangedText'):
        fit_failures=[]
        for native_slide in p.slides:
            targets=fit_targets.get(native_slide._element.cSld.get('name'))
            if targets:
                targets&={x.shape_id for x in native_slide.shapes}
                if targets:
                    try:object_checks.append(fit_slide(native_slide,list(targets),min_font_size=6))
                    except LayoutFitError as e:fit_failures.extend(e.issues)
        if fit_failures:raise LayoutFitError(fit_failures)
    for s in p.slides:
        sid=s._element.cSld.get('name')
        if sid in before and sid not in changed and etree.tostring(s._element,method='c14n')!=before[sid]:raise ValueError('An unchanged slide failed preservation checks')
else:raise ValueError('Unknown native operation')
if op=='create':
    fit_failures=[]
    for index,slide in enumerate(p.slides):
        try:object_checks.append(fit_slide(slide,min_font_size=6,slide_index=index,input_path='plan/slides/'+str(index) if req['plan'].get('mode')=='canvas' else None))
        except LayoutFitError as e:fit_failures.extend(e.issues)
    if fit_failures:raise LayoutFitError(fit_failures)
items=inventory(p)
prune_links(p)
load_edit_ms=(time.perf_counter()-JOB_START)*1000;save_start=time.perf_counter()
p.save(OUT/'deck.pptx');package_check(OUT/'deck.pptx')
if base.exists():
    with zipfile.ZipFile(base) as a,zipfile.ZipFile(OUT/'deck.pptx') as b:
        for key in a.namelist():
            if key.startswith('ppt/media/') and (key not in b.namelist() or a.read(key)!=b.read(key)):raise ValueError('Source image preservation failed')
save_validate_ms=(time.perf_counter()-save_start)*1000;preview_start=time.perf_counter()
render_profile=req.get('_renderProfile')
from preview import fingerprints
visual_fingerprints=fingerprints(OUT/'deck.pptx',len(items));files=[];render_timings={'officeInvocations':0,'rasterizedPages':0};reused=[];rendered=[]
timings={'loadEditMs':load_edit_ms,'saveValidateMs':save_validate_ms,'previewMs':(time.perf_counter()-preview_start)*1000,**render_timings,'nativeTotalMs':(time.perf_counter()-JOB_START)*1000}
# Bound generated output before sending any bytes to trusted storage.
if sum(x.stat().st_size for x in OUT.rglob('*') if x.is_file())>80*1024*1024:raise ValueError('Preview output exceeds supported limits')
(OUT/'result.json').write_text(json.dumps({'inventory':items,'riskPalette':risk_palette(p),'frameworks':frameworks(p),'previews':[str(Path(f).relative_to(OUT)) if f else None for f in files],'previewRenderer':'aiden0z','renderProfile':render_profile,'visualFingerprints':visual_fingerprints,'reusedPreviews':reused,'renderedSlides':rendered,'timings':timings,'changedSlides':list(changed),'objectEdits':object_checks,'validation':{'package':True,'unchangedSlidesPreserved':True,'native':True,'rendered':False,**({'unchangedObjectsPreserved':True} if object_checks else {})},'toolchain':'sparks-native-v3/hermes-pptx-a5f20c5'}))
print(json.dumps({'ok':True,'slides':len(items)}))
