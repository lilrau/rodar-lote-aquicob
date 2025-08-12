import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import * as schema from './schema';

// Conexão para o banco da API (onde ficam as tabelas de controle)
export const createApiConnection = async () => {
  const connection = await mysql.createConnection({
    host: process.env.DB_API_HOST!,
    port: parseInt(process.env.DB_API_PORT!),
    user: process.env.DB_API_USER!,
    password: process.env.DB_API_PASSWORD!,
    database: process.env.DB_API_NAME!,
    multipleStatements: true,
  });

  return drizzle(connection, { schema, mode: 'default' });
};

// Conexão para o banco dos lotes (onde ficam os dados dos clientes)
export const createLoteConnection = async (databaseName: string) => {
  const connection = await mysql.createConnection({
    host: process.env.DB_LOTE_HOST!,
    port: parseInt(process.env.DB_LOTE_PORT!),
    user: process.env.DB_LOTE_USER!,
    password: process.env.DB_LOTE_PASSWORD!,
    database: databaseName,
    multipleStatements: true,
  });

  return drizzle(connection, { schema, mode: 'default' });
};

export type Database = Awaited<ReturnType<typeof createApiConnection>>;