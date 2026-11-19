"""Test native token filling, style preservation and admission boundaries."""
import copy
import json
from pathlib import Path
import pytest
from pptx import Presentation
from template_deck import build_template,fill,validate,CATALOG

PLAN=json.loads(Path('/work/template-gallery.json').read_text())


def shape(slide,name):
    return next(s for s in slide.shapes if s.name==name)


def test_hermes_fill_preserves_callout_heading_styles_and_native_chart(tmp_path):
    a,b=tmp_path/'template.pptx',tmp_path/'filled.pptx';build_template(a)
    before=a.read_bytes();p=copy.deepcopy(PLAN);p['slides']=[p['slides'][4],p['slides'][1]]
    result=fill(a,p,b);assert result['hermesTokenFill'] and not result['postFillRestyle'];assert a.read_bytes()==before
    src=Presentation(a);dst=Presentation(b);assert len(dst.slides)==2
    for si,di in [(4,0),(1,1)]:
        for s in src.slides[si].shapes:
            t=shape(dst.slides[di],s.name)
            assert (s.left,s.top,s.width,s.height)==(t.left,t.top,t.width,t.height)
            if s.has_text_frame and s.text_frame.paragraphs[0].runs:
                a_pr=s.text_frame.paragraphs[0].runs[0]._r.rPr.xml
                b_pr=t.text_frame.paragraphs[0].runs[0]._r.rPr.xml
                assert a_pr==b_pr,'Token filling must preserve the native run style'
    for s in dst.slides:
        assert all('{{' not in x.text for x in s.shapes if x.has_text_frame)
    chart=next(x.chart for x in dst.slides[1].shapes if x.has_chart)
    assert [str(c.label) for c in chart.plots[0].categories]==['Week 1','Week 2','Week 3']
    assert list(chart.series[0].values)==[12,18,24]
    assert str(shape(dst.slides[1],'callout.surface').fill.fore_color.rgb)=='E5F9ED'
    assert shape(dst.slides[1],'callout.surface')._element.xpath('./p:style/a:effectRef')[0].get('idx')=='0'
    assert str(shape(dst.slides[1],'callout.heading-band').fill.fore_color.rgb)=='2A2A32'
    assert shape(dst.slides[1],'chart_callout.title').text_frame.paragraphs[0].runs[0].font.name=='Plus Jakarta Sans'


@pytest.mark.parametrize('defect',['unknown','long','missing','duplicate','numbers','geometry','token'])
def test_template_plan_rejects_unsupported_or_incomplete_input(defect):
    p=copy.deepcopy(PLAN)
    if defect=='unknown':p['slides'][0]['layout']='unknown'
    elif defect=='long':p['slides'][0]['values']['title']='x'*200
    elif defect=='missing':del p['slides'][0]['values']['title']
    elif defect=='duplicate':p['slides']=[p['slides'][0],p['slides'][0]]
    elif defect=='numbers':p['slides'][1]['chart']['series']['Completed tasks']=[12,18]
    elif defect=='geometry':p['slides'][0]['left']=1
    else:p['slides'][0]['values']['title']='{{fake}}'
    with pytest.raises(ValueError):validate(p)


def test_font_resolution_and_negative_chart_semantics(tmp_path):
    from PIL import ImageFont
    for family,file in [('Plus Jakarta Sans','PlusJakartaSans'),('JetBrains Mono','JetBrainsMono')]:
        font=ImageFont.truetype('/usr/local/share/fonts/sparks/'+file+'-Regular.ttf',16)
        assert font.getname()[0]==family
        assert font.getlength('Budget')>0
    a,b=tmp_path/'a.pptx',tmp_path/'b.pptx';build_template(a);p=copy.deepcopy(PLAN);p['slides']=[p['slides'][1]]
    p['slides'][0]['chart']['series']['Completed tasks']=[-12,18,24];fill(a,p,b)
    chart=next(s.chart for s in Presentation(b).slides[0].shapes if s.has_chart)
    assert chart.value_axis.minimum_scale<0
    assert str(chart.series[0].points[0].format.fill.fore_color.rgb)=='B91C1C'


def test_reference_derived_compositions_keep_native_styles_and_fill_all_slots(tmp_path):
    a,b=tmp_path/'library.pptx',tmp_path/'new-compositions.pptx';build_template(a)
    plan=copy.deepcopy(PLAN);plan['slides']=[x for x in plan['slides'] if x['layout'] in ['options','module_detail','divider']]
    assert len(plan['slides'])==3
    fill(a,plan,b);p=Presentation(b)
    assert all('{{' not in s.text for slide in p.slides for s in slide.shapes if s.has_text_frame)
    assert all(s.shape_type!=13 for slide in p.slides for s in slide.shapes)
    assert str(shape(p.slides[0],'option.1.accent').fill.fore_color.rgb)=='7649C2'
    assert str(shape(p.slides[1],'handoff.surface').fill.fore_color.rgb)=='008EFF'
    assert str(p.slides[2].background.fill.fore_color.rgb)=='006C34'
    assert shape(p.slides[2],'divider.title').text_frame.paragraphs[0].runs[0].font.size.pt==44
    assert str(shape(p.slides[2],'divider.title').text_frame.paragraphs[0].runs[0].font.color.rgb)=='FFFFFF'
