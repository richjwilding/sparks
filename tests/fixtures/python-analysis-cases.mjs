// Invented, hand-checkable inputs shared by repository and live acceptance checks.
export const comparisonCase={name:'regional_performance',title:'Multi-company performance review',intent:'Aggregate sales revenue and costs by company, year and currency, using sales as the set of reporting rows. Convert revenue and profit (revenue minus costs) to GBP by multiplying by the matching year/currency to_gbp rate, including GBP entries. Compute margin_pct as 100*profit_gbp/revenue_gbp, null on zero revenue. Compute growth_pct only from the immediately previous calendar year for the same company when prior GBP revenue is positive; otherwise null. Round numeric amounts and percentages to parameters.rounding decimal places. Preserve missing data: missing FX makes revenue/profit/margin/growth null with status missing_fx; missing cost leaves revenue/growth but profit/margin null and status missing_cost; zero revenue gives status zero_revenue; otherwise status ok. Assume each company/year has one reporting currency. Zero revenue still uses the profit formula (so profit can be negative), and normal growth rules still apply (including -100 percent). Return one row per company/year, with the declared columns.',parameters:{rounding:2},inputs:[
 {name:'sales',columns:[['company','text'],['year','number'],['currency','text'],['revenue','number']],rows:[['Aster',2023,'GBP',120],['Aster',2023,'GBP',80],['Aster',2024,'GBP',100],['Aster',2024,'GBP',200],['Aster',2025,'GBP',300],['Aster',2025,'GBP',100],['Birch',2023,'USD',100],['Birch',2024,'USD',120],['Birch',2025,'USD',150],['Cedar',2025,'GBP',0],['Delta',2025,'EUR',80],['Elder',2025,'GBP',50]]},
 {name:'costs',columns:[['company','text'],['year','number'],['currency','text'],['cost','number']],rows:[['Aster',2023,'GBP',140],['Aster',2024,'GBP',210],['Aster',2025,'GBP',260],['Birch',2023,'USD',70],['Birch',2024,'USD',100],['Birch',2025,'USD',100],['Cedar',2025,'GBP',20],['Delta',2025,'EUR',60]]},
 {name:'fx',columns:[['year','number'],['currency','text'],['to_gbp','number']],rows:[[2023,'GBP',1],[2024,'GBP',1],[2025,'GBP',1],[2023,'USD',.8],[2024,'USD',.75],[2025,'USD',.8],[2024,'EUR',.9]]}
],columns:[{key:'company',type:'text'},{key:'year',type:'number'},...['revenue_gbp','profit_gbp'].map(key=>({key,type:'number',measurement:{unit:'currency',currency:'GBP',scale:1,sourceUnit:'£'}})),...['margin_pct','growth_pct'].map(key=>({key,type:'number',measurement:{unit:'percent',currency:null,scale:1,sourceUnit:'%'}})),{key:'status',type:'text'}],source:`import pandas as pd

def analyse(inputs, parameters):
    keys = ['company', 'year', 'currency']
    sales = pd.DataFrame(inputs['sales'], columns=keys + ['revenue']).groupby(keys, as_index=False)['revenue'].sum()
    costs = pd.DataFrame(inputs['costs'], columns=keys + ['cost']).groupby(keys, as_index=False)['cost'].sum()
    rates = pd.DataFrame(inputs['fx'], columns=['year', 'currency', 'to_gbp'])
    joined = sales.merge(costs, on=keys, how='left', validate='one_to_one')
    joined = joined.merge(rates, on=['year', 'currency'], how='left', validate='many_to_one')
    if joined.duplicated(['company', 'year']).any():
        raise ValueError('A company/year has multiple reporting currencies')
    result, previous = [], {}
    for row in joined.sort_values(['company', 'year']).itertuples():
        revenue = None if pd.isna(row.to_gbp) else float(row.revenue * row.to_gbp)
        profit = None if revenue is None or pd.isna(row.cost) else float((row.revenue-row.cost)*row.to_gbp)
        margin = None if profit is None or revenue == 0 else 100*profit/revenue
        status = 'missing_fx' if revenue is None else 'missing_cost' if profit is None else 'zero_revenue' if revenue == 0 else 'ok'
        prior = previous.get(row.company)
        growth = None
        if revenue is not None and prior and prior[0] == row.year-1 and prior[1] is not None and prior[1] > 0:
            growth = 100*(revenue/prior[1]-1)
        previous[row.company] = (int(row.year), revenue)
        rounded = lambda value: None if value is None else round(value, parameters['rounding'])
        result.append(dict(company=row.company,year=int(row.year),revenue_gbp=rounded(revenue),profit_gbp=rounded(profit),margin_pct=rounded(margin),growth_pct=rounded(growth),status=status))
    return result
`,expected:[
 ['Aster',2023,200,60,30,null,'ok'],['Aster',2024,300,90,30,50,'ok'],['Aster',2025,400,140,35,33.33,'ok'],['Birch',2023,80,24,30,null,'ok'],['Birch',2024,90,15,16.67,12.5,'ok'],['Birch',2025,120,40,33.33,33.33,'ok'],['Cedar',2025,0,-20,null,null,'zero_revenue'],['Delta',2025,null,null,null,null,'missing_fx'],['Elder',2025,50,null,null,null,'missing_cost']
]};

