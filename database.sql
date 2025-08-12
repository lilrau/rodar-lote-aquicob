-- Script para criar as tabelas necessárias
-- Execute este script no banco de dados da API (ex: sistema_api)

-- Tabela para armazenar instâncias do WhatsApp
CREATE TABLE IF NOT EXISTS instancia_whatsapp (
  iwpp_id INT AUTO_INCREMENT PRIMARY KEY,
  inwpp_nome_instancia TEXT NULL,
  inwpp_token TEXT NULL,
  inwpp_api_url TEXT NULL,
  inwpp_disparos_disponiveis INT NULL,
  inwpp_disparos_totais INT NULL,
  inwpp_loj_nome TEXT NULL
);

-- Tabela para logs dos envios
CREATE TABLE IF NOT EXISTS whatsapp_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  lwo_codigo INT NOT NULL,
  lol_codigo INT NOT NULL,
  telefone VARCHAR(20) NOT NULL,
  message_id VARCHAR(255),
  status VARCHAR(50) NOT NULL,
  error_message TEXT,
  instancia_id INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (instancia_id) REFERENCES instancia_whatsapp(iwpp_id)
);

-- Inserir uma instância de exemplo
INSERT INTO instancia_whatsapp (inwpp_nome_instancia, inwpp_token, inwpp_api_url, inwpp_disparos_disponiveis, inwpp_disparos_totais, inwpp_loj_nome) 
VALUES ('Instancia Principal', 'seu_token_aqui', 'https://api.wuz.com.br', 1000, 1000, 'NACIONAL_SENFF');

-- Verificar se as tabelas foram criadas
SHOW TABLES;

-- Verificar estrutura das tabelas
DESCRIBE instancia_whatsapp;
DESCRIBE whatsapp_logs;