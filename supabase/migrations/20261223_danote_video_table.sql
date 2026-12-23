-- Board cards: allow the Video and Table cards the canvas already offers.
alter table public.danote_elements drop constraint if exists danote_elements_type_check;
alter table public.danote_elements add constraint danote_elements_type_check check (type in ('note', 'text', 'text-header', 'text-paragraph', 'text-sentence', 'image', 'todo', 'column', 'color-swatch', 'board-link', 'rectangle', 'circle', 'line', 'arrow', 'container', 'audio', 'video', 'table'));
