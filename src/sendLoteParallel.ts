import dotenv from 'dotenv';
import fs from 'fs/promises';
import path from 'path';
import { ParallelInstanceService } from './services/parallelInstanceService';
import { globalLogger } from './services/loggerService';
import { LoteConfig } from './types';

// Carregar variáveis de ambiente
dotenv.config();

async function loadLoteConfig(): Promise<LoteConfig> {
  try {
    const loteFilePath = path.join(process.cwd(), 'lote.json');
    const loteData = await fs.readFile(loteFilePath, 'utf-8');
    return JSON.parse(loteData) as LoteConfig;
  } catch (error) {
    throw new Error(`Erro ao carregar lote.json: ${error}`);
  }
}

async function main() {
  globalLogger.info('🚀 Iniciando envio paralelo de lote...');
  globalLogger.info(`⏰ Timestamp: ${new Date().toISOString()}`);
  
  // Criar diretório de logs se não existir
  const logsDir = path.join(process.cwd(), 'logs');
  try {
    await fs.mkdir(logsDir, { recursive: true });
  } catch (error) {
    // Diretório já existe
  }
  
  const parallelService = new ParallelInstanceService();
  
  try {
    // Carregar configuração do lote
    const loteConfig = await loadLoteConfig();
    
    // Processar lote em paralelo
    const results = await parallelService.processLoteParallel(loteConfig);
    
    globalLogger.info('🎉 Processamento paralelo concluído!');
    globalLogger.info('📊 Resultados finais:');
    globalLogger.info(`   ✅ Sucessos: ${results.filter(r => r.success).length}`);
    globalLogger.info(`   ❌ Erros: ${results.filter(r => !r.success).length}`);
    globalLogger.info(`   📱 Total: ${results.length}`);
    
    // Mostrar status final dos workers
    const workersStatus = parallelService.getWorkersStatus();
    globalLogger.info('🏭 Status final dos workers:');
    workersStatus.forEach(status => {
      globalLogger.info(`   Instância ${status.instanceId}: ${status.processed}/${status.total} processados`);
    });
    
    // Mostrar detalhes dos erros se houver
    const errors = results.filter(r => !r.success);
    if (errors.length > 0) {
      globalLogger.warn('❌ Resumo dos erros:');
      const errorsByType = errors.reduce((acc, result) => {
        const errorType = result.error?.split(':')[0] || 'Erro desconhecido';
        acc[errorType] = (acc[errorType] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);
      
      Object.entries(errorsByType).forEach(([errorType, count]) => {
        globalLogger.warn(`   ${errorType}: ${count} ocorrências`);
      });
    }
    
    globalLogger.info('✅ Processo finalizado com sucesso!');
    globalLogger.info(`📁 Logs salvos em: ${logsDir}`);
    
    process.exit(0);
  } catch (error: any) {
    globalLogger.error('💥 Erro fatal:', { error: error.message, stack: error.stack });
    process.exit(1);
  }
}

// Executar apenas se este arquivo for chamado diretamente
if (require.main === module) {
  main();
}

export { main as sendLoteParallel };