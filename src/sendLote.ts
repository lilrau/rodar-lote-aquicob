import dotenv from 'dotenv';
import { LoteService } from './services/loteService';

// Carregar variáveis de ambiente
dotenv.config();

async function main() {
  console.log('🚀 Iniciando envio de lote...');
  console.log('⏰ Timestamp:', new Date().toISOString());
  
  const loteService = new LoteService();
  
  try {
    const results = await loteService.processLote();
    
    console.log('\n🎉 Processamento concluído!');
    console.log(`📊 Resultados finais:`);
    console.log(`   ✅ Sucessos: ${results.filter(r => r.success).length}`);
    console.log(`   ❌ Erros: ${results.filter(r => !r.success).length}`);
    console.log(`   📱 Total: ${results.length}`);
    
    // Mostrar detalhes dos erros se houver
    const errors = results.filter(r => !r.success);
    if (errors.length > 0) {
      console.log('\n❌ Detalhes dos erros:');
      errors.forEach((result, index) => {
        console.log(`   ${index + 1}. ${result.cliente.pes_nome} (${result.cliente.lwo_telefone}): ${result.error}`);
      });
    }
    
    process.exit(0);
  } catch (error: any) {
    console.error('💥 Erro fatal:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Executar apenas se este arquivo for chamado diretamente
if (require.main === module) {
  main();
}