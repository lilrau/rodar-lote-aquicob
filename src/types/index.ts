export interface LoteConfig {
  emp_nome_banco: string;
  emp_codigo: string;
  lol_codigo: number;
  loj_codigo: string;
}

export interface Cliente {
  lwo_codigo: number;
  lwo_status: string;
  lwo_fk_lol_codigo: number;
  lwo_telefone: string;
  lwo_fk_pes_codigo: number;
  lwo_fk_loj_codigo: string;
  pes_nome: string;
  pes_cpf_cnpj: string;
  loj_fantasia: string;
}

export interface InstanciaWhatsApp {
  iwpp_id: number;
  inwpp_nome_instancia?: string;
  inwpp_token?: string;
  inwpp_api_url?: string;
  inwpp_disparos_disponiveis?: number;
  inwpp_disparos_totais?: number;
  inwpp_loj_nome?: string;
}

export interface WhatsAppMessage {
  Phone: string;
  Body: string;
}

export interface WhatsAppResponse {
  code: number;
  data: {
    Details: string;
    Id: string;
    Timestamp: string;
  };
  success: boolean;
}

export interface SendResult {
  cliente: Cliente;
  success: boolean;
  messageId?: string;
  error?: string;
  timestamp: Date;
}