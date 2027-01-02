-- Permite ocultar o curso de um cargo sem apagar o histórico de vendas
ALTER TABLE roles ADD COLUMN published boolean NOT NULL DEFAULT true;
