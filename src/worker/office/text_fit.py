"""Fast, native text fitting using the actual pinned font metrics; no Office/browser pass."""
import math
from functools import lru_cache
from types import SimpleNamespace
from pathlib import Path
from PIL import ImageFont
from pptx.util import Pt,Inches
from lxml import etree

class LayoutFitError(ValueError):
    def __init__(self,issues):
        self.issues=issues
        super().__init__('Text fitting needs layout repair: '+ '; '.join(i['name']+': '+i['message'] for i in issues[:4]))

class TextFitIssue(ValueError):
    def __init__(self,issue):
        self.issue=issue
        super().__init__(issue['message'])

FONT_ROOT=Path('/usr/local/share/fonts/sparks')
FONTS={'Plus Jakarta Sans':'PlusJakartaSans','JetBrains Mono':'JetBrainsMono'}

@lru_cache(maxsize=128)
def font(family,bold,size):
    if family not in FONTS:raise ValueError('Unsupported fit font; keep native formatting and resize explicitly')
    return ImageFont.truetype(str(FONT_ROOT/(FONTS[family]+('-Bold.ttf' if bold else '-Regular.ttf'))),round(size*16))

def lines(value,f,width):
    # OOXML paragraph breaks remain separate. Wrap long tokens as the browser does.
    result=[];current=''
    for word in value.replace('\t','    ').split():
        candidate=(current+' ' if current else '')+word
        if f.getlength(candidate)/16<=width:current=candidate;continue
        if current:result.append(current);current=''
        if f.getlength(word)/16<=width:current=word;continue
        for char in word:
            if f.getlength(current+char)/16>width and current:result.append(current);current=''
            if f.getlength(char)/16>width:return None
            current+=char
    result.append(current);return result

def profile(tf):
    runs=[r for p in tf.paragraphs for r in p.runs if r.text]
    if not runs:return None
    styles={(r.font.name,r.font.size.pt if r.font.size else None,bool(r.font.bold),bool(r.font.italic)) for r in runs}
    if len(styles)!=1:raise ValueError('Mixed text formatting: use an explicit native edit instead of whole-box fitting')
    family,size,bold,italic=next(iter(styles))
    if size is None or italic:raise ValueError('Inherited/italic font fitting is not supported; resize explicitly')
    return family,size,bold

def required(tf,width,size,style,compact=False):
    family,_,bold=style;f=font(family,bold,size);ascent,descent=f.getmetrics();advance=(ascent+descent)/16;total=0
    paragraphs=list(tf.paragraphs)
    for i,p in enumerate(paragraphs):
        wrapped=[]
        for segment in p.text.split("\v"):
            part=lines(segment,f,width)
            if part is None:return math.inf
            wrapped.extend(part)
        if wrapped is None:return math.inf
        spacing=1 if compact else p.line_spacing if isinstance(p.line_spacing,float) else 1.15
        line_height=advance*spacing
        if p.line_spacing is not None and not isinstance(p.line_spacing,float) and not compact:line_height=max(advance,p.line_spacing.pt)
        total+=len(wrapped)*line_height
        if i:total+=0 if compact else (p.space_before.pt if p.space_before else 0)
        if i<len(paragraphs)-1:total+=0 if compact else (p.space_after.pt if p.space_after else 0)
    return total

def best_size(shape,style,compact=False,min_font_size=9):
    tf=shape.text_frame;width=(shape.width-tf.margin_left-tf.margin_right)/12700;height=(shape.height-tf.margin_top-tf.margin_bottom)/12700
    if width<=0 or height<=0:return None
    maximum=style[1];minimum=min(min_font_size,maximum)
    if required(tf,width,maximum,style,compact)<=height+.2:return maximum
    if required(tf,width,minimum,style,compact)>height+.2:return None
    lo,hi=minimum,maximum
    while hi-lo>.05:
        mid=(lo+hi)/2
        if required(tf,width,mid,style,compact)<=height+.2:lo=mid
        else:hi=mid
    return max(minimum,math.floor(lo*4)/4)

