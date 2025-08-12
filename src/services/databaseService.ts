import { sql } from 'drizzle-orm';
import { createApiConnection, createLoteConnection } from '../db/connection';
import { instanciaWhatsapp, whatsappLogs, pessoaAcionamento, etapaConversa } from '../db/schema';
import { Cliente, InstanciaWhatsApp, LoteConfig } from '../types';

export class DatabaseService {
  private apiDb: any;

  constructor() {
    this.apiDb = null;
  }

  async init() {
    // Conecta ao banco da API onde ficam as tabelas instancia_whatsapp e whatsapp_logs
    this.apiDb = await createApiConnection();
  }

  async getClientes(loteConfig: LoteConfig): Promise<Cliente[]> {
    console.log('🔍 Iniciando getClientes com config:', loteConfig);
    
    try {
      console.log('📡 Criando conexão com banco de lotes...');
      const loteDb = await createLoteConnection(loteConfig.emp_nome_banco);
      console.log('✅ Conexão criada com sucesso');
      
      console.log('🔍 Executando consulta de clientes para lote:', loteConfig.lol_codigo);
      
      // Usar consulta SQL com JOINs necessários
      const query = sql`
        SELECT 
          lwo.*,
          pes.pes_nome,
          pes.pes_cpf_cnpj,
          loj.loj_fantasia
        FROM lotes_whats_ativo_oficial lwo
        INNER JOIN pessoa pes ON pes.pes_codigo = lwo.lwo_fk_pes_codigo  
        INNER JOIN lojas loj ON loj.loj_codigo = lwo.lwo_fk_loj_codigo 
        WHERE lwo.lwo_status = 'P' AND lwo.lwo_fk_lol_codigo = ${loteConfig.lol_codigo}
        ORDER BY lwo.lwo_codigo ASC
      `;

      console.log('🔍 Executando consulta SQL...');
      const result = await loteDb.execute(query);
      console.log('✅ Consulta executada, processando resultado...');
      
      // Extrair dados do resultado
      let dados: any[] = [];
      
      if (Array.isArray(result)) {
        // Se o resultado é um array, verificar se o primeiro item é também um array
        if (result.length > 0 && Array.isArray(result[0])) {
          dados = result[0]; // O primeiro item contém o array de clientes
        } else {
          dados = result;
        }
      } else if (result && 'rows' in result && Array.isArray((result as any).rows)) {
        dados = (result as any).rows;
      } else {
        console.error('❌ Formato de resultado inesperado:', typeof result);
        return [];
      }
      
      console.log(`📊 Encontrados ${dados.length} clientes para processar`);
      
      // Log detalhado dos primeiros 5 clientes para debug
      if (dados.length > 0) {
        console.log('🔍 Amostra dos clientes encontrados:');
        dados.slice(0, 5).forEach((cliente, index) => {
          console.log(`  Cliente ${index + 1}:`, {
            lwo_codigo: cliente.lwo_codigo,
            lwo_telefone: cliente.lwo_telefone,
            pes_nome: cliente.pes_nome,
            lwo_status: cliente.lwo_status,
            lwo_fk_lol_codigo: cliente.lwo_fk_lol_codigo
          });
        });
      }
      
      // Retornar todos os dados como válidos (já que a consulta SQL já filtra por status 'P')
      return dados as Cliente[];
      
    } catch (error: any) {
      console.error('❌ Erro na consulta de clientes:', error.message);
      console.error('📋 Detalhes do erro:', error);
      return [];
    }
  }

  async getAvailableInstancia(): Promise<InstanciaWhatsApp | null> {
    if (!this.apiDb) await this.init();
    
    const result = await this.apiDb
      .select()
      .from(instanciaWhatsapp)
      .where(sql`inwpp_loj_nome = 'NACIONAL_SENFF' AND inwpp_disparos_disponiveis > 0`)
      .limit(1);

    return result[0] || null;
  }

  async getAllAvailableInstancias(): Promise<InstanciaWhatsApp[]> {
    if (!this.apiDb) await this.init();
    
    const result = await this.apiDb
      .select()
      .from(instanciaWhatsapp)
      .where(sql`inwpp_loj_nome = 'NACIONAL_SENFF' AND inwpp_disparos_disponiveis > 0`)
      .orderBy(sql`inwpp_disparos_disponiveis DESC`);

    return result;
  }

  async getInstanciaById(instanciaId: number): Promise<InstanciaWhatsApp | null> {
    if (!this.apiDb) await this.init();
    
    const result = await this.apiDb
      .select()
      .from(instanciaWhatsapp)
      .where(sql`iwpp_id = ${instanciaId}`)
      .limit(1);

    return result[0] || null;
  }

  async decrementDisponiveis(instanciaId: number): Promise<void> {
    if (!this.apiDb) await this.init();
    
    await this.apiDb
      .update(instanciaWhatsapp)
      .set({ 
        inwpp_disparos_disponiveis: sql`inwpp_disparos_disponiveis - 1` 
      })
      .where(sql`iwpp_id = ${instanciaId}`);
  }

