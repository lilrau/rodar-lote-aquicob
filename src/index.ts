import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs/promises';
import path from 'path';
import { ParallelInstanceService } from './services/parallelInstanceService';
import { LoteConfig } from './types';

// Carregar variáveis de ambiente
dotenv.config();

const app: express.Application = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(express.json());

// Instância do serviço de lote paralelo
const parallelLoteService = new ParallelInstanceService();

// Função para carregar configuração do lote
async function loadLoteConfig(): Promise<LoteConfig> {
  try {
    const loteFilePath = path.join(process.cwd(), 'lote.json');
    const loteData = await fs.readFile(loteFilePath, 'utf-8');
    return JSON.parse(loteData) as LoteConfig;
  } catch (error) {
    throw new Error(`Erro ao carregar lote.json: ${error}`);
  }
}

// Função para processar lote automaticamente
async function processarLoteAutomaticamente() {
  try {
    console.log('🤖 Iniciando processamento automático do lote com múltiplas instâncias...');
    
    // Carregar configuração do lote.json
    const loteConfig = await loadLoteConfig();
    console.log('📋 Configuração carregada:', loteConfig);
    
    const results = await parallelLoteService.processLoteParallel(loteConfig);
    
    console.log('✅ Processamento automático concluído!');
    console.log(`📊 Resumo: ${results.filter(r => r.success).length} sucessos, ${results.filter(r => !r.success).length} erros`);
  } catch (error: any) {
    console.error('❌ Erro no processamento automático:', error.message);
  }
}

// Rotas
app.get('/', (req, res) => {
  res.json({
    message: 'Bulk WhatsApp Sender API',
    version: '1.0.0',
    endpoints: {
      'GET /': 'Esta página',
      'POST /send-lote': 'Processar lote de mensagens',
      'GET /health': 'Status da aplicação'
    }
  });
});

app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

app.post('/send-lote', async (req, res) => {
  try {
    console.log('📨 Recebida solicitação para processar lote com múltiplas instâncias');
    
    // Carregar configuração do lote.json
    const loteConfig = await loadLoteConfig();
    console.log('📋 Configuração carregada:', loteConfig);
    
    const results = await parallelLoteService.processLoteParallel(loteConfig);
    
    res.json({
      success: true,
      message: 'Lote processado com sucesso usando múltiplas instâncias',
      results: {
        total: results.length,
        success: results.filter(r => r.success).length,
        errors: results.filter(r => !r.success).length,
        details: results
      }
    });
  } catch (error: any) {
    console.error('❌ Erro ao processar lote:', error.message);
    
    res.status(500).json({
      success: false,
      message: 'Erro ao processar lote',
      error: error.message
    });
  }
});

// Middleware de tratamento de erros
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('❌ Erro não tratado:', err);
  res.status(500).json({
    success: false,
    message: 'Erro interno do servidor',
    error: err.message
  });
});

// Iniciar servidor
app.listen(port, () => {
  console.log(`🚀 Servidor rodando na porta ${port}`);
  console.log(`📱 Bulk WhatsApp Sender iniciado`);
  console.log(`🌐 Acesse: http://localhost:${port}`);
  
  // Processar lote automaticamente após 2 segundos
  setTimeout(() => {
    processarLoteAutomaticamente();
  }, 2000);
});

export default app;