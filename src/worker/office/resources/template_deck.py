"""Original Co-Created native template fixture + unchanged Hermes fill/edit tools.

New-file D0 experiment only. Never run a global style pass after template fill.
The reusable artifact is the generated PPTX; existing edited native files remain
native and must be edited in place, not rebuilt from this demonstration plan.
"""
import argparse
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_DATA_LABEL_POSITION, XL_TICK_MARK
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt

ROOT = Path(__file__).parent
CATALOG = json.loads((ROOT/'presentation-templates.json').read_text())
HELPERS = Path('/opt/hermes-office/scripts')
FONT, MONO = 'Plus Jakarta Sans', 'JetBrains Mono'
INK, MUTED, GREEN, DARK, PALE, SURFACE, WHITE = '2A2A32','6E6E7A','00D967','006C34','E5F9ED','F4F5F8','FFFFFF'


def text(slide, name, value, x,y,w,h, size=16, bold=False, color=INK, mono=False, align=PP_ALIGN.LEFT):
    s=slide.shapes.add_textbox(Inches(x),Inches(y),Inches(w),Inches(h));s.name=name
    tf=s.text_frame;tf.clear();tf.word_wrap=True;tf.auto_size=MSO_AUTO_SIZE.NONE
    tf.margin_left=tf.margin_right=tf.margin_top=tf.margin_bottom=0;tf.vertical_anchor=MSO_ANCHOR.TOP
    for i,line in enumerate(value.split('\n')):
        p=tf.paragraphs[0] if i==0 else tf.add_paragraph();p.alignment=align;p.line_spacing=1.15;p.space_after=Pt(8)
        r=p.add_run();r.text=line;r.font.name=MONO if mono else FONT;r.font.size=Pt(size);r.font.bold=bold;r.font.color.rgb=RGBColor.from_string(color)
    return s


def panel(slide,name,x,y,w,h,color):
    s=slide.shapes.add_shape(MSO_SHAPE.RECTANGLE,Inches(x),Inches(y),Inches(w),Inches(h));s.name=name
    s.fill.solid();s.fill.fore_color.rgb=RGBColor.from_string(color);s.line.fill.background()
    # Suppress the stock Office theme's effect reference (otherwise rectangles inherit shadows).
    for effect in s._element.xpath('./p:style/a:effectRef'):
        effect.set('idx','0')
    return s


def slot(slide, layout, key, *geometry, **style):
    return text(slide,layout+'.'+key,'{{'+layout+'.'+key+'}}',*geometry,**style)