  async logMessage(log: {
    lwo_codigo?: number;
    lol_codigo: number;
    telefone: string;
    message_id?: string;
    status: string;
    error_message?: string;
    instancia_id?: number;
  }): Promise<void> {
    // Este método não é mais necessário - os logs são feitos diretamente nas operações específicas
    console.log(`📝 Log: ${log.status} - ${log.telefone} - ${log.error_message || 'Sucesso'}`);
  }

  async updateClienteStatus(loteConfig: LoteConfig, lwo_codigo: number, status: string): Promise<void> {
    const loteDb = await createLoteConnection(loteConfig.emp_nome_banco);
    
    await loteDb.execute(sql`
      UPDATE lotes_whats_ativo_oficial 
      SET lwo_status = ${status}
      WHERE lwo_codigo = ${lwo_codigo}
    `);
  }

  async logErrorAcionamento(cliente: Cliente): Promise<void> {
    if (!this.apiDb) await this.init();
    
    await this.apiDb.insert(pessoaAcionamento).values({
      pea_fone: cliente.lwo_telefone,
      pea_data: new Date(),
      pea_cpf_cnpj: cliente.pes_cpf_cnpj,
      pea_situacao: 'ERRO_ENVIAR',
      pea_fk_emp_codigo: 1
    });
  }

  async logSuccessOperations(cliente: Cliente, loteConfig: LoteConfig, instanciaId: number): Promise<void> {
    try {
      // 1. Inserir/atualizar etapa_conversa no banco da API
      await this.insertEtapaConversa(cliente.lwo_telefone);
      
      // 2. Inserir pessoa_acionamento no banco de lotes
      await this.insertPessoaAcionamentoLote(cliente, loteConfig);
      
      // 3. Decrementar disparos disponíveis no banco da API
      await this.decrementDisponiveis(instanciaId);
      
      // 4. Atualizar status do cliente no banco de lotes
      await this.updateClienteStatus(loteConfig, cliente.lwo_codigo, 'E');
      
      // 5. Inserir pessoa_acionamento de sucesso no banco da API
      await this.logSuccessAcionamento(cliente);
      
      console.log('✅ Todas as operações de sucesso executadas');
    } catch (error: any) {
      console.error('❌ Erro ao executar operações de sucesso:', error.message);
    }
  }

  private async insertEtapaConversa(telefone: string): Promise<void> {
    if (!this.apiDb) await this.init();
    
    // Usando ON DUPLICATE KEY UPDATE via SQL raw
    await this.apiDb.execute(sql`
      INSERT INTO etapa_conversa (
        eta_codigo,
        eta_id_fone,
        eta_data_cadastro,
        eta_data_atualizacao,
        eta_data_ultima_msg_cliente,
        eta_etapa,
        eta_fk_emp_codigo,
        eta_fk_id_conversation,
        eta_cpf_cnpj
      ) VALUES (
        NULL,
        ${telefone},
        NOW(),
        NULL,
        NOW(),
        'ROBO',
        '1',
        NULL,
        NULL
      ) ON DUPLICATE KEY UPDATE
        eta_etapa = 'ROBO',
        eta_data_atualizacao = NOW(),
        eta_data_ultima_msg_cliente = NOW(),
        eta_fk_id_conversation = NULL,
        eta_cpf_cnpj = NULL
    `);
  }

  private async insertPessoaAcionamentoLote(cliente: Cliente, loteConfig: LoteConfig): Promise<void> {
    const loteDb = await createLoteConnection(loteConfig.emp_nome_banco);
    
    await loteDb.execute(sql`
      INSERT INTO pessoa_acionamento (
        pea_fk_pes_codigo,
        pea_data,
        pea_fk_loj_codigo,
        pea_frase_acionamento,
        pea_obs_acionamento,
        pea_situacao,
        pea_visivel,
        pea_tipo_acionamento,
        pea_fk_paa_codigo
      ) VALUES (
        ${cliente.lwo_fk_pes_codigo},
        NOW(),
        1001,
        'ROBÔ AQUICOB',
        'ROBÔ AQUICOB ACIONAMENTO CANAIS DIGITAIS',
        'ACIONAMENTO CANAIS DIGITAIS',
        'S',
        'A',
        32
      )
    `);
  }

  private async logSuccessAcionamento(cliente: Cliente): Promise<void> {
    if (!this.apiDb) await this.init();
    
    await this.apiDb.insert(pessoaAcionamento).values({
      pea_fone: cliente.lwo_telefone,
      pea_data: new Date(),
      pea_cpf_cnpj: cliente.pes_cpf_cnpj,
      pea_situacao: 'ENVIADO',
      pea_fk_emp_codigo: 1
    });
  }
}