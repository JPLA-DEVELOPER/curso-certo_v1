-- Mostra o título de uma aula ainda não publicada na página de vendas
ALTER TABLE topics ADD COLUMN announced boolean NOT NULL DEFAULT false;
