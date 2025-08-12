import { DatabaseService } from './databaseService';
import { WhatsAppService } from './whatsappService';
import { createInstanceLogger, createClientLogger, globalLogger } from './loggerService';
import { Cliente, InstanciaWhatsApp, LoteConfig, SendResult } from '../types';

interface InstanceWorker {
  instancia: InstanciaWhatsApp;
  clientes: Cliente[];
  isRunning: boolean;
  results: SendResult[];
  logger: any;
  errorCount: number;
  isBlacklisted: boolean;
}

export class ParallelInstanceService {
  private dbService: DatabaseService;
  private whatsappService: WhatsAppService;
  private workers: Map<number, InstanceWorker> = new Map();
  private minInterval: number;
  private maxInterval: number;
  private blacklistedInstances: Set<number> = new Set();
  private maxErrorsPerInstance: number = 5;
  private errorInterval: number;

  constructor() {
    this.dbService = new DatabaseService();
    this.whatsappService = new WhatsAppService();
    this.minInterval = parseInt(process.env.MIN_INTERVAL || '45000');
    this.maxInterval = parseInt(process.env.MAX_INTERVAL || '120000');
    this.maxErrorsPerInstance = parseInt(process.env.MAX_ERRORS_PER_INSTANCE || '5');
    this.errorInterval = parseInt(process.env.ERROR_INTERVAL || '6000');
  }

  async processLoteParallel(loteConfig: LoteConfig): Promise<SendResult[]> {
    globalLogger.info('🚀 Iniciando processamento paralelo do lote');
    globalLogger.info(`📋 Configuração: ${JSON.stringify(loteConfig, null, 2)}`);

    // Inicializar serviços
    await this.dbService.init();

    // Buscar todas as instâncias disponíveis
    const instancias = await this.getAvailableInstances();
    if (instancias.length === 0) {
      throw new Error('❌ Nenhuma instância do WhatsApp disponível');
    }

    globalLogger.info(`📱 Encontradas ${instancias.length} instâncias disponíveis`);

    // Buscar clientes
    const clientes = await this.dbService.getClientes(loteConfig);
    if (clientes.length === 0) {
      globalLogger.info('ℹ️ Nenhum cliente encontrado para processar');
      return [];
    }

    globalLogger.info(`👥 Encontrados ${clientes.length} clientes para processar`);

    // Distribuir clientes entre as instâncias
    const clientesDistribuidos = this.distributeClients(clientes, instancias);
    
    // Criar workers para cada instância
    this.createWorkers(clientesDistribuidos, loteConfig);

    // Executar workers em paralelo
    const promises = Array.from(this.workers.values()).map(worker => 
      this.runWorker(worker, loteConfig)
    );

    // Aguardar conclusão de todos os workers
    const results = await Promise.all(promises);
    
    // Verificar se há clientes pendentes em instâncias blacklisted
    await this.handlePendingClientsFromBlacklistedInstances();
    
    // Consolidar resultados
    const allResults = results.flat();
    
    // Log final
    const successCount = allResults.filter(r => r.success).length;
    const errorCount = allResults.filter(r => !r.success).length;
    
    globalLogger.info('📊 Resumo final do processamento paralelo:');
    globalLogger.info(`✅ Sucessos: ${successCount}`);
    globalLogger.info(`❌ Erros: ${errorCount}`);
    globalLogger.info(`📱 Total processado: ${allResults.length}`);
    globalLogger.info(`🏭 Instâncias utilizadas: ${this.workers.size}`);

    return allResults;
  }

  private async getAvailableInstances(): Promise<InstanciaWhatsApp[]> {
    // Buscar todas as instâncias com disparos disponíveis
    const allInstances = await this.dbService.getAllAvailableInstancias();
    
    // Filtrar instâncias blacklisted
    const availableInstances = allInstances.filter(instancia => 
      !this.blacklistedInstances.has(instancia.iwpp_id)
    );
    
    if (this.blacklistedInstances.size > 0) {
      globalLogger.warn(`🚫 ${this.blacklistedInstances.size} instâncias blacklisted por excesso de erros`);
    }
    
    return availableInstances;
  }

  private distributeClients(clientes: Cliente[], instancias: InstanciaWhatsApp[]): Map<InstanciaWhatsApp, Cliente[]> {
    const distribution = new Map<InstanciaWhatsApp, Cliente[]>();
    
    // Inicializar arrays vazios para cada instância
    instancias.forEach(instancia => {
      distribution.set(instancia, []);
    });

    // Distribuir clientes de forma round-robin
    clientes.forEach((cliente, index) => {
      const instanciaIndex = index % instancias.length;
      const instancia = instancias[instanciaIndex];
      distribution.get(instancia)!.push(cliente);
    });

    // Log da distribuição
    distribution.forEach((clientesInstancia, instancia) => {
      globalLogger.info(`📱 Instância ${instancia.iwpp_id} (${instancia.inwpp_loj_nome}): ${clientesInstancia.length} clientes`);
    });

    return distribution;
  }

