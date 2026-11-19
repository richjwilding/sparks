"""Deck-owned frameworks and explicit native links, with a legacy risk adapter."""
import json,re
from lxml import etree
from pptx.oxml.ns import qn
from pptx.dml.color import RGBColor
from canvas import RISK,color,fields
from objects import risk,companion,style_text

URI='urn:co-created:sparks:risk-palette:v1'
NS='urn:co-created:sparks:semantics:v1'

def load(p):
    ext=p.part._element.find(qn('p:extLst'))
    node=next((e for e in ext if e.get('uri')==URI),None) if ext is not None else None
    if node is None:return
    payload=node.find('{'+NS+'}riskPalette')
    if payload is None or not payload.text or len(payload.text)>4000:raise ValueError('Invalid native risk definitions')
    definitions=json.loads(payload.text)
    if not isinstance(definitions,list) or len(definitions)!=5:raise ValueError('Invalid native risk definitions')
    for i,d in enumerate(definitions,1):
        fields(d,['score','label','fill','color'],'risk definition')
        if d.get('score')!=i or not isinstance(d.get('label'),str) or not 1<=len(d['label'])<=80:raise ValueError('Invalid native risk label')
        RISK[i]=(d['label'],color(d['fill']),color(d['color']))

def palette(p):
    counts={i:0 for i in RISK}
    for slide in p.slides:
        for shape in slide.shapes:
            score=risk(shape)
            if score and companion(slide,shape) is not None:counts[score]+=1
    return [{'score':i,'label':label,'fill':fill,'color':ink,'count':counts[i]} for i,(label,fill,ink) in RISK.items()]

def update(p,definitions):
    if not isinstance(definitions,list) or not 1<=len(definitions)<=5:raise ValueError('Choose 1–5 risk colours')
    seen=set();updates={}
    for d in definitions:
        fields(d,['score','fill','color'],'risk palette change');score=d.get('score')
        if type(score) is not int or score not in RISK or score in seen or not set(d)&{'fill','color'}:raise ValueError('Invalid risk colour selection')
        seen.add(score);label,fill,ink=RISK[score];updates[score]=(label,color(d.get('fill',fill)),color(d.get('color',ink)))
    if not any(row['count'] for row in palette(p)):raise ValueError('This file has no explicitly linked rating boxes')
    reports=[];changed=[]
    for slide in p.slides:
        before={s.shape_id:etree.tostring(s._element,method='c14n') for s in slide.shapes};touched=set()
        for shape in slide.shapes:
            score=risk(shape);linked=companion(slide,shape)
            if score not in updates or linked is None:continue
            _,fill,ink=updates[score];shape.fill.solid();shape.fill.fore_color.rgb=RGBColor.from_string(fill);style_text(linked.text_frame,{'color':ink});touched.update([shape.shape_id,linked.shape_id])
        for shape in slide.shapes:
            if shape.shape_id not in touched and etree.tostring(shape._element,method='c14n')!=before[shape.shape_id]:raise ValueError('Unlinked object preservation failed')
        if touched:changed.append(slide._element.cSld.get('name'));reports.append({'changed':sorted(touched),'unchangedObjectsPreserved':True})
    RISK.update(updates)
    persist_risk(p)
    return changed,reports

def persist_risk(p):
    root=p.part._element;ext=root.find(qn('p:extLst'))
    if ext is None:ext=etree.SubElement(root,qn('p:extLst'))
    for old in list(ext):
        if old.get('uri')==URI:ext.remove(old)
    node=etree.SubElement(ext,qn('p:ext'),uri=URI);payload=etree.SubElement(node,'{'+NS+'}riskPalette',nsmap={'spark':NS})
    payload.text=json.dumps([{k:v for k,v in row.items() if k!='count'} for row in palette(p)],separators=(',',':'))

# Generic deck-owned frameworks. Risk is a compatibility adapter, not the schema.
FRAMEWORK_URI='urn:co-created:sparks:frameworks:v1'
def identifier(v):
    if not isinstance(v,str) or not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,39}',v):raise ValueError('Invalid framework/value ID')
    return v

def label(v):
    if not isinstance(v,str) or not 1<=len(v.strip())<=80 or any(ord(c)<32 for c in v):raise ValueError('Framework labels require 1–80 plain-text characters')
    return v

