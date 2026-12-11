-- v3.81.0 adjuntos reconocidos en la carpeta ligada
alter table public.adjuntos add column if not exists vinculado_drive boolean not null default false;
