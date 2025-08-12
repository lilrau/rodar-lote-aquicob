import { mysqlTable, int, varchar, timestamp, text } from 'drizzle-orm/mysql-core';

// Tabela de instâncias do WhatsApp (estrutura real)
export const instanciaWhatsapp = mysqlTable('instancia_whatsapp', {
  iwpp_id: int('iwpp_id').primaryKey().autoincrement(),
  inwpp_nome_instancia: text('inwpp_nome_instancia'),
  inwpp_token: text('inwpp_token'),
  inwpp_api_url: text('inwpp_api_url'),
  inwpp_disparos_disponiveis: int('inwpp_disparos_disponiveis'),
  inwpp_disparos_totais: int('inwpp_disparos_totais'),
  inwpp_loj_nome: text('inwpp_loj_nome'),
});

// Tabela de logs de envio
export const whatsappLogs = mysqlTable('whatsapp_logs', {
  id: int('id').primaryKey().autoincrement(),
  lwo_codigo: int('lwo_codigo'),
  lol_codigo: int('lol_codigo').notNull(),
  telefone: varchar('telefone', { length: 20 }).notNull(),
  message_id: varchar('message_id', { length: 100 }),
  status: varchar('status', { length: 20 }).notNull(), // 'success', 'error', 'pending'
  error_message: varchar('error_message', { length: 500 }),
  sent_at: timestamp('sent_at').defaultNow(),
  instancia_id: int('instancia_id'),
});

export const pessoaAcionamento = mysqlTable('pessoa_acionamento', {
  pea_codigo: int('pea_codigo').primaryKey().autoincrement(),
  pea_fone: text('pea_fone'),
  pea_data: timestamp('pea_data'),
  pea_cpf_cnpj: text('pea_cpf_cnpj'),
  pea_situacao: text('pea_situacao'),
  pea_fk_emp_codigo: int('pea_fk_emp_codigo'),
});

export const etapaConversa = mysqlTable('etapa_conversa', {
  eta_codigo: int('eta_codigo').primaryKey().autoincrement(),
  eta_id_fone: text('eta_id_fone'),
  eta_data_cadastro: timestamp('eta_data_cadastro'),
  eta_data_atualizacao: timestamp('eta_data_atualizacao'),
  eta_data_ultima_msg_cliente: timestamp('eta_data_ultima_msg_cliente'),
  eta_etapa: text('eta_etapa'),
  eta_fk_emp_codigo: text('eta_fk_emp_codigo'),
  eta_fk_id_conversation: text('eta_fk_id_conversation'),
  eta_cpf_cnpj: text('eta_cpf_cnpj'),
});

export type InstanciaWhatsapp = typeof instanciaWhatsapp.$inferSelect;
export type NewInstanciaWhatsapp = typeof instanciaWhatsapp.$inferInsert;
export type WhatsappLog = typeof whatsappLogs.$inferSelect;
export type NewWhatsappLog = typeof whatsappLogs.$inferInsert;
export type PessoaAcionamento = typeof pessoaAcionamento.$inferSelect;
export type NewPessoaAcionamento = typeof pessoaAcionamento.$inferInsert;
export type EtapaConversa = typeof etapaConversa.$inferSelect;
export type NewEtapaConversa = typeof etapaConversa.$inferInsert;