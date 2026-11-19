"""Original bounded native composition adapter; OOXML bytes remain authoritative."""
import math,re
from pptx import Presentation
from pptx.util import Inches,Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN,MSO_ANCHOR
from template_deck import text,panel,INK,MUTED,DARK,SURFACE,WHITE
from pptx_create import build_slide

ELEMENT_PATHS={}
COLORS={'ink':INK,'muted':MUTED,'green':DARK,'surface':SURFACE,'white':WHITE,'mint':'E5F9ED','accent':'009DFF','border':'DEE2E5'}
# Sequential severity palette, not a brand/category palette. Number and word always accompany colour.
RISK={1:('Very low','E3F3E8','155A35'),2:('Low','EAF2CD','486222'),3:('Medium','FFF0BD','735200'),4:('High','FFE0C7','873B0B'),5:('Very high','F7CCCC','842424')}
ROLES={'body':14,'caption':10,'heading':18,'metric':24,'kicker':10}

def fields(obj,allowed,kind):
    if not isinstance(obj,dict) or set(obj)-set(allowed):raise ValueError('Unsupported '+kind+' fields')

def string(v,limit=2000):
    if not isinstance(v,str) or len(v)>limit:raise ValueError('Invalid native text')
    return v

def number(v,lo,hi):
    if type(v) not in (int,float) or not math.isfinite(v) or not lo<=v<=hi:raise ValueError('Native geometry/value outside supported bounds')
    return v

def color(v):
    if v in COLORS:return COLORS[v]
    if isinstance(v,str) and re.fullmatch('[A-Fa-f0-9]{6}',v):return v.upper()
    raise ValueError('Use a documented colour token or six-digit RGB')

def geometry(e):
    x,y,w,h=[number(e.get(k),0 if k in ['x','y'] else .08,13.333 if k in ['x','w'] else 7.5) for k in ['x','y','w','h']]
    if x<.35 or y<1.35 or x+w>13 or y+h>6.7:raise ValueError('Keep content within x=.35–13 and y=1.35–6.7 inches; title/footer space is reserved')
    return x,y,w,h

def mark(shape,rating):
    shape._element.nvSpPr.cNvPr.set('descr','sparks-risk:'+str(rating))

def paint(slide,spec,index,footer):
    fields(spec,['title','kicker','notes','elements'],'canvas slide')
    title=string(spec.get('title'),130);kicker=string(spec.get('kicker',''),80);notes=string(spec.get('notes',''),16000)
    elements=spec.get('elements')
    if not isinstance(elements,list) or not 1<=len(elements)<=160:raise ValueError('Canvas slides require 1–160 elements')
    # Remove only the deliberately replaced slide's shapes, keeping its stable native slide ID.
    for shape in list(slide.shapes):shape._element.getparent().remove(shape._element)
    slide.background.fill.solid();slide.background.fill.fore_color.rgb=RGBColor.from_string(WHITE)
    text(slide,'canvas.kicker',kicker,.55,.35,12.2,.24,size=10,color=DARK,mono=True)
    text(slide,'canvas.title',title,.55,.75,12.2,.53,size=27,bold=True)
    text(slide,'canvas.footer',string(footer,110),.55,7,11.7,.22,size=8,color=MUTED,mono=True)
    text(slide,'canvas.page',str(index+1),12.3,7,.45,.22,size=8,color=MUTED,mono=True,align=PP_ALIGN.RIGHT)
    draw_elements(slide,elements)
    if notes:slide.notes_slide.notes_text_frame.text=notes
    elif slide.has_notes_slide:slide.notes_slide.notes_text_frame.text=''