  private createWorkers(distribution: Map<InstanciaWhatsApp, Cliente[]>, loteConfig: LoteConfig): void {
    this.workers.clear();

    distribution.forEach((clientes, instancia) => {
      if (clientes.length > 0) {
        const logger = createInstanceLogger(instancia.iwpp_id);
        
        this.workers.set(instancia.iwpp_id, {
          instancia,
          clientes,
          isRunning: false,
          results: [],
          logger,
          errorCount: 0,
          isBlacklisted: false
        });

        logger.info(`🏭 Worker criado com ${clientes.length} clientes`);
      }
    });
  }

  private async runWorker(worker: InstanceWorker, loteConfig: LoteConfig): Promise<SendResult[]> {
    const { instancia, clientes, logger } = worker;
    worker.isRunning = true;

    logger.info(`🚀 Iniciando processamento de ${clientes.length} clientes`);
    logger.info(`💾 Disparos disponíveis: ${instancia.inwpp_disparos_disponiveis}`);

    for (let i = 0; i < clientes.length; i++) {
      const cliente = clientes[i];
      const clientLogger = createClientLogger(instancia.iwpp_id, cliente.pes_nome, cliente.lwo_telefone);
      
      clientLogger.processing(`Processando cliente ${i + 1}/${clientes.length}`);

      // Validar dados do cliente antes de processar
      if (!cliente.lwo_codigo || !cliente.lwo_telefone || !cliente.pes_nome) {
        clientLogger.error(`Cliente com dados inválidos - lwo_codigo: ${cliente.lwo_codigo}, telefone: ${cliente.lwo_telefone}, nome: ${cliente.pes_nome}`);
        
        worker.results.push({
          cliente,
          success: false,
          error: 'Dados do cliente inválidos (código, telefone ou nome faltando)',
          timestamp: new Date()
        });
        
        continue; // Pular para o próximo cliente
      }

      try {
        // Verificar se a instância foi blacklisted
        if (worker.isBlacklisted) {
          clientLogger.warn('Instância blacklisted por excesso de erros - parando worker');
          break;
        }

        // Verificar se ainda há disparos disponíveis na instância específica
        const currentInstancia = await this.dbService.getInstanciaById(instancia.iwpp_id);
        if (!currentInstancia || (currentInstancia.inwpp_disparos_disponiveis || 0) <= 0) {
          clientLogger.warn('Instância sem disparos disponíveis - parando worker');
          break;
        }

        // Atualizar dados da instância no worker
        worker.instancia = currentInstancia;

        // Gerar mensagem personalizada
        const message = this.whatsappService.generateMessage(
          cliente.pes_nome,
          cliente.loj_fantasia
        );

        clientLogger.debug(`Mensagem gerada: ${message.substring(0, 50)}...`);

        // Enviar mensagem
        const response = await this.whatsappService.sendMessage(
          instancia,
          cliente.lwo_telefone,
          message
        );

        if (response.success) {
          clientLogger.success(`Mensagem enviada! ID: ${response.data.Id}`);
          
          // Reset contador de erros em caso de sucesso
          worker.errorCount = 0;
          
          // Log de sucesso no whatsapp_logs
          await this.dbService.logMessage({
            lwo_codigo: cliente.lwo_codigo,
            lol_codigo: loteConfig.lol_codigo,
            telefone: cliente.lwo_telefone,
            message_id: response.data.Id,
            status: 'success',
            instancia_id: instancia.iwpp_id
          });

          // Executar todas as operações de sucesso
          await this.dbService.logSuccessOperations(cliente, loteConfig, instancia.iwpp_id);

          worker.results.push({
            cliente,
            success: true,
            messageId: response.data.Id,
            timestamp: new Date()
          });

        } else {
          throw new Error(`API retornou erro: ${JSON.stringify(response)}`);
        }

      } catch (error: any) {
        clientLogger.failure(`Erro no envio: ${error.message}`);
        
        // Incrementar contador de erros da instância
        worker.errorCount++;
        
        // Verificar se deve blacklistar a instância
        if (worker.errorCount >= this.maxErrorsPerInstance) {
          worker.isBlacklisted = true;
          this.blacklistedInstances.add(instancia.iwpp_id);
          logger.error(`🚫 Instância ${instancia.iwpp_id} blacklisted após ${worker.errorCount} erros consecutivos`);
        } else {
          logger.warn(`⚠️ Erro ${worker.errorCount}/${this.maxErrorsPerInstance} na instância ${instancia.iwpp_id}`);
        }
        
        // Log de erro no whatsapp_logs
        await this.dbService.logMessage({
          lwo_codigo: cliente.lwo_codigo,
          lol_codigo: loteConfig.lol_codigo,
          telefone: cliente.lwo_telefone,
          status: 'error',
          error_message: error.message,
          instancia_id: instancia.iwpp_id
        });

        // Registrar erro na tabela pessoa_acionamento
        await this.dbService.logErrorAcionamento(cliente);

        worker.results.push({
          cliente,
          success: false,
          error: error.message,
          timestamp: new Date()
        });

        // Se a instância foi blacklisted, parar o worker
        if (worker.isBlacklisted) {
          clientLogger.error('Instância blacklisted - parando processamento');
          break;
        }
      }

      // Aguardar intervalo antes do próximo envio (exceto no último)
      if (i < clientes.length - 1) {
        const lastResult = worker.results[worker.results.length - 1];
        
        if (lastResult && !lastResult.success) {
          // Intervalo reduzido após erro
          clientLogger.debug(`Aguardando ${this.errorInterval}ms após erro antes do próximo envio`);
          await this.whatsappService.delay(this.errorInterval, this.errorInterval);
        } else {
          // Intervalo normal após sucesso
          const delay = this.whatsappService.getRandomDelay(this.minInterval, this.maxInterval);
          clientLogger.debug(`Aguardando ${delay}ms antes do próximo envio`);
          await this.whatsappService.delay(this.minInterval, this.maxInterval);
        }
      }
    }

    worker.isRunning = false;
    
    const successCount = worker.results.filter(r => r.success).length;
    const errorCount = worker.results.filter(r => !r.success).length;
    
    logger.info(`✅ Worker finalizado - Sucessos: ${successCount}, Erros: ${errorCount}`);
    
    return worker.results;
  }