def validate_framework(d):
    fields(d,['id','name','values'],'framework');identifier(d.get('id'));label(d.get('name'))
    values=d.get('values')
    if not isinstance(values,list) or not 1<=len(values)<=32:raise ValueError('Frameworks support 1–32 values')
    seen=set()
    for v in values:
        fields(v,['id','label','fill','color'],'framework value');identifier(v.get('id'));label(v.get('label'));v['fill']=color(v.get('fill'));v['color']=color(v.get('color'))
        if v['id'] in seen:raise ValueError('Duplicate framework value ID')
        seen.add(v['id'])
    if d['id']=='risk' and [v['id'] for v in values]!=[str(i) for i in range(1,6)]:raise ValueError('The compatible risk framework keeps scores 1–5')
    return d

def framework_data(p):
    return getattr(p,'_sparks_frameworks',{'frameworks':[],'links':[]})

def risk_links(p):
    links=[]
    for s in p.slides:
        for shape in s.shapes:
            score=risk(shape);linked=companion(s,shape)
            if score and linked is not None:
                first=linked.text.split('\n')[0];prefix=first.rsplit(' ',1)[0] if ' ' in first else ''
                links.append({'slide':s._element.cSld.get('name'),'objectId':shape.shape_id,'frameworkId':'risk','valueId':str(score),'labelMode':'rating','prefix':prefix})
    return links

def frameworks(p):
    data=framework_data(p);items=copy_data(data['frameworks']);links=copy_data(data['links'])+risk_links(p)
    if any(l['frameworkId']=='risk' for l in links) or any(f['id']=='risk' for f in items):
        items=[f for f in items if f['id']!='risk']+[{'id':'risk','name':next((f['name'] for f in items if f['id']=='risk'),'Risk'), 'values':[{'id':str(i),'label':name,'fill':fill,'color':ink} for i,(name,fill,ink) in RISK.items()]}]
    return [{**f,'values':[{**v,'count':sum(l['frameworkId']==f['id'] and l['valueId']==v['id'] for l in links)} for v in f['values']],'links':[l for l in links if l['frameworkId']==f['id']]} for f in items]

def copy_data(value):return json.loads(json.dumps(value))

def persist_frameworks(p):
    data=framework_data(p)
    # Scores/legacy descriptors remain authoritative for risk assignments.
    if any(f['id']=='risk' for f in data['frameworks']):
        risk_def=next(f for f in frameworks(p) if f['id']=='risk');data['frameworks']=[f if f['id']!='risk' else {k:v for k,v in risk_def.items() if k!='links'} for f in data['frameworks']]
        for f in data['frameworks']:
            for v in f['values']:v.pop('count',None)
    if len(data['frameworks'])>16 or len(data['links'])>2000:raise ValueError('Framework count/link limit exceeded')
    raw=json.dumps({'version':1,**data},separators=(',',':'))
    if len(raw)>256000:raise ValueError('Framework metadata exceeds supported limits')
    root=p.part._element;ext=root.find(qn('p:extLst'))
    if ext is None:ext=etree.SubElement(root,qn('p:extLst'))
    for old in list(ext):
        if old.get('uri')==FRAMEWORK_URI:ext.remove(old)
    node=etree.SubElement(ext,qn('p:ext'),uri=FRAMEWORK_URI);etree.SubElement(node,'{'+NS+'}frameworks',nsmap={'spark':NS}).text=raw
    if any(f['id']=='risk' for f in data['frameworks']):persist_risk(p)

def load_frameworks(p):
    ext=p.part._element.find(qn('p:extLst'));node=next((e for e in ext if e.get('uri')==FRAMEWORK_URI),None) if ext is not None else None
    if node is None:return
    payload=node.find('{'+NS+'}frameworks')
    if payload is None or not payload.text or len(payload.text)>256000:raise ValueError('Invalid native framework metadata')
    data=json.loads(payload.text)
    fields(data,['version','frameworks','links'],'framework metadata')
    if data.get('version')!=1 or not isinstance(data.get('frameworks'),list) or len(data['frameworks'])>16 or not isinstance(data.get('links'),list) or len(data['links'])>2000:raise ValueError('Unsupported framework metadata')
    seen=set()
    for f in data['frameworks']:
        validate_framework(f)
        if f['id'] in seen:raise ValueError('Duplicate framework ID')
        seen.add(f['id'])
        if f['id']=='risk':
            for v in f['values']:RISK[int(v['id'])]=(v['label'],color(v['fill']),color(v['color']))
    p._sparks_frameworks={k:data[k] for k in ['frameworks','links']}
    bound=set()
    for l in data['links']:
        if l.get('frameworkId')=='risk':raise ValueError('Risk links use the legacy descriptor adapter')
        validate_link(p,l)
        key=(l['slide'],l['objectId'])
        if key in bound:raise ValueError('An element may have one framework binding')
        bound.add(key)

