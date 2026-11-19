"""Scoped native object edits; no slide reconstruction or creation-plan replay."""
import copy,re
from lxml import etree
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches,Pt
from canvas import color,number,string,fields,draw_elements,RISK,mark


def rgb(value):
    try:return str(value.rgb) if value.type is not None and value.rgb else None
    except (AttributeError,TypeError):return None


def companion(slide,shape):
    if shape.shape_type!=1:return None
    matches=[s for s in slide.shapes if s.name==shape.name+'.text' and s.has_text_frame]
    return matches[0] if len(matches)==1 else None


def risk(shape):
    try:
        value=shape._element.nvSpPr.cNvPr.get('descr','')
        return int(value.split(':')[1]) if re.fullmatch(r'sparks-risk:[1-5]',value) else None
    except AttributeError:return None


def text_info(tf):
    paragraphs=list(tf.paragraphs);runs=[r for p in paragraphs for r in p.runs]
    mixed=len({etree.tostring(r._r.rPr,method='c14n') if r._r.rPr is not None else b'' for r in runs})>1 or len({etree.tostring(p._p.pPr,method='c14n') if p._p.pPr is not None else b'' for p in paragraphs})>1
    run=runs[0] if runs else None;style={}
    if run:style={k:v for k,v in {'fontSize':run.font.size.pt if run.font.size else None,'bold':run.font.bold,'italic':run.font.italic,'color':rgb(run.font.color),'fontFamily':run.font.name}.items() if v is not None}
    aligns={p.alignment for p in paragraphs}
    if len(aligns)==1:
        align={PP_ALIGN.LEFT:'left',PP_ALIGN.CENTER:'center',PP_ALIGN.RIGHT:'right'}.get(next(iter(aligns)))
        if align:style['align']=align
    return {'text':tf.text[:5000],'mixedText':mixed,'style':style}


def inventory(slide):
    result=[]
    for shape in slide.shapes:
        kind='table' if shape.has_table else 'chart' if shape.has_chart else 'box' if shape.shape_type==1 else 'text' if shape.has_text_frame else 'other'
        item={'rotation':round(shape.rotation,5),'id':shape.shape_id,'name':shape.name,'kind':kind,**{k:round(getattr(shape,attr)/914400,5) for k,attr in [('x','left'),('y','top'),('w','width'),('h','height')]}}
        if shape.has_text_frame:item.update(text_info(shape.text_frame))
        try:
            fill=rgb(shape.fill.fore_color)
            if fill:item['fill']=fill
        except (AttributeError,TypeError):pass
        if shape.has_table:
            item['rows']=len(shape.table.rows);item['columns']=len(shape.table.columns)
            item['cells']=[{'row':r,'column':c,**text_info(cell.text_frame),'merged':bool(cell.is_merge_origin or cell.is_spanned)} for r,row in enumerate(shape.table.rows) for c,cell in enumerate(row.cells)]
        linked=companion(slide,shape)
        if linked:item['linkedTextId']=linked.shape_id
        rating=risk(shape)
        if rating:item['rating']=rating
        result.append(item)
    return result


def text_value(tf,value):
    """Whole-object text replacement only for a uniform native text style."""
    string(value,5000);paragraphs=list(tf.paragraphs)
    runs=[r for p in paragraphs for r in p.runs]
    styles={etree.tostring(r._r.rPr,method='c14n') if r._r.rPr is not None else b'' for r in runs}
    pstyles={etree.tostring(p._p.pPr,method='c14n') if p._p.pPr is not None else b'' for p in paragraphs}
    if len(styles)>1 or len(pstyles)>1:raise ValueError('Mixed native text formatting: use an exact replace_text span instead')
    rp=copy.deepcopy(runs[0]._r.rPr) if runs and runs[0]._r.rPr is not None else None
    pp=copy.deepcopy(paragraphs[0]._p.pPr) if paragraphs and paragraphs[0]._p.pPr is not None else None
    tf.clear()
    for i,line in enumerate(value.split('\n')):
        p=tf.paragraphs[0] if i==0 else tf.add_paragraph()
        if p._p.pPr is not None:p._p.remove(p._p.pPr)
        if pp is not None:p._p.insert(0,copy.deepcopy(pp))
        run=p.add_run();run.text=line
        if rp is not None:run._r.insert(0,copy.deepcopy(rp))