export const contractCase={name:'contract_notices',title:'Contract notice review',intent:'For each base contract, use the end_date from its latest amendment signed on or before parameters.as_of, or the base end_date if none qualifies. Ignore later amendments. Calculate notice_deadline as effective_end minus notice_days calendar days; days_to_notice is deadline minus as_of in days. Preserve contract_id, customer and annual_value. Status is expired if effective_end is before as_of, else notice_overdue if days_to_notice is negative, else due_soon if days_to_notice is at most parameters.due_soon_days, else future. Return declared columns and ISO dates. Dates are calendar days and boundaries are inclusive as specified.',parameters:{as_of:'2026-02-01',due_soon_days:30},inputs:[
 {name:'contracts',columns:[['contract_id','text'],['customer','text'],['end_date','text'],['notice_days','number'],['annual_value','number']],rows:[['C1','Aster','2026-06-30',90,12000],['C2','Birch','2026-03-31',90,24000],['C3','Cedar','2026-01-01',0,6000],['C4','Delta','2027-12-31',90,18000]]},
 {name:'amendments',columns:[['contract_id','text'],['end_date','text'],['signed_at','text']],rows:[['C1','2026-09-30','2025-12-01'],['C1','2026-12-31','2026-01-01'],['C2','2026-09-30','2026-03-01'],['C4','2027-06-30','2025-10-01']]}
],columns:[{key:'contract_id',type:'text'},{key:'customer',type:'text'},{key:'effective_end',type:'date'},{key:'notice_deadline',type:'date'},{key:'days_to_notice',type:'number'},{key:'annual_value',type:'number',measurement:{unit:'currency',currency:'GBP',scale:1,sourceUnit:'£'}},{key:'status',type:'text'}],source:`import pandas as pd

def analyse(inputs, parameters):
    as_of = pd.Timestamp(parameters['as_of']).normalize()
    contracts = pd.DataFrame(inputs['contracts'],columns=['contract_id','customer','end_date','notice_days','annual_value'])
    if contracts.duplicated('contract_id').any():
        raise ValueError('Duplicate base contract identifier')
    amendments = pd.DataFrame(inputs['amendments'],columns=['contract_id','end_date','signed_at'])
    amendments['signed_at'] = pd.to_datetime(amendments['signed_at'])
    amendments = amendments[amendments['signed_at'] <= as_of].sort_values('signed_at').drop_duplicates('contract_id',keep='last')
    joined = contracts.merge(amendments[['contract_id','end_date']],on='contract_id',how='left',suffixes=('_base','_amended'),validate='one_to_one')
    result = []
    for row in joined.sort_values('contract_id').itertuples():
        end = pd.Timestamp(row.end_date_amended if pd.notna(row.end_date_amended) else row.end_date_base)
        deadline = end-pd.Timedelta(days=int(row.notice_days))
        days = int((deadline-as_of).days)
        status = 'expired' if end < as_of else 'notice_overdue' if days < 0 else 'due_soon' if days <= parameters['due_soon_days'] else 'future'
        result.append(dict(contract_id=row.contract_id,customer=row.customer,effective_end=end.date().isoformat(),notice_deadline=deadline.date().isoformat(),days_to_notice=days,annual_value=float(row.annual_value),status=status))
    return result
`,expected:[['C1','Aster','2026-12-31','2026-10-02',243,12000,'future'],['C2','Birch','2026-03-31','2025-12-31',-32,24000,'notice_overdue'],['C3','Cedar','2026-01-01','2026-01-01',-31,6000,'expired'],['C4','Delta','2027-06-30','2027-04-01',424,18000,'future']]};