def validate_link(p,l):
    fields(l,['slide','objectId','frameworkId','valueId','labelMode','prefix'],'framework link');identifier(l.get('frameworkId'));identifier(l.get('valueId'))
    if type(l.get('objectId')) is not int or l.get('labelMode','none') not in ['none','label','rating'] or not isinstance(l.get('prefix',''),str) or len(l.get('prefix',''))>80:raise ValueError('Invalid framework link')
    f=next((f for f in frameworks(p) if f['id']==l['frameworkId']),None)
    if f is None or not any(v['id']==l['valueId'] for v in f['values']):raise ValueError('Unknown framework/value ID')
    s=next((s for s in p.slides if s._element.cSld.get('name')==l.get('slide')),None);shape=next((x for x in s.shapes if x.shape_id==l['objectId']),None) if s is not None else None
    if shape is None or shape.shape_type not in [1,17]:raise ValueError('Choose an existing native text/box')
    if any(companion(s,x) is not None and companion(s,x).shape_id==shape.shape_id for x in s.shapes):raise ValueError('Bind the box, not its text companion')
    if l['frameworkId']!='risk' and l.get('labelMode')=='rating':raise ValueError('Rating label layout belongs to the legacy risk adapter')
    return s,shape

def apply_links(p,links):
    from objects import text_value
    reports=[];changed=[]
    all_defs={f['id']:{v['id']:v for v in f['values']} for f in frameworks(p)}
    for s in p.slides:
        sid=s._element.cSld.get('name');before={x.shape_id:etree.tostring(x._element,method='c14n') for x in s.shapes};touched=set()
        for l in links:
            if l['slide']!=sid:continue
            _,shape=validate_link(p,l);d=all_defs[l['frameworkId']][l['valueId']];target=companion(s,shape) or shape
            shape.fill.solid();shape.fill.fore_color.rgb=RGBColor.from_string(color(d['fill']));style_text(target.text_frame,{'color':color(d['color'])})
            mode=l.get('labelMode','none')
            if mode!='none':
                prefix=l.get('prefix','');value=(prefix+' ' if prefix else '')+(l['valueId']+'\n' if mode=='rating' else '')+d['label'];text_value(target.text_frame,value)
            if l['frameworkId']=='risk':
                from canvas import mark
                if companion(s,shape) is None:raise ValueError('Risk assignments require a linked rating box')
                mark(shape,int(l['valueId']));mark(target,int(l['valueId']))
            touched.update([shape.shape_id,target.shape_id])
        for x in s.shapes:
            if x.shape_id not in touched and etree.tostring(x._element,method='c14n')!=before[x.shape_id]:raise ValueError('Unlinked object preservation failed')
        if touched:changed.append(sid);reports.append({'changed':sorted(touched),'unchangedObjectsPreserved':True})
    return changed,reports

