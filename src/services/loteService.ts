import fs from 'fs/promises';
import path from 'path';
import { DatabaseService } from './databaseService';
import { WhatsAppService } from './whatsappService';
import { LoteConfig, Cliente, SendResult } from '../types';

export class LoteService {
  private dbService: DatabaseService;
  private whatsappService: WhatsAppService;
  private minInterval: number;
  private maxInterval: number;

  constructor() {
    this.dbService = new DatabaseService();
    this.whatsappService = new WhatsAppService();
    this.minInterval = parseInt(process.env.MIN_INTERVAL || '45000');
    this.maxInterval = parseInt(process.env.MAX_INTERVAL || '120000');
  }

  async loadLoteConfig(): Promise<LoteConfig> {
    try {
      const loteFilePath = path.join(process.cwd(), 'lote.json');
      const loteData = await fs.readFile(loteFilePath, 'utf-8');
      return JSON.parse(loteData) as LoteConfig;
    } catch (error) {
      throw new Error(`Erro ao carregar lote.json: ${error}`);
    }
  }

  async processLote(): Promise<SendResult[]> {
    console.log('🚀 Iniciando processamento do lote...');
    
    // Carregar configuração do lote
    const loteConfig = await this.loadLoteConfig();
    console.log(`📋 Lote carregado: ${JSON.stringify(loteConfig, null, 2)}`);

    // Inicializar serviços
    await this.dbService.init();

    // Buscar clientes
    console.log('🔍 Buscando clientes...');
    const clientes = await this.dbService.getClientes(loteConfig);
    console.log(`👥 Encontrados ${clientes.length} clientes para processar`);

    if (clientes.length === 0) {
      console.log('ℹ️ Nenhum cliente encontrado para processar');
      return [];
    }

    // Verificar instância disponível
    const instancia = await this.dbService.getAvailableInstancia();
    if (!instancia) {
      throw new Error('❌ Nenhuma instância do WhatsApp disponível');
    }

    console.log(`📱 Usando instância: ${instancia.inwpp_loj_nome} (${instancia.inwpp_disparos_disponiveis} disparos disponíveis)`);

    const results: SendResult[] = [];
    let successCount = 0;
    let errorCount = 0;

    // Processar cada cliente
    for (let i = 0; i < clientes.length; i++) {
      const cliente = clientes[i];
      console.log(`\n📤 Processando cliente ${i + 1}/${clientes.length}: ${cliente.pes_nome}`);

      let lastResultWasError = false;

      try {
        // Verificar se ainda há disparos disponíveis
        const currentInstancia = await this.dbService.getAvailableInstancia();
        if (!currentInstancia || (currentInstancia.inwpp_disparos_disponiveis || 0) <= 0) {
          console.log('❌ Instância sem disparos disponíveis');
          break;
        }

        // Gerar mensagem personalizada
        const message = this.whatsappService.generateMessage(
          cliente.pes_nome,
          cliente.loj_fantasia
        );

        // Enviar mensagem
        const response = await this.whatsappService.sendMessage(
          instancia,
          cliente.lwo_telefone,
          message
        );

        if (response.success) {
          console.log(`✅ Mensagem enviada com sucesso! ID: ${response.data.Id}`);
          
          // Executar todas as operações de sucesso
          await this.dbService.logSuccessOperations(cliente, loteConfig, instancia.iwpp_id);

          results.push({
            cliente,
            success: true,
            messageId: response.data.Id,
            timestamp: new Date()
          });

          successCount++;
          lastResultWasError = false;
        } else {
          throw new Error(`API retornou erro: ${JSON.stringify(response)}`);
        }

      } catch (error: any) {
        console.log(`❌ Erro ao enviar para ${cliente.pes_nome}: ${error.message}`);
        
        // Registrar erro na tabela pessoa_acionamento
        await this.dbService.logErrorAcionamento(cliente);

        results.push({
          cliente,
          success: false,
          error: error.message,
          timestamp: new Date()
        });

        errorCount++;
        lastResultWasError = true;
      }

      // Aguardar intervalo antes do próximo envio (exceto no último)
      if (i < clientes.length - 1) {
        if (lastResultWasError) {
          // Se houve erro, aguarda apenas 5 segundos
          console.log('⏳ Aguardando 5 segundos após erro...');
          await new Promise(resolve => setTimeout(resolve, 5000));
        } else {
          // Se foi sucesso, usa o intervalo normal
          await this.whatsappService.delay(this.minInterval, this.maxInterval);
        }
      }
    }

    console.log('\n📊 Resumo do processamento:');
    console.log(`✅ Sucessos: ${successCount}`);
    console.log(`❌ Erros: ${errorCount}`);
    console.log(`📱 Total processado: ${results.length}`);

    return results;
  }
}