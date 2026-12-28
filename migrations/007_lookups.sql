-- listas usadas nos campos de seleção do painel
CREATE TABLE lookup_values (
  kind text NOT NULL CHECK (kind IN ('board', 'role', 'discipline')),
  value text NOT NULL,
  PRIMARY KEY (kind, value)
);
INSERT INTO lookup_values (kind, value) SELECT 'board', unnest(ARRAY['CEBRASPE','FGV','FCC','Vunesp','IDECAN','IBFC','Instituto AOCP','Consulpam','UECE-CEV','FUNDATEC']);
INSERT INTO lookup_values (kind, value) SELECT 'role', unnest(ARRAY['Agente administrativo','Agente comunitário de saúde','Agente de combate às endemias','Assistente social','Auxiliar de serviços gerais','Enfermeiro','Técnico de enfermagem','Professor de educação infantil','Professor de ensino fundamental','Motorista','Vigia','Guarda municipal']);
INSERT INTO lookup_values (kind, value) SELECT 'discipline', unnest(ARRAY['Língua Portuguesa','Matemática','Raciocínio Lógico','Informática','Conhecimentos Gerais','Legislação Municipal','Conhecimentos Específicos']);
INSERT INTO lookup_values (kind, value)
  SELECT 'board', board FROM exams WHERE board IS NOT NULL UNION SELECT 'role', title FROM roles UNION SELECT 'discipline', discipline FROM topics
  ON CONFLICT DO NOTHING;