def build_template(output):
    p=Presentation();p.slide_width=Inches(13.333);p.slide_height=Inches(7.5)
    for name in CATALOG['layouts']:
        s=p.slides.add_slide(p.slide_layouts[6]);s.background.fill.solid();s.background.fill.fore_color.rgb=RGBColor.from_string(WHITE)
        s._element.cSld.set('name',name)
        text(s,'footer','{{footer}}',.7,7,11.2,.25,size=8,mono=True,color=MUTED)
        text(s,name+'.page','{{'+name+'.page}}',12.1,7,.53,.25,size=8,mono=True,color=MUTED,align=PP_ALIGN.RIGHT)
        slot(s,name,'kicker',.7,.55,11.9,.3,size=11,mono=True,color=DARK)
        if name=='cover':
            slot(s,name,'title',.7,1.65,11.4,1.65,size=44,bold=True)
            slot(s,name,'subtitle',.7,3.65,8.9,1.45,size=20,color=MUTED)
            text(s,'brand','CO-CREATED',.7,6.1,5,.4,size=16,bold=True)
            continue
        slot(s,name,'title',.7,.98,11.9,.95,size=30,bold=True)
        if name=='options':
            for i,(x,accent) in enumerate(zip([.7,4.8,8.9],['7649C2','1E9BFE','60C4FF']),1):
                panel(s,f'option.{i}.surface',x,2.35,3.73,3.95,SURFACE)
                panel(s,f'option.{i}.accent',x,2.35,3.73,.07,accent)
                slot(s,name,f'heading_{i}',x+.25,2.8,3.23,.6,size=16,bold=True)
                slot(s,name,f'tagline_{i}',x+.25,3.42,3.23,.45,size=13,bold=True,color=accent)
                slot(s,name,f'description_{i}',x+.25,3.95,3.23,.8,size=12,color=MUTED)
                for j,y in enumerate([5.0,5.38,5.76],1):
                    slot(s,name,f'label_{i}_{j}',x+.25,y,1.7,.32,size=10,color=MUTED)
                    slot(s,name,f'value_{i}_{j}',x+1.95,y,1.53,.32,size=11,bold=True,align=PP_ALIGN.RIGHT)
        elif name=='module_detail':
            slot(s,name,'description',.7,1.9,11.9,.6,size=14,color=MUTED)
            for i,x in enumerate([.7,4.8,8.9],1):
                panel(s,f'briefing.{i}.surface',x,2.75,3.73,2.9,SURFACE)
                slot(s,name,f'heading_{i}',x+.23,3.0,3.27,.45,size=16,bold=True)
                slot(s,name,f'body_{i}',x+.23,3.55,3.27,1.9,size=13)
            panel(s,'handoff.surface',.7,5.95,11.93,.85,'008EFF')
            slot(s,name,'handoff_heading',.95,6.08,11.43,.3,size=13,bold=True,color=WHITE)
            slot(s,name,'handoff_body',.95,6.43,11.43,.3,size=11,color=WHITE)
        elif name=='divider':
            s.background.fill.fore_color.rgb=RGBColor.from_string(DARK)
            for existing in s.shapes:
                if existing.has_text_frame:
                    for paragraph in existing.text_frame.paragraphs:
                        for run in paragraph.runs:run.font.color.rgb=RGBColor.from_string(WHITE)
                if existing.name==name+'.title':
                    existing.top,existing.height=Inches(2.4),Inches(1.8)
                    for paragraph in existing.text_frame.paragraphs:
                        for run in paragraph.runs:run.font.size=Pt(44)
            slot(s,name,'subtitle',.7,5.5,10.5,.9,size=18,color=WHITE)
        elif name=='chart_callout':
            slot(s,name,'chart_label',.7,2.1,7.2,.45,size=15,bold=True)
            data=CategoryChartData();data.categories=['A','B','C'];data.add_series('Series',[0,0,0])
            frame=s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED,Inches(.7),Inches(2.75),Inches(7.35),Inches(3.75),data)
            frame.name='native-evidence-chart';ch=frame.chart;ch.has_title=False;ch.has_legend=False
            ch.font.name=FONT;ch.font.size=Pt(11);ch.font.color.rgb=RGBColor.from_string(MUTED)
            ch.value_axis.minimum_scale=0;ch.value_axis.major_tick_mark=XL_TICK_MARK.NONE;ch.category_axis.major_tick_mark=XL_TICK_MARK.NONE
            for axis in [ch.category_axis,ch.value_axis]:
                axis.tick_labels.font.name=FONT;axis.tick_labels.font.size=Pt(11);axis.tick_labels.font.color.rgb=RGBColor.from_string(MUTED)
                axis.format.line.color.rgb=RGBColor.from_string('DDE1E5')
            ch.value_axis.has_major_gridlines=True;ch.value_axis.major_gridlines.format.line.color.rgb=RGBColor.from_string('E6E9EC')
            plot=ch.plots[0];plot.gap_width=110;plot.has_data_labels=True
            plot.data_labels.position=XL_DATA_LABEL_POSITION.OUTSIDE_END;plot.data_labels.font.name=FONT;plot.data_labels.font.size=Pt(13);plot.data_labels.font.bold=True
            series=ch.series[0];series.format.fill.solid();series.format.fill.fore_color.rgb=RGBColor.from_string(GREEN);series.format.line.fill.background()
            panel(s,'callout.surface',8.65,2.1,3.98,4.4,PALE)
            panel(s,'callout.heading-band',8.65,2.1,3.98,.65,INK)
            slot(s,name,'callout_label',8.9,2.3,3.48,.3,size=10,mono=True,color=WHITE)
            slot(s,name,'metric',8.95,3.05,3.2,.85,size=42,bold=True,color=DARK)
            slot(s,name,'interpretation',8.95,4.15,3.1,1.9,size=15)
        elif name=='comparison':
            for side,x in [('left',.7),('right',6.88)]:
                panel(s,side+'.surface',x,2.35,5.75,3.95,SURFACE)
                panel(s,side+'.band',x,2.35,5.75,.78,INK)
                slot(s,name,side+'_heading',x+.25,2.56,5.25,.4,size=16,bold=True,color=WHITE)
                slot(s,name,side+'_body',x+.3,3.5,5.1,2.4,size=17)
        elif name=='actions':
            for i,x in enumerate([.7,4.8,8.9],1):
                panel(s,f'action.{i}.surface',x,2.35,3.73,4.0,SURFACE)
                text(s,f'action.{i}.number',f'{i:02}',x+.25,2.62,1,.55,size=24,bold=True,mono=True,color=DARK)
                slot(s,name,f'heading_{i}',x+.25,3.4,3.2,.75,size=17,bold=True)
                slot(s,name,f'body_{i}',x+.25,4.35,3.15,1.65,size=15,color=MUTED)
        else:
            panel(s,'finding.surface',.7,2.35,11.93,2.65,PALE)
            panel(s,'finding.band',.7,2.35,11.93,.65,INK)
            slot(s,name,'label',.95,2.55,11.3,.3,size=11,mono=True,color=WHITE)
            slot(s,name,'finding',1.05,3.4,11.1,1.2,size=26,bold=True)
            slot(s,name,'context',.7,5.45,11.7,1.0,size=17,color=MUTED)
    p.save(output)


