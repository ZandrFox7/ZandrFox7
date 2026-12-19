-- Facturas y boletas reciben su número recién al emitirse, para que la serie no tenga huecos
-- cuando se borran borradores. Las cotizaciones siguen numerándose al crearse.
alter table public.documentos alter column numero drop not null;
alter table public.documentos add constraint documentos_numero_cot check (tipo <> 'COT' or numero is not null);
