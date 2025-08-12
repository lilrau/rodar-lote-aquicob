import winston from 'winston';
import path from 'path';

// Configuração de cores para o console
const colors = {
  error: 'red',
  warn: 'yellow',
  info: 'cyan',
  debug: 'green',
  verbose: 'blue'
};

winston.addColors(colors);

// Formato customizado para logs
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, stack, instanceId, clienteNome, telefone }) => {
    let logMessage = `[${timestamp}] ${level.toUpperCase()}`;
    
    if (instanceId) {
      logMessage += ` [Instância-${instanceId}]`;
    }
    
    if (clienteNome) {
      logMessage += ` [${clienteNome}]`;
    }
    
    if (telefone) {
      logMessage += ` [${telefone}]`;
    }
    
    logMessage += `: ${message}`;
    
    if (stack) {
      logMessage += `\n${stack}`;
    }
    
    return logMessage;
  })
);

// Formato para console com cores
const consoleFormat = winston.format.combine(
  winston.format.colorize({ all: true }),
  logFormat
);

// Criar diretório de logs se não existir
const logsDir = path.join(process.cwd(), 'logs');

// Configuração do logger
export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  transports: [
    // Console com cores
    new winston.transports.Console({
      format: consoleFormat
    }),
    
    // Arquivo geral
    new winston.transports.File({
      filename: path.join(logsDir, 'app.log'),
      maxsize: 5242880, // 5MB
      maxFiles: 5
    }),
    
    // Arquivo apenas para erros
    new winston.transports.File({
      filename: path.join(logsDir, 'error.log'),
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 5
    }),
    
    // Arquivo para sucessos
    new winston.transports.File({
      filename: path.join(logsDir, 'success.log'),
      level: 'info',
      maxsize: 5242880, // 5MB
      maxFiles: 5,
      format: winston.format.combine(
        logFormat,
        winston.format((info) => {
          return (typeof info.message === 'string' && info.message.includes('✅')) ? info : false;
        })()
      )
    })
  ]
});

// Classe para logging contextual
export class ContextLogger {
  private instanceId?: number;
  private clienteNome?: string;
  private telefone?: string;

  constructor(instanceId?: number, clienteNome?: string, telefone?: string) {
    this.instanceId = instanceId;
    this.clienteNome = clienteNome;
    this.telefone = telefone;
  }

  private log(level: string, message: string, meta?: any) {
    logger.log(level, message, {
      instanceId: this.instanceId,
      clienteNome: this.clienteNome,
      telefone: this.telefone,
      ...meta
    });
  }

  info(message: string, meta?: any) {
    this.log('info', message, meta);
  }

  error(message: string, meta?: any) {
    this.log('error', message, meta);
  }

  warn(message: string, meta?: any) {
    this.log('warn', message, meta);
  }

  debug(message: string, meta?: any) {
    this.log('debug', message, meta);
  }

  success(message: string, meta?: any) {
    this.log('info', `✅ ${message}`, meta);
  }

  failure(message: string, meta?: any) {
    this.log('error', `❌ ${message}`, meta);
  }

  processing(message: string, meta?: any) {
    this.log('info', `🔄 ${message}`, meta);
  }

  setContext(instanceId?: number, clienteNome?: string, telefone?: string) {
    this.instanceId = instanceId;
    this.clienteNome = clienteNome;
    this.telefone = telefone;
  }
}

// Logger global
export const globalLogger = new ContextLogger();

// Função para criar logger específico de instância
export function createInstanceLogger(instanceId: number): ContextLogger {
  return new ContextLogger(instanceId);
}

// Função para criar logger específico de cliente
export function createClientLogger(instanceId: number, clienteNome: string, telefone: string): ContextLogger {
  return new ContextLogger(instanceId, clienteNome, telefone);
}