-- New document type: Project Documentation (PD-YYYY-NNNN), dated once like the completion agreement.
alter table public.company_documents drop constraint if exists company_documents_doc_type_check;
alter table public.company_documents add constraint company_documents_doc_type_check check (doc_type = any (array['sow', 'moa', 'completion', 'documentation']));