def fit_shape(shape,parent=None,min_font_size=9):
    tf=shape.text_frame;style=profile(tf)
    if style is None:return None
    size=best_size(shape,style,min_font_size=min_font_size);compacted=False;padding=False
    if size is None and parent is not None:
        # Reclaim excessive generated companion padding inside the same panel.
        px=min(.04,parent.width/914400*.06);py=min(.025,parent.height/914400*.06)
        shape.left=parent.left+Inches(px);shape.top=parent.top+Inches(py);shape.width=parent.width-Inches(2*px);shape.height=parent.height-Inches(2*py)
        padding=True;size=best_size(shape,style,min_font_size=min_font_size)
    if size is None:size=best_size(shape,style,True,min_font_size);compacted=size is not None
    if size is None:
        minimum=min(min_font_size,style[1]);width=max(0,(shape.width-tf.margin_left-tf.margin_right)/12700);f=font(style[0],style[2],minimum);required_width=max(width,max((f.getlength(c)/16 for p in tf.paragraphs for c in p.text if not c.isspace()),default=minimum));need=required(tf,required_width,minimum,style,True)/72
        raise TextFitIssue({'code':'TEXT_OVERFLOW','name':shape.name,'objectId':shape.shape_id,'availableWidth':round(width/72,5),'availableHeight':round(max(0,shape.height-tf.margin_top-tf.margin_bottom)/914400,5),'requiredWidth':round(required_width/72,5),'requiredHeight':round(need,5),'requestedFontSize':style[1],'minimumFontSize':minimum,'wrappedLines':sum(len(lines(part,f,required_width) or []) for p in tf.paragraphs for part in p.text.split('\v')),'message':f'cannot fit at {minimum:g}pt; needs about {need:.2f}in text height. Reflow, enlarge, simplify without losing meaning, or split this region.'})
    if size<style[1]-.01:
        for p in tf.paragraphs:
            for r in p.runs:r.font.size=Pt(size)
    if compacted:
        for p in tf.paragraphs:p.line_spacing=1.0;p.space_before=Pt(0);p.space_after=Pt(0)
    return {'id':shape.shape_id,'name':shape.name,'beforePt':style[1],'afterPt':size,'spacingCompacted':compacted,'paddingCompacted':padding}

def fit_slide(slide,object_ids=None,min_font_size=9,slide_index=None,input_path=None):
    if type(min_font_size) not in [int,float] or not 6<=min_font_size<=14:raise ValueError('Text fitting minimum must be 6–14pt')
    from objects import companion
    from canvas import ELEMENT_PATHS
    before={s.shape_id:etree.tostring(s._element,method='c14n') for s in slide.shapes};by_id={s.shape_id:s for s in slide.shapes}
    selected=set(by_id) if object_ids is None else set(object_ids)
    if not selected or not selected<=set(by_id):raise ValueError('Choose current native object IDs for text fitting')
    parents={child.shape_id:s for s in slide.shapes if (child:=companion(slide,s)) is not None};reports=[];failures=[];processed=set()
    for sid in selected:
        shape=by_id[sid];parent=parents.get(sid);target=companion(slide,shape) or shape
        if target.shape_id in processed:continue
        processed.add(target.shape_id);parent=shape if target is not shape else parent
        if target.has_table and not target.rotation:
            table=target.table
            for row_index,row in enumerate(table.rows):
                for column_index,cell in enumerate(row.cells):
                    if cell.is_spanned or not cell.text.strip():continue
                    frame=SimpleNamespace(paragraphs=cell.text_frame.paragraphs,margin_left=cell.margin_left,margin_right=cell.margin_right,margin_top=cell.margin_top,margin_bottom=cell.margin_bottom)
                    box=SimpleNamespace(text_frame=frame,width=sum(table.columns[c].width for c in range(column_index,column_index+cell.span_width)),height=sum(table.rows[r].height for r in range(row_index,row_index+cell.span_height)),shape_id=target.shape_id,name=target.name+f'.cell[{row_index},{column_index}]')
                    try:
                        report=fit_shape(box,min_font_size=min_font_size)
                        if report and (report['beforePt']!=report['afterPt'] or report['spacingCompacted']):reports.append({**report,'cell':{'row':row_index,'column':column_index}})
                    except ValueError as e:
                        issue=dict(e.issue) if isinstance(e,TextFitIssue) else {'code':'UNSUPPORTED_TYPOGRAPHY','name':box.name,'objectId':box.shape_id,'message':str(e)}
                        issue.update({'cell':{'row':row_index,'column':column_index},'slideId':slide._element.cSld.get('name'),'slideIndex':slide_index,'provisionalIds':input_path is not None or slide_index is not None})
                        if input_path and target._element in ELEMENT_PATHS:issue['inputPath']=input_path+'/elements/'+str(ELEMENT_PATHS[target._element])
                        failures.append(issue)
            continue
        if not target.has_text_frame or not target.text.strip() or target.rotation:continue
        try:
            report=fit_shape(target,parent,min_font_size)
            if report and (report['beforePt']!=report['afterPt'] or report['spacingCompacted'] or report['paddingCompacted']):reports.append(report)
        except ValueError as e:
            issue=dict(e.issue) if isinstance(e,TextFitIssue) else {'code':'UNSUPPORTED_TYPOGRAPHY','name':target.name,'objectId':target.shape_id,'message':str(e)}
            issue.update({'slideId':slide._element.cSld.get('name'),'slideIndex':slide_index,'provisionalIds':input_path is not None or slide_index is not None})
            if input_path and target._element in ELEMENT_PATHS:issue['inputPath']=input_path+'/elements/'+str(ELEMENT_PATHS[target._element])
            failures.append(issue)
    if failures:raise LayoutFitError(failures)
    touched=[s.shape_id for s in slide.shapes if etree.tostring(s._element,method='c14n')!=before[s.shape_id]]
    return {'updatedIds':touched,'unchangedObjectsPreserved':True,'textFit':reports,'textFitChecked':True}