export const slaCase={name:'sla_by_team',title:'Service SLA review',parameters:{as_of:'2026-01-02T00:00:00Z'},inputs:[
 {name:'tickets',columns:[['ticket_id','text'],['team','text'],['priority','text'],['opened_at','text'],['closed_at','text'],['status','text'],['updated_at','text']],rows:[
 ['t1','Support','high','2026-01-01T00:00:00Z','2026-01-01T03:00:00Z','closed','2026-01-01T03:00:00Z'],['t2','Support','high','2026-01-01T00:00:00Z','2026-01-01T06:00:00Z','closed','2026-01-01T06:00:00Z'],['t3','Support','low','2026-01-01T00:00:00Z','','open','2026-01-01T00:00:00Z'],['t4','Ops','high','2026-01-01T00:00:00Z','','open','2026-01-01T00:00:00Z'],['t5','Ops','low','2026-01-01T00:00:00Z','2026-01-01T10:00:00Z','cancelled','2026-01-01T10:00:00Z'],['t6','Support','high','2026-01-01T00:00:00Z','2026-01-01T08:00:00Z','closed','2026-01-01T08:00:00Z'],['t6','Support','high','2026-01-01T00:00:00Z','2026-01-01T02:00:00Z','closed','2026-01-01T09:00:00Z'],['t7','Support','low','2026-01-03T00:00:00Z','','open','2026-01-01T00:00:00Z'],['t8','Ops','low','2025-12-31T00:00:00Z','2026-01-01T12:00:00Z','closed','2026-01-01T12:00:00Z'],['t9','Support','medium','2026-01-01T00:00:00Z','2026-01-01T05:00:00Z','closed','2026-01-01T05:00:00Z'],['t10','Ops','high','2026-01-01T12:00:00Z','','open','2026-01-01T12:00:00Z'],['t10','Ops','high','2026-01-01T12:00:00Z','2026-01-02T03:00:00Z','closed','2026-01-02T04:00:00Z'],['t11','Ops','low','2025-12-31T00:00:00Z','2026-01-01T18:00:00Z','closed','2026-01-01T18:00:00Z'],['t11','Ops','low','2025-12-31T00:00:00Z','2026-01-01T18:00:00Z','cancelled','2026-01-01T20:00:00Z']]},
 {name:'targets',columns:[['priority','text'],['target_hours','number']],rows:[['high',4],['low',24]]}
],columns:[{key:'team',type:'text'},{key:'priority',type:'text'},...['total','resolved','open','breached','breach_pct','median_resolved_hours'].map(key=>({key,type:'number'})),{key:'status',type:'text'}],source:`import pandas as pd

def analyse(inputs, parameters):
    as_of = pd.Timestamp(parameters['as_of'])
    tickets = pd.DataFrame(inputs['tickets'],columns=['ticket_id','team','priority','opened_at','closed_at','status','updated_at'])
    for column in ['opened_at','closed_at','updated_at']:
        tickets[column] = pd.to_datetime(tickets[column],utc=True,errors='coerce')
    tickets = tickets[tickets['updated_at'] <= as_of].sort_values('updated_at').drop_duplicates('ticket_id',keep='last')
    tickets = tickets[(tickets['opened_at'] <= as_of) & (tickets['status'] != 'cancelled')]
    targets = pd.DataFrame(inputs['targets'],columns=['priority','target_hours'])
    tickets = tickets.merge(targets,on='priority',how='left',validate='many_to_one')
    tickets['done'] = tickets['closed_at'].notna() & (tickets['closed_at'] <= as_of)
    end = tickets['closed_at'].where(tickets['done'],as_of)
    tickets['elapsed'] = (end-tickets['opened_at']).dt.total_seconds()/3600
    result = []
    for (team,priority), group in tickets.groupby(['team','priority'],sort=True):
        known = group['target_hours'].notna().all()
        breached = int((group['elapsed'] > group['target_hours']).sum()) if known else None
        resolved = int(group['done'].sum())
        median = group.loc[group['done'],'elapsed'].median()
        result.append(dict(team=team,priority=priority,total=len(group),resolved=resolved,open=len(group)-resolved,breached=breached,breach_pct=round(100*breached/len(group),2) if known else None,median_resolved_hours=None if pd.isna(median) else float(median),status='ok' if known else 'missing_target'))
    return result
`,expected:[['Ops','high',2,0,2,2,100,null,'ok'],['Ops','low',1,1,0,1,100,36,'ok'],['Support','high',3,3,0,1,33.33,3,'ok'],['Support','low',1,0,1,0,0,null,'ok'],['Support','medium',1,1,0,null,null,5,'missing_target']]};
export const analysisCases=[comparisonCase,contractCase,slaCase];
export const caseCsv=input=>[input.columns.map(([name])=>name),...input.rows].map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\n');

export const slaIntent=`Using the existing saved datasets tickets and targets, create and run a managed Python analysis named sla_by_team. This is data work only; do not build or edit App.tsx. Use python_analysis with explicit managed inputs and save the completed output as a dataset for inspection. Read the input schemas and rows first. As of 2026-01-02T00:00:00Z, keep each ticket's latest update no later than that cutoff. Exclude tickets opened after the cutoff and tickets whose latest eligible status is cancelled. A ticket is resolved only if closed_at exists and is no later than the cutoff; otherwise measure its open age to the cutoff. Match priority to target_hours. Use elapsed UTC clock hours, not business hours. A breach means strictly greater than the target, so equality is not a breach. Group by team and priority. Retain groups with no configured target; in those groups breached and breach_pct must be null and status missing_target. Median hours uses resolved tickets only and is null if none. Return columns exactly team (text), priority (text), total, resolved, open, breached, breach_pct, median_resolved_hours (all number, nullable when specified), and status (text, ok or missing_target). Round breach_pct to two decimals. Keep the as-of date in parameters. Poll the run to completion and inspect the saved results; do not just configure a draft. Do not hardcode observations into the script.`;