def framework_action(p,a):
    op=a['op'];data=copy_data(framework_data(p));p._sparks_frameworks=data
    if op=='define_framework':
        fields(a,['op','framework'],'framework action');f=copy_data(validate_framework(a.get('framework')))
        old=next((x for x in frameworks(p) if x['id']==f['id']),None)
        if old and any(l['valueId'] not in {v['id'] for v in f['values']} for l in old['links']):raise ValueError('Cannot remove a value with linked elements')
        data['frameworks']=[x for x in data['frameworks'] if x['id']!=f['id']]+[f]
        if len(data['frameworks'])>16:raise ValueError('Presentation supports up to 16 frameworks')
        if f['id']=='risk':
            for v in f['values']:RISK[int(v['id'])]=(v['label'],color(v['fill']),color(v['color']))
        links=next(x['links'] for x in frameworks(p) if x['id']==f['id'])
    elif op=='update_framework':
        fields(a,['op','frameworkId','definitions'],'framework update');f=next((x for x in frameworks(p) if x['id']==a.get('frameworkId')),None)
        if f is None:raise ValueError('Unknown framework ID')
        defs=a.get('definitions')
        if not isinstance(defs,list) or not 1<=len(defs)<=32:raise ValueError('Choose 1–32 framework values')
        ids=set()
        for d in defs:
            fields(d,['id','label','fill','color'],'framework value change')
            if d.get('id') in ids or not any(v['id']==d.get('id') for v in f['values']) or not set(d)&{'label','fill','color'}:raise ValueError('Unknown or duplicate framework value ID')
            ids.add(d['id'])
            for v in f['values']:
                if v['id']==d['id']:v.update(d)
        return framework_action(p,{'op':'define_framework','framework':{'id':f['id'],'name':f['name'],'values':[{k:v for k,v in d.items() if k!='count'} for d in f['values']]}})
    elif op=='bind_framework':
        fields(a,['op','frameworkId','links'],'framework bindings');f=next((x for x in frameworks(p) if x['id']==a.get('frameworkId')),None)
        if f is None:raise ValueError('Unknown framework ID')
        incoming=a.get('links')
        if not isinstance(incoming,list) or not 1<=len(incoming)<=160:raise ValueError('Bind 1–160 explicit native elements')
        links=[];seen=set()
        for row in incoming:
            fields(row,['slide','objectId','valueId','labelMode','prefix'],'framework binding');l={**row,'frameworkId':f['id']};s,shape=validate_link(p,l)
            if f['id']=='risk':
                existing=next((x for x in risk_links(p) if x['slide']==l['slide'] and x['objectId']==l['objectId']),None)
                l['labelMode']='rating';l.setdefault('prefix',existing.get('prefix','') if existing else '');validate_link(p,l)
            key=(l['slide'],l['objectId'])
            if key in seen:raise ValueError('Duplicate object binding')
            seen.add(key)
            if any(x['frameworkId']!=f['id'] and (x['slide'],x['objectId'])==key for x in [y for z in frameworks(p) for y in z['links']]):raise ValueError('Unbind the current framework before assigning another')
            if f['id']!='risk':data['links']=[x for x in data['links'] if (x['slide'],x['objectId'])!=key]+[l]
            links.append(l)
        if len(data['links'])>2000:raise ValueError('Presentation supports up to 2000 framework bindings')
    elif op=='unbind_framework':
        fields(a,['op','slide','objectIds'],'framework unlink');ids=a.get('objectIds')
        if not isinstance(ids,list) or not 1<=len(ids)<=160 or any(type(i) is not int for i in ids):raise ValueError('Choose explicit native object IDs')
        existing=[l for f in frameworks(p) for l in f['links'] if l['slide']==a.get('slide') and l['objectId'] in ids]
        if len(existing)!=len(set(ids)):raise ValueError('Unknown framework binding')
        for l in existing:
            if l['frameworkId']=='risk':
                s,shape=validate_link(p,l)
                for x in [shape,companion(s,shape)]:x._element.nvSpPr.cNvPr.attrib.pop('descr',None)
        data['links']=[l for l in data['links'] if not(l['slide']==a['slide'] and l['objectId'] in ids)];persist_frameworks(p)
        return [a['slide']],[{'changed':ids,'unchangedObjectsPreserved':True}]
    else:raise ValueError('Unknown framework action')
    changed,reports=apply_links(p,links);persist_frameworks(p);return changed,reports

def prune_links(p,slide=None,duplicate=None):
    data=framework_data(p)
    if duplicate:
        data['links'] += [{**l,'slide':duplicate} for l in list(data['links']) if l['slide']==slide]
    elif slide:data['links']=[l for l in data['links'] if l['slide']!=slide]
    valid={(s._element.cSld.get('name'),x.shape_id) for s in p.slides for x in s.shapes}
    data['links']=[l for l in data['links'] if (l['slide'],l['objectId']) in valid]
    if data['frameworks']:p._sparks_frameworks=data;persist_frameworks(p)

def guard_linked_edits(p,s,changes):
    links={l['objectId']:l for f in frameworks(p) for l in f['links'] if l['slide']==s._element.cSld.get('name') and f['id']!='risk'}
    for shape in s.shapes:
        if shape.shape_id in links:
            child=companion(s,shape)
            if child is not None:links[child.shape_id]=links[shape.shape_id]
    for c in changes:
        l=links.get(c.get('id'));values=c.get('set',{})
        if l and (set(values)&{'fill','color'} or ('text' in values and l.get('labelMode','none')!='none')):raise ValueError('Edit the framework definition or explicitly unbind this element before overriding linked styles/labels')