def validate(plan):
    if not isinstance(plan,dict) or set(plan)-{'slides','footer'}:
        raise ValueError('Expected slides and footer only')
    if not isinstance(plan.get('footer'),str) or not 1<=len(plan['footer'])<=110:
        raise ValueError('Footer requires 1–110 characters')
    slides=plan.get('slides');seen=set()
    if not isinstance(slides,list) or not 1<=len(slides)<=len(CATALOG['layouts']):raise ValueError('Choose at most one of each available composition')
    for slide in slides:
        name=slide.get('layout');layout=CATALOG['layouts'].get(name)
        if layout is None:raise ValueError('Unknown template composition')
        if name in seen:raise ValueError('D0 template path supports each composition at most once')
        seen.add(name)
        if set(slide)-{'layout','values','chart'}:raise ValueError('No arbitrary geometry or formatting in template plans')
        values=slide.get('values',{})
        if set(values)!=set(layout['slots']):raise ValueError('Template slots must match '+name)
        for key,limit in layout['slots'].items():
            v=values[key]
            if not isinstance(v,str) or not v.strip() or len(v)>limit or '{{' in v or '}}' in v:
                raise ValueError('Invalid or overlong slot: '+name+'.'+key)
        if name=='chart_callout':
            chart=slide.get('chart',{});cats=chart.get('categories');series=chart.get('series')
            if not isinstance(cats,list) or not 1<=len(cats)<=6 or any(not isinstance(x,str) or not 1<=len(x)<=24 for x in cats):raise ValueError('Chart requires 1–6 short category labels')
            if not isinstance(series,dict) or len(series)!=1 or any(not isinstance(k,str) or not 1<=len(k)<=48 for k in series):raise ValueError('Template supports one named chart series')
            for values in series.values():
                if not isinstance(values,list) or len(values)!=len(cats) or any(type(v) not in [int,float] or not math.isfinite(v) for v in values):raise ValueError('Chart values must match categories and be finite')
        elif 'chart' in slide:raise ValueError('Chart only supported in chart_callout composition')
    return plan


def fill(template,plan,output):
    validate(plan)
    if Path(template).resolve()==Path(output).resolve():raise ValueError('Do not overwrite the template')
    values={'footer':plan['footer']}
    for i,slide in enumerate(plan['slides'],1):
        name=slide['layout'];values.update({name+'.'+k:v for k,v in slide['values'].items()});values[name+'.page']=str(i)
    # Reuse the pinned upstream implementations, including token formatting preservation.
    sys.path.insert(0,str(HELPERS))
    from pptx_edit import remove_slide,move_slide,update_chart
    with tempfile.TemporaryDirectory() as d:
        d=Path(d);vp=d/'values.json';vp.write_text(json.dumps(values));filled=d/'filled.pptx'
        subprocess.run([sys.executable,str(HELPERS/'pptx_from_template.py'),str(template),str(filled),'--values',str(vp)],check=True,capture_output=True,text=True)
        p=Presentation(filled);names=list(CATALOG['layouts']);chosen=[s['layout'] for s in plan['slides']]
        for i in reversed(range(len(names))):
            if names[i] not in chosen:remove_slide(p,i);names.pop(i)
        for i,name in enumerate(chosen):
            source=names.index(name);move_slide(p,source,i);names.insert(i,names.pop(source))
        for i,slide in enumerate(plan['slides']):
            if 'chart' not in slide:continue
            cp=d/'chart.json';cp.write_text(json.dumps({'slide':i,**slide['chart']}));update_chart(p,cp)
            chart=next(s.chart for s in p.slides[i].shapes if s.has_chart)
            raw=next(iter(slide['chart']['series'].values()))
            if min(raw)<0:
                chart.value_axis.minimum_scale=min(raw)*1.2
                for idx,v in enumerate(raw):
                    if v<0:
                        pt=chart.series[0].points[idx];pt.format.fill.solid();pt.format.fill.fore_color.rgb=RGBColor.from_string('B91C1C')
        for slide in p.slides:
            for shape in slide.shapes:
                if shape.has_text_frame and '{{' in shape.text:raise ValueError('Unfilled template slot')
        p.save(output)
    return {'template':CATALOG['version'],'compositions':chosen,'hermesTokenFill':True,'postFillRestyle':False}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('mode',choices=['build','fill']);parser.add_argument('output',type=Path);parser.add_argument('--template',type=Path);parser.add_argument('--plan',type=Path);args=parser.parse_args()
    if args.mode=='build':build_template(args.output)
    else:print(json.dumps(fill(args.template,json.loads(args.plan.read_text()),args.output)))