  getWorkersStatus(): { instanceId: number; isRunning: boolean; processed: number; total: number; errorCount: number; isBlacklisted: boolean }[] {
    return Array.from(this.workers.entries()).map(([instanceId, worker]) => ({
      instanceId,
      isRunning: worker.isRunning,
      processed: worker.results.length,
      total: worker.clientes.length,
      errorCount: worker.errorCount,
      isBlacklisted: worker.isBlacklisted
    }));
  }

  private async redistributeFromBlacklistedInstances(): Promise<void> {
    const blacklistedWorkers = Array.from(this.workers.values()).filter(w => w.isBlacklisted);
    const activeWorkers = Array.from(this.workers.values()).filter(w => !w.isBlacklisted && w.isRunning);
    
    if (blacklistedWorkers.length === 0 || activeWorkers.length === 0) {
      return;
    }

    // Coletar clientes não processados de instâncias blacklisted
    const unprocessedClients: Cliente[] = [];
    blacklistedWorkers.forEach(worker => {
      const processedCount = worker.results.length;
      const remainingClients = worker.clientes.slice(processedCount);
      unprocessedClients.push(...remainingClients);
    });

    if (unprocessedClients.length === 0) {
      return;
    }

    globalLogger.info(`🔄 Redistribuindo ${unprocessedClients.length} clientes de instâncias blacklisted`);

    // Redistribuir entre workers ativos
    unprocessedClients.forEach((cliente, index) => {
      const workerIndex = index % activeWorkers.length;
      activeWorkers[workerIndex].clientes.push(cliente);
    });

    globalLogger.info(`✅ Clientes redistribuídos entre ${activeWorkers.length} instâncias ativas`);
   }

   private async handlePendingClientsFromBlacklistedInstances(): Promise<void> {
     const blacklistedWorkers = Array.from(this.workers.values()).filter(w => w.isBlacklisted);
     
     if (blacklistedWorkers.length === 0) {
       return;
     }

     let totalPendingClients = 0;
     blacklistedWorkers.forEach(worker => {
       const processedCount = worker.results.length;
       const pendingCount = worker.clientes.length - processedCount;
       totalPendingClients += pendingCount;
       
       if (pendingCount > 0) {
         worker.logger.warn(`⚠️ ${pendingCount} clientes não processados devido ao blacklist da instância`);
       }
     });

     if (totalPendingClients > 0) {
       globalLogger.warn(`⚠️ Total de ${totalPendingClients} clientes não processados devido a instâncias blacklisted`);
       globalLogger.info('💡 Considere executar novamente o lote para processar os clientes pendentes');
     }
   }
 }