def style_text(tf,values):
    for p in tf.paragraphs:
        if 'align' in values:
            if values['align'] not in ['left','center','right']:raise ValueError('Unknown alignment')
            p.alignment={'left':PP_ALIGN.LEFT,'center':PP_ALIGN.CENTER,'right':PP_ALIGN.RIGHT}[values['align']]
        for r in p.runs:
            if 'fontSize' in values:r.font.size=Pt(number(values['fontSize'],6,72))
            for k in ['bold','italic']:
                if k in values:
                    if type(values[k]) is not bool:raise ValueError('Font flags must be boolean')
                    setattr(r.font,k,values[k])
            if 'color' in values:r.font.color.rgb=RGBColor.from_string(color(values['color']))


def patch(slide,action,width,height):
    fields(action,['op','slide','changes','remove','add'],'object edit')
    changes,remove,add=action.get('changes',[]),action.get('remove',[]),action.get('add',[])
    if not all(isinstance(v,list) for v in [changes,remove,add]) or not 1<=len(changes)+len(remove)+len(add)<=160:raise ValueError('Supply 1–160 scoped object changes')
    by_id={s.shape_id:s for s in slide.shapes};before={i:etree.tostring(s._element,method='c14n') for i,s in by_id.items()};touched=set()
    ids=[x.get('id') for x in changes if isinstance(x,dict)]+remove
    if len(ids)!=len(changes)+len(remove) or any(type(i) is not int or i not in by_id for i in ids) or len(ids)!=len(set(ids)):raise ValueError('Object IDs must be unique and present in the current slide')
    # A canvas box and its text are one linked element when addressed by its panel ID.
    pairs={s.shape_id:companion(slide,s) for s in slide.shapes}
    for i in ids:
        child=pairs[i]
        if child is not None and child.shape_id in ids:raise ValueError('Target a linked box or its text, not both in the same action')
    for change in changes:
        fields(change,['id','set','expectedText','cell'],'object change');shape=by_id[change['id']];values=change.get('set');fields(values,['x','y','w','h','text','fontSize','bold','italic','color','fill','align','rating'],'object properties')
        if not values:raise ValueError('Supply the object properties to change')
        linked=pairs[shape.shape_id];text_shape=linked or shape
        tf=text_shape.text_frame if text_shape.has_text_frame else None
        cell=change.get('cell')
        if cell is not None:
            fields(cell,['row','column'],'table cell')
            if not shape.has_table or any(type(cell.get(k)) is not int for k in ['row','column']) or not 0<=cell['row']<len(shape.table.rows) or not 0<=cell['column']<len(shape.table.columns):raise ValueError('Select an existing table cell')
            if set(values)&{'x','y','w','h','rating'}:raise ValueError('Table cell edits support text and formatting only')
            target=shape.table.cell(cell['row'],cell['column']);tf=target.text_frame
        else:target=shape
        if 'expectedText' in change and (tf is None or tf.text!=change['expectedText']):raise ValueError('Object text changed; inspect its current value before retrying')
        parent=next((s for s in slide.shapes if pairs[s.shape_id] is not None and pairs[s.shape_id].shape_id==shape.shape_id),None)
        rating=risk(shape) or risk(text_shape) or (risk(parent) if parent is not None else None)
        is_label_only=rating and linked is None and parent is not None
        if rating and set(values)&{'text','color','fill','rating'} and ('rating' not in values or is_label_only):raise ValueError('Change a semantic rating through its linked box ID and rating property')
        if 'rating' in values:
            score=values['rating']
            if not rating or type(score) is not int or score not in RISK or linked is None:raise ValueError('rating updates require an existing semantic rating box and score 1–5')
            label,bg,fg=RISK[score];prefix=values.get('text',tf.text.split('\n')[0].rsplit(' ',1)[0] if ' ' in tf.text.split('\n')[0] else '')
            string(prefix,80);text_value(tf,(prefix+' ' if prefix else '')+str(score)+'\n'+label)
            target.fill.solid();target.fill.fore_color.rgb=RGBColor.from_string(bg);style_text(tf,{'color':fg});mark(shape,score);mark(linked,score)
            if 'color' in values or 'fill' in values:raise ValueError('Severity colours are selected by the semantic rating')
        elif 'text' in values:
            if tf is None:raise ValueError('This native object has no editable text')
            text_value(tf,values['text'])
        if any(k in values for k in ['fontSize','bold','italic','color','align']):
            if tf is None:raise ValueError('Text formatting requires a text object or table cell')
            style_text(tf,values)
        if 'fill' in values:
            if cell is None and (shape.has_chart or shape.shape_type not in [1,17]):raise ValueError('Fill editing supports native text/boxes and table cells')
            target.fill.solid();target.fill.fore_color.rgb=RGBColor.from_string(color(values['fill']))
        bounds={k:getattr(shape,a)/914400 for k,a in [('x','left'),('y','top'),('w','width'),('h','height')]}
        if set(values)&set(bounds):
            for k in bounds:
                if k in values:bounds[k]=number(values[k],0 if k in ['x','y'] else .08,width if k in ['x','w'] else height)
            if bounds['x']+bounds['w']>width+.001 or bounds['y']+bounds['h']>height+.001:raise ValueError('Object bounds exceed the native slide')
            old={k:getattr(shape,a)/914400 for k,a in [('x','left'),('y','top'),('w','width'),('h','height')]}
            if linked is not None:
                linked.left=Inches(bounds['x']+(linked.left/914400-old['x'])*bounds['w']/old['w']);linked.top=Inches(bounds['y']+(linked.top/914400-old['y'])*bounds['h']/old['h']);linked.width=Inches(linked.width/914400*bounds['w']/old['w']);linked.height=Inches(linked.height/914400*bounds['h']/old['h'])
            for k,a in [('x','left'),('y','top'),('w','width'),('h','height')]:setattr(shape,a,Inches(bounds[k]))
        touched.add(shape.shape_id)
        if linked is not None:touched.add(linked.shape_id)
    for i in remove:
        for shape in [by_id[i],pairs[i]]:
            if shape is not None:touched.add(shape.shape_id);shape._element.getparent().remove(shape._element)
    if add:
        existing={s._element for s in slide.shapes};draw_elements(slide,add)
        added=[s for s in slide.shapes if s._element not in existing]
        for n,shape in enumerate(added,max(before,default=0)+1):shape._element.xpath('.//p:cNvPr')[0].set('id',str(n))
    if add:
        from text_fit import fit_slide
        fit_slide(slide,[s.shape_id for s in added],min_font_size=6)
    if len(slide.shapes)>400:raise ValueError('Native object count exceeds 400 per slide')
    for shape in slide.shapes:
        if shape.left<0 or shape.top<0 or shape.left+shape.width>Inches(width+.001) or shape.top+shape.height>Inches(height+.001):
            if shape.shape_id not in before or shape.shape_id in touched:raise ValueError('Edited object bounds exceed the native slide')
        if shape.shape_id in before and shape.shape_id not in touched and etree.tostring(shape._element,method='c14n')!=before[shape.shape_id]:raise ValueError('An untouched native object changed')
    return {'unchangedObjectsPreserved':True,'updatedIds':sorted(touched),'addedIds':[s.shape_id for s in slide.shapes if s.shape_id not in before]}
