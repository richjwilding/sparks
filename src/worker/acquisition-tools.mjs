// Operation names are also checked by the coordinator before dispatch.
const gathering = new Map(Object.entries({
 web_build_plan:'web-build-plan', read_source:'source', read_skill:'skill', read_sdk_guidance:'sdk-guidance',
 acquire_data:'data-acquisition', query_data:'query', discover_data:'schema',
 inspect_datasets:'datasets', search_sources:'search', import_artefact_file:'import-artefact-file',
 discover_file_downloads:'discover-file-downloads', read_artefact_files:'read-artefact-files',
 collect_candidate_fields:'collect-pdf-fields', find_pdf_candidates:'find-pdf-candidates',
 select_pdf_table:'select-pdf-table', read_pdf_chart_table:'read-pdf-chart-table',
 suggest_file_dataset:'suggest-file-dataset', configure_file_dataset:'configure-file-dataset',
 compose_uploaded_dataset:'compose-uploaded-dataset',plan_file_extraction:'extraction-plan', prepare_report_comparison:'prepare-report-comparison'
}));
const operations = new Set(gathering.values());
export function gatheringOperation(operation){return operations.has(operation)}
export function acquisitionTools(base,phase){
 if(phase==='plan')return base.filter(name=>['read_source','acquire_data','web_build_plan'].includes(name));
 return phase==='acquire'?base.filter(name=>gathering.has(name)):base;
}