def draw_elements(slide,elements):
    if not isinstance(elements,list) or not 1<=len(elements)<=160:raise ValueError('Supply 1–160 native elements')
    names={x.name for x in slide.shapes}
    for i,e in enumerate(elements):
        prior={x._element for x in slide.shapes}
        fields(e,['type','name','x','y','w','h','text','role','fontSize','bold','color','fill','align','rating','rows','columnWidths'],'canvas element')
        kind=e.get('type');name=string(e.get('name','element-'+str(i)),80)
        base=name or 'element-'+str(i);name=base;suffix=2
        while name in names or name+'.text' in names:
            tail='-'+str(suffix);name=base[:80-len(tail)]+tail;suffix+=1
        names.add(name);names.add(name+'.text');x,y,w,h=geometry(e)
        size=number(e.get('fontSize',ROLES.get(e.get('role','body'),14)),6,36)
        alignment={'left':PP_ALIGN.LEFT,'center':PP_ALIGN.CENTER,'right':PP_ALIGN.RIGHT}.get(e.get('align','left'))
        if alignment is None:raise ValueError('Unknown alignment')
        if kind in ['text','box']:
            value=string(e.get('text',''))
            rating=e.get('rating');fill=e.get('fill','surface');ink=e.get('color','ink')
            if rating is not None:
                if kind!='box' or type(rating) is not int or rating not in RISK:raise ValueError('Rating boxes require an integer 1–5')
                label,fill,ink=RISK[rating];value=(value+' ' if value else '')+str(rating)+'\n'+label
            else:fill,ink=color(fill),color(ink)
            if kind=='box':
                shape=panel(slide,name,x,y,w,h,fill)
                if rating is not None:mark(shape,rating)
                pad=min(.07,h*.14,w*.1)
            else:pad=0
            box=text(slide,name+'.text',value,x+pad,y+pad,w-2*pad,h-2*pad,size=size,bold=e.get('bold',False),color=ink,mono=e.get('role')=='kicker',align=alignment)
            if kind=='box':
                box.text_frame.vertical_anchor=MSO_ANCHOR.MIDDLE
                if rating is not None:mark(box,rating)
            # Dense exhibits must not inherit sparse-slide paragraph spacing.
            for paragraph in box.text_frame.paragraphs:paragraph.space_after=Pt(0);paragraph.line_spacing=1.08
        elif kind=='table':
            rows=e.get('rows')
            if not isinstance(rows,list) or not 1<=len(rows)<=20 or not isinstance(rows[0],list) or not 1<=len(rows[0])<=12 or any(not isinstance(r,list) or len(r)!=len(rows[0]) for r in rows):raise ValueError('Native tables require 1–20 rectangular rows and 1–12 columns')
            shape=slide.shapes.add_table(len(rows),len(rows[0]),Inches(x),Inches(y),Inches(w),Inches(h));shape.name=name;table=shape.table;table.first_row=False
            widths=e.get('columnWidths')
            if widths is not None:
                if not isinstance(widths,list) or len(widths)!=len(rows[0]) or any(type(v) not in [int,float] or v<=0 or not math.isfinite(v) for v in widths) or abs(sum(widths)-w)>.02:raise ValueError('Column widths must total the table width')
                for col,width in zip(table.columns,widths):col.width=Inches(width)
            for r,row in enumerate(rows):
                for c,cell in enumerate(row):
                    fields(cell,['text','fill','color','bold'],'table cell');target=table.cell(r,c);target.text=string(cell.get('text',''));target.fill.solid();target.fill.fore_color.rgb=RGBColor.from_string(color(cell.get('fill','surface' if r==0 else 'white')))
                    target.margin_left=target.margin_right=Inches(.07);target.margin_top=target.margin_bottom=Inches(.04)
                    for paragraph in target.text_frame.paragraphs:
                        paragraph.space_after=Pt(0)
                        for run in paragraph.runs:run.font.name='Plus Jakarta Sans';run.font.size=Pt(size);run.font.bold=cell.get('bold',r==0);run.font.color.rgb=RGBColor.from_string(color(cell.get('color','ink')))
        else:raise ValueError('Canvas supports native text, box and table elements')
        for native in slide.shapes:
            if native._element not in prior:ELEMENT_PATHS[native._element]=i

def create(plan):
    fields(plan,['mode','footer','slides'],'canvas plan');footer=string(plan.get('footer',''),110)
    slides=plan.get('slides')
    if not isinstance(slides,list) or not 1<=len(slides)<=30:raise ValueError('Canvas supports 1–30 slides')
    p=Presentation();p.slide_width=Inches(13.333);p.slide_height=Inches(7.5)
    for i,spec in enumerate(slides):paint(build_slide(p,{'layout':'blank'}),spec,i,footer)
    return p